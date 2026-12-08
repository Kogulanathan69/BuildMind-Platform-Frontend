import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AppError } from '../../../../core/api/app-error';
import { CustomerApi, VoiceStatusView } from '../../customer-api';

export type VoiceLanguage = 'auto' | 'en' | 'ta' | 'tanglish';
export type PlaybackState = 'idle' | 'loading' | 'playing' | 'paused';

const TAMIL = /[஀-௿]/;

/** The language to speak a reply in: Tamil script is always Tamil; otherwise the customer's choice. */
export function speechLanguage(text: string, chosen: VoiceLanguage): 'en' | 'ta' | 'tanglish' {
  if (TAMIL.test(text)) return 'ta';
  return chosen === 'tanglish' ? 'tanglish' : 'en';
}

/** Splits long text at sentence ends so each piece fits the speech service's limit. */
export function speechChunks(text: string, max: number): string[] {
  const chunks: string[] = [];
  let current = '';
  for (const sentence of text
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?।])\s+/)) {
    for (let part = sentence; part; part = part.slice(max)) {
      const piece = part.slice(0, max);
      if (current && current.length + piece.length + 1 > max) {
        chunks.push(current);
        current = '';
      }
      current = current ? `${current} ${piece}` : piece;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export function recordingProblem(error: unknown): string {
  const name = (error as { name?: string })?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return 'Microphone permission was denied. Allow the microphone in your browser to speak, or keep typing.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError')
    return 'No microphone was found. Connect one, or keep typing.';
  return 'The microphone could not be started. You can keep typing.';
}

/**
 * Decides when a spoken turn has ended, from the microphone loudness (0–1) sampled over time: 'done' after speech
 * followed by a pause, 'nothing' when no speech was heard at all.
 */
export function silenceDetector(silenceMs = 1500, startMs = 12_000) {
  let first: number | null = null;
  let floor = 1;
  let loud = 0;
  let lastLoud = 0;
  return (level: number, now: number): 'listening' | 'done' | 'nothing' => {
    first ??= now;
    floor = Math.min(floor, level);
    if (level > Math.min(0.06, Math.max(0.015, floor * 3))) {
      loud++;
      lastLoud = now;
    }
    if (loud >= 3) return now - lastLoud >= silenceMs ? 'done' : 'listening';
    return now - first >= startMs ? 'nothing' : 'listening';
  };
}

/** A moment of silence, played during a click so the browser lets replies play later. */
const SILENCE =
  'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==';

/** Why a spoken turn produced no text. */
export type ListenFailure = 'nothing' | 'unclear' | 'error';

export interface ListenOptions {
  /** End the turn by itself after a pause (hands-free). */
  readonly autoStop?: boolean;
  readonly failed?: (why: ListenFailure) => void;
}

export function voiceFailure(error: unknown): string {
  const status = error instanceof AppError ? error.status : undefined;
  if (status === 422) return 'No speech could be understood in that recording.';
  if (status === 413) return 'That is too long for the voice service.';
  if (error instanceof AppError && error.code === 'VOICE_PROVIDER_RATE_LIMITED')
    return 'The speech provider is busy or the account is out of quota. Try again later.';
  if (error instanceof AppError && error.code === 'VOICE_QUOTA_EXCEEDED')
    return 'The voice usage limit was reached. Please wait a while.';
  // Speech is requested as audio, so a refusal arrives without its code: it can be either.
  if (status === 429)
    return 'The speech service is busy or the voice usage limit was reached. Wait a minute.';
  if (status === 504) return 'The voice service took too long.';
  if (status === 503) return 'The voice service is not available right now.';
  if (!status) return 'The voice service could not be reached.';
  return `The voice service returned an error (HTTP ${status}).`;
}

/**
 * One customer's voice interaction on one screen: recording → transcript (never sent automatically) and reply → speech.
 * Only one thing plays at a time; everything stops when the screen is left. If the provider cannot speak, the browser's
 * own voice is used and labelled as such.
 */
@Injectable()
export class VoiceSession {
  private readonly api = inject(CustomerApi);

  readonly status = signal<VoiceStatusView | null>(null);
  readonly recording = signal(false);
  readonly transcribing = signal(false);
  readonly playback = signal<PlaybackState>('idle');
  readonly notice = signal('');
  /** True when the notice reports something that went wrong. */
  readonly problem = signal(false);
  /** The text last read aloud, for Replay. */
  readonly spoken = signal('');
  /** 'ai' = provider speech; 'browser' = the built-in browser voice fallback. */
  readonly source = signal<'ai' | 'browser' | null>(null);
  readonly language = signal<VoiceLanguage>('auto');
  readonly voice = signal('');
  readonly autoRead = signal(false);
  readonly muted = signal(false);
  /** Live loudness of the microphone while recording, one value (0–1) per waveform bar. */
  readonly levels = signal<readonly number[]>([]);

  /** Speech already fetched on this screen: replaying never calls the provider again, even if it is down. */
  private readonly clips = new Map<string, Blob>();
  private recorder: MediaRecorder | null = null;
  private recordTimer: ReturnType<typeof setTimeout> | null = null;
  private discard = false;
  private releaseLevels: (() => void) | null = null;
  private context: AudioContext | null = null;
  /** One element for all replies: once a click has let it play, the browser keeps allowing it. */
  private player: HTMLAudioElement | null = null;
  private audio: HTMLAudioElement | null = null;
  private unlocked = false;
  private destroyed = false;
  /** Changes when a pending microphone request is no longer wanted. */
  private capture = 0;
  /** Changes when everything in flight, transcripts included, is no longer wanted. */
  private epoch = 0;
  private url: string | null = null;
  private generation = 0;
  private onEnded: (() => void) | null = null;
  private onFailed: (() => void) | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.abandon();
      void this.context?.close();
    });
  }

  private inform(message: string): void {
    this.notice.set(message);
    this.problem.set(false);
  }

  private fail(message: string): void {
    this.notice.set(message);
    this.problem.set(true);
  }

  /** Shows a short explanation that is not an error. */
  explain(message: string): void {
    this.inform(message);
  }

  /** Call from a click or key press: browsers only start sound the customer asked for. */
  unlock(): void {
    if (this.unlocked || typeof Audio === 'undefined') return;
    this.unlocked = true;
    try {
      if (typeof AudioContext !== 'undefined') {
        this.context ??= new AudioContext();
        void this.context.resume();
      }
      const player = (this.player ??= new Audio());
      player.src = SILENCE;
      void player.play()?.catch(() => (this.unlocked = false));
    } catch {
      this.unlocked = false;
    }
  }

  async load(): Promise<void> {
    try {
      const status = await firstValueFrom(this.api.voiceStatus());
      this.status.set(status);
      if (!this.voice()) this.voice.set(status.speech.defaultVoice);
    } catch {
      this.status.set(null);
    }
  }

  get canRecord(): boolean {
    return typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  }

  /** Starts listening after an explicit click. `done` receives the transcript. */
  async startRecording(
    projectId: string,
    done: (text: string) => void,
    options: ListenOptions = {},
  ): Promise<void> {
    if (this.destroyed || this.recording() || this.transcribing()) return;
    this.inform('');
    const giveUp = (message: string) => {
      this.fail(message);
      options.failed?.('error');
    };
    if (!this.canRecord) return giveUp('This browser cannot record audio. You can keep typing.');
    if (this.status() && !this.status()!.transcription.available)
      return giveUp('Speech-to-text is not available right now. You can keep typing.');
    this.stop(); // the microphone never hears the assistant's own voice
    const wanted = ++this.capture;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (error) {
      if (wanted === this.capture) giveUp(recordingProblem(error));
      return;
    }
    if (wanted !== this.capture || this.destroyed) {
      for (const track of stream.getTracks()) track.stop();
      return;
    }
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) =>
      MediaRecorder.isTypeSupported(t),
    );
    const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const parts: Blob[] = [];
    this.discard = false;
    recorder.ondataavailable = (e) => {
      if (e.data.size) parts.push(e.data);
    };
    recorder.onstop = () => {
      for (const track of stream.getTracks()) track.stop();
      this.stopLevels();
      if (this.recordTimer) clearTimeout(this.recordTimer);
      this.recording.set(false);
      this.recorder = null;
      if (this.discard) return;
      void this.finish(projectId, new Blob(parts, { type: recorder.mimeType }), done, options);
    };
    this.recorder = recorder;
    this.listenToLevels(stream, options);
    recorder.start();
    this.recording.set(true);
    const seconds = this.status()?.transcription.maxSeconds ?? 60;
    this.recordTimer = setTimeout(() => this.stopRecording(), seconds * 1000);
  }

  /** Drives the waveform from the real microphone signal and, hands-free, notices the pause that ends a turn. */
  private listenToLevels(stream: MediaStream, options: ListenOptions): void {
    if (typeof AudioContext === 'undefined') return;
    try {
      const context = (this.context ??= new AudioContext());
      void context.resume();
      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.7;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      let frame = 0;
      const draw = () => {
        analyser.getByteFrequencyData(data);
        this.levels.set(Array.from(data.slice(0, 16), (v) => v / 255));
        frame = requestAnimationFrame(draw);
      };
      draw();
      let timer: ReturnType<typeof setInterval> | null = null;
      if (options.autoStop) {
        const hear = silenceDetector();
        const wave = new Uint8Array(analyser.fftSize);
        timer = setInterval(() => {
          analyser.getByteTimeDomainData(wave);
          const level = Math.sqrt(
            wave.reduce((sum, v) => sum + ((v - 128) / 128) ** 2, 0) / wave.length,
          );
          const heard = hear(level, performance.now());
          if (heard === 'done') this.stopRecording();
          if (heard === 'nothing') {
            this.cancelRecording();
            options.failed?.('nothing');
          }
        }, 100);
      }
      this.releaseLevels = () => {
        cancelAnimationFrame(frame);
        if (timer) clearInterval(timer);
        source.disconnect();
      };
    } catch {
      this.releaseLevels = null;
    }
  }

  private stopLevels(): void {
    this.releaseLevels?.();
    this.releaseLevels = null;
    this.levels.set([]);
  }

  stopRecording(): void {
    if (this.recorder?.state === 'recording') this.recorder.stop();
  }

  cancelRecording(): void {
    this.capture++;
    this.discard = true;
    this.stopRecording();
  }

  /** Stops the microphone and the sound, and ignores anything still on its way. */
  abandon(): void {
    this.epoch++;
    this.cancelRecording();
    this.stop();
  }

  private async finish(
    projectId: string,
    audio: Blob,
    done: (text: string) => void,
    options: ListenOptions,
  ) {
    if (audio.size < 1500) {
      this.fail('Nothing was recorded. Hold on a little longer and try again.');
      options.failed?.('nothing');
      return;
    }
    const mine = this.epoch;
    this.transcribing.set(true);
    try {
      const result = await firstValueFrom(this.api.transcribe(projectId, audio, this.language()));
      if (mine !== this.epoch) return;
      if (!options.autoStop) this.inform('Check the text, correct it if needed, then press Send.');
      done(result.text);
    } catch (error) {
      if (mine !== this.epoch) return;
      this.fail(voiceFailure(error));
      options.failed?.(error instanceof AppError && error.status === 422 ? 'unclear' : 'error');
    } finally {
      this.transcribing.set(false);
    }
  }

  /**
   * Reads text aloud, replacing anything already playing. `ended` runs only when it finishes by itself and `failed`
   * when no sound can be produced.
   */
  async speak(
    projectId: string,
    text: string,
    ended?: () => void,
    failed?: () => void,
  ): Promise<void> {
    if (this.destroyed) return;
    this.stop();
    this.cancelRecording();
    if (!text.trim()) return;
    if (this.muted()) {
      this.inform('Sound is muted. Press Unmute to hear replies.');
      failed?.();
      return;
    }
    const mine = ++this.generation;
    this.spoken.set(text);
    this.onEnded = ended ?? null;
    this.onFailed = failed ?? null;
    this.inform('');
    this.playback.set('loading');
    const speech = this.status()?.speech;
    const language = speechLanguage(text, this.language());
    if (speech && !speech.available) {
      this.browserSpeak(text, language, mine, 'The AI voice is not available');
      return;
    }
    const chunks = speechChunks(text, speech?.maxChars ?? 1500);
    const next = async (index: number): Promise<void> => {
      if (mine !== this.generation) return;
      if (index >= chunks.length) return this.finished(mine);
      let blob: Blob;
      try {
        blob = await this.clip(projectId, chunks[index]!, language);
      } catch (error) {
        if (mine !== this.generation) return;
        this.browserSpeak(chunks.slice(index).join(' '), language, mine, voiceFailure(error));
        return;
      }
      if (mine !== this.generation) return;
      this.releaseAudio();
      this.loaded = blob;
      this.url = URL.createObjectURL(blob);
      const audio = (this.player ??= new Audio());
      audio.src = this.url;
      audio.onended = () => void next(index + 1);
      audio.onerror = () => this.unplayable(mine);
      this.audio = audio;
      this.source.set('ai');
      if (this.playback() === 'paused') return;
      this.playback.set('playing');
      await this.start(audio, mine);
    };
    await next(0);
  }

  private async start(audio: HTMLAudioElement, mine: number): Promise<void> {
    try {
      await audio.play();
    } catch (error) {
      const name = (error as { name?: string })?.name;
      if (mine !== this.generation || name === 'AbortError') return;
      if (name !== 'NotAllowedError') return this.unplayable(mine);
      this.playback.set('paused');
      this.fail('Your browser blocked the sound. Press Resume to hear the reply.');
    }
  }

  private unplayable(mine: number): void {
    if (mine !== this.generation) return;
    this.releaseAudio();
    // Keeping audio that will not play would make every Replay fail the same way.
    for (const [key, blob] of this.clips) if (blob === this.loaded) this.clips.delete(key);
    this.playback.set('idle');
    this.fail('The reply audio could not be played in this browser. The text is still shown.');
    this.failed();
  }

  private failed(): void {
    const failed = this.onFailed;
    this.onEnded = null;
    this.onFailed = null;
    failed?.();
  }

  private loaded: Blob | null = null;

  private async clip(projectId: string, text: string, language: string): Promise<Blob> {
    const voice = this.voice() || 'coral';
    const key = `${voice}|${language}|${text}`;
    const known = this.clips.get(key);
    if (known) return known;
    const blob = await firstValueFrom(this.api.speech(projectId, text, voice, language));
    this.clips.set(key, blob);
    return blob;
  }

  /** Fetches speech in advance. Returns how many of the texts are ready to play without the provider. */
  async prepare(projectId: string, texts: readonly string[]): Promise<number> {
    let ready = 0;
    for (const text of texts) {
      try {
        const language = speechLanguage(text, this.language());
        for (const part of speechChunks(text, this.status()?.speech.maxChars ?? 1500))
          await this.clip(projectId, part, language);
        ready++;
      } catch (error) {
        this.fail(voiceFailure(error));
        break;
      }
    }
    return ready;
  }

  private browserSpeak(text: string, language: string, mine: number, why: string): void {
    const synth = typeof speechSynthesis === 'undefined' ? null : speechSynthesis;
    const wanted = language === 'en' ? 'en' : 'ta';
    const voices = synth?.getVoices() ?? [];
    const voice = voices.find((v) => v.lang.toLowerCase().startsWith(wanted));
    if (!synth || (wanted === 'ta' && !voice)) {
      this.playback.set('idle');
      this.source.set(null);
      this.fail(`${why} Playback is not possible here; the text is still shown.`);
      this.failed();
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    if (voice) utterance.voice = voice;
    utterance.onend = () => this.finished(mine);
    utterance.onerror = () => this.unplayable(mine);
    this.source.set('browser');
    this.fail(`${why} Using your browser’s built-in voice instead (not the AI voice).`);
    this.playback.set('playing');
    synth.speak(utterance);
  }

  private finished(mine: number): void {
    if (mine !== this.generation) return;
    this.playback.set('idle');
    const ended = this.onEnded;
    this.onEnded = null;
    this.onFailed = null;
    ended?.();
  }

  pause(): void {
    if (this.playback() === 'idle') return;
    if (this.source() === 'browser') speechSynthesis.pause();
    else this.audio?.pause();
    this.playback.set('paused');
  }

  resume(): void {
    if (this.playback() !== 'paused') return;
    this.playback.set('playing');
    this.inform('');
    if (this.source() === 'browser') speechSynthesis.resume();
    else if (this.audio) void this.start(this.audio, this.generation);
  }

  stop(): void {
    this.generation++;
    this.onEnded = null;
    this.onFailed = null;
    this.releaseAudio();
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
    this.playback.set('idle');
  }

  toggleMute(): void {
    this.muted.update((m) => !m);
    if (this.muted()) this.stop();
  }

  private releaseAudio(): void {
    if (this.audio) {
      this.audio.onended = null;
      this.audio.onerror = null;
      this.audio.pause();
      this.audio = null;
    }
    if (this.url) {
      URL.revokeObjectURL(this.url);
      this.url = null;
    }
  }
}
