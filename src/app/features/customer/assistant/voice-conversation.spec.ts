import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AppError } from '../../../core/api/app-error';
import { CustomerApi } from '../customer-api';
import { PlanEditApi } from '../plans/plan-edit-api';
import { silenceDetector } from '../plans/design-assistant/voice-session';
import { AssistantApi } from './assistant-api';
import { AssistantStore } from './assistant-store';
import { AssistantWidget } from './assistant-widget';

@Component({ template: '' })
class Blank {}

const A = '11111111-1111-4111-8111-111111111111';
const voiceStatus = {
  transcription: {
    available: true,
    model: 'stt-test',
    reason: null,
    maxSeconds: 60,
    maxBytes: 1_000_000,
  },
  speech: {
    available: true,
    model: 'tts-test',
    reason: null,
    voices: ['coral'],
    defaultVoice: 'coral',
    maxChars: 1500,
  },
  languages: ['en', 'ta', 'tanglish'],
  disclosure: 'AI-generated voice.',
};

/** The browser's microphone, recorder and audio element, as far as the assistant uses them. */
const device = {
  recording: 0,
  liveTracks: 0,
  playing: null as FakeAudio | null,
  blocked: false,
};

class FakeRecorder {
  static isTypeSupported = () => true;
  state = 'inactive';
  mimeType = 'audio/webm';
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start() {
    this.state = 'recording';
    device.recording++;
  }
  stop() {
    this.state = 'inactive';
    device.recording--;
    this.ondataavailable?.({ data: new Blob([new Uint8Array(4000)]) });
    this.onstop?.();
  }
}

class FakeAudio {
  src = '';
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(src = '') {
    this.src = src;
  }
  play(): Promise<void> {
    if (device.blocked)
      return Promise.reject(Object.assign(new Error('blocked'), { name: 'NotAllowedError' }));
    if (!this.src.startsWith('data:')) device.playing = this;
    return Promise.resolve();
  }
  pause() {
    if (device.playing === this) device.playing = null;
  }
  end() {
    device.playing = null;
    this.onended?.();
  }
}

describe('silence detection', () => {
  it('ends the turn after speech followed by a pause', () => {
    const hear = silenceDetector();
    let at = 0;
    const feed = (level: number, ms: number) => {
      let result = 'listening';
      for (let t = 0; t < ms; t += 100) result = hear(level, (at += 100));
      return result;
    };
    expect(feed(0.002, 800)).toBe('listening');
    expect(feed(0.2, 900)).toBe('listening');
    expect(feed(0.002, 900)).toBe('listening');
    expect(feed(0.002, 900)).toBe('done');
  });

  it('gives up when nothing is said', () => {
    const hear = silenceDetector();
    let result = 'listening';
    for (let at = 100; at <= 13_000; at += 100) result = hear(0.002, at);
    expect(result).toBe('nothing');
  });
});

describe('BuildMind AI voice conversation', () => {
  let fixture: ComponentFixture<AssistantWidget>;
  let store: AssistantStore;
  let api: Record<string, ReturnType<typeof vi.fn>>;

  async function settle() {
    for (let i = 0; i < 4; i++) {
      fixture.detectChanges();
      await new Promise((done) => setTimeout(done));
      await fixture.whenStable();
    }
    fixture.detectChanges();
  }
  /** Longer than the short gap between the end of a reply and the next listening turn. */
  const afterGap = async () => {
    await new Promise((done) => setTimeout(done, 600));
    await settle();
  };
  const root = () => fixture.nativeElement as HTMLElement;
  const byId = <T extends HTMLElement = HTMLElement>(id: string) =>
    root().querySelector<T>(`[data-testid="${id}"]`)!;
  const button = (label: string) =>
    [...root().querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!;
  const state = () => byId('voice-state').textContent?.trim();
  const orb = async () => {
    byId('assistant-orb').click();
    await settle();
  };
  const box = () => root().querySelector<HTMLTextAreaElement>('#bm-da-input')!;

  beforeEach(async () => {
    Object.assign(device, { recording: 0, liveTracks: 0, playing: null, blocked: false });
    vi.stubGlobal('MediaRecorder', FakeRecorder);
    vi.stubGlobal('Audio', FakeAudio);
    vi.stubGlobal('AudioContext', undefined);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:clip');
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn(() => {
          device.liveTracks++;
          return Promise.resolve({ getTracks: () => [{ stop: () => device.liveTracks-- }] });
        }),
      },
    });
    api = {
      assistantStatus: vi.fn(() => of({ available: true, model: 'llm-test', reason: null })),
      voiceStatus: vi.fn(() => of(voiceStatus)),
      transcribe: vi.fn(() => of({ text: 'What can I do here?' })),
      speech: vi.fn(() => of(new Blob(['mp3']))),
      askAssistant: vi.fn(() => of({ kind: 'reply', model: 'llm-test', reply: 'Page answer.' })),
      listProjectPlans: vi.fn(() => of({ plans: [] })),
      getLand: vi.fn(() => of(null)),
    };
    TestBed.configureTestingModule({
      imports: [AssistantWidget],
      providers: [
        provideRouter([{ path: '**', component: Blank }]),
        AssistantStore,
        { provide: CustomerApi, useValue: api },
        { provide: PlanEditApi, useValue: {} },
        { provide: AssistantApi, useValue: { ask: vi.fn() } },
      ],
    });
    store = TestBed.inject(AssistantStore);
    fixture = TestBed.createComponent(AssistantWidget);
    await TestBed.inject(Router).navigateByUrl(`/app/projects/${A}/reports`);
    store.open.set(true);
    store.tab.set('voice');
    await settle();
  });

  afterEach(() => {
    fixture.destroy();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function handsFree() {
    byId('assistant-handsfree').click();
    await settle();
    await orb();
  }

  it('keeps manual review: the transcript waits in the box until Send', async () => {
    await orb();
    expect(state()).toBe('Listening...');
    await orb();
    expect(box().value).toBe('What can I do here?');
    expect(api['askAssistant']).not.toHaveBeenCalled();
  });

  it('listens, answers aloud and listens again in hands-free mode', async () => {
    await handsFree();
    expect(state()).toBe('Listening...');
    await orb();
    expect(api['askAssistant']).toHaveBeenCalledTimes(1);
    expect(state()).toBe('Speaking...');
    expect(device.recording).toBe(0); // never records while the assistant is talking
    expect(device.liveTracks).toBe(0);
    device.playing!.end();
    await afterGap();
    expect(state()).toBe('Listening...');
    expect(device.recording).toBe(1);
  });

  it('ends the conversation at once with Stop', async () => {
    await handsFree();
    await orb();
    button('Stop').click();
    await afterGap();
    expect(device.playing).toBeNull();
    expect(device.recording).toBe(0);
    expect(state()).toBe('Ready');
  });

  it('lets the customer interrupt a reply and speak again', async () => {
    await handsFree();
    await orb();
    await orb();
    expect(device.playing).toBeNull();
    expect(state()).toBe('Listening...');
  });

  it('stops the microphone and sound when the panel closes or the project changes', async () => {
    await handsFree();
    store.open.set(false);
    await settle();
    expect(device.recording).toBe(0);
    expect(device.liveTracks).toBe(0);

    store.open.set(true);
    await settle();
    await orb();
    await TestBed.inject(Router).navigateByUrl('/app/dashboard');
    await settle();
    expect(device.recording).toBe(0);
    expect(device.liveTracks).toBe(0);
  });

  it('stops listening when the customer leaves the Voice tab or signs out', async () => {
    await handsFree();
    button('Chat').click();
    await settle();
    expect(device.recording).toBe(0);
    button('Voice').click();
    await settle();
    await orb();
    await orb();
    store.reset();
    await afterGap();
    expect(device.playing).toBeNull();
    expect(device.recording).toBe(0);
  });

  it('plays Pause, Resume, Replay and Read Aloud on a reply', async () => {
    byId<HTMLInputElement>('assistant-autoread').click();
    await orb();
    await orb();
    root().querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(state()).toBe('Speaking...');
    button('Pause').click();
    await settle();
    expect(state()).toBe('Paused');
    expect(device.playing).toBeNull();
    button('Resume').click();
    await settle();
    expect(device.playing).not.toBeNull();
    button('Stop').click();
    await settle();
    button('Replay').click();
    await settle();
    expect(state()).toBe('Speaking...');
    button('Stop').click();
    await settle();
    button('Read Aloud').click();
    await settle();
    expect(state()).toBe('Speaking...');
  });

  it('says when the browser blocks the sound and plays it on Resume', async () => {
    byId<HTMLInputElement>('assistant-autoread').click();
    await orb();
    await orb();
    device.blocked = true;
    root().querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(state()).toBe('Paused');
    expect(root().textContent).toContain('blocked');
    device.blocked = false;
    button('Resume').click();
    await settle();
    expect(device.playing).not.toBeNull();
  });

  it('fetches the speech again after audio that could not be played', async () => {
    byId<HTMLInputElement>('assistant-autoread').click();
    await orb();
    await orb();
    root().querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle();
    device.playing!.onerror?.();
    await settle();
    expect(root().textContent).toContain('could not be played');
    button('Replay').click();
    await settle();
    expect(api['speech']).toHaveBeenCalledTimes(2);
    expect(state()).toBe('Speaking...');
  });

  it('reads the reply aloud even when the AI model was unavailable', async () => {
    api['askAssistant']!.mockReturnValue(
      throwError(() => new AppError({ kind: 'rate-limited', status: 429, message: 'x' })),
    );
    byId<HTMLInputElement>('assistant-autoread').click();
    await orb();
    await orb();
    root().querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(api['speech']).toHaveBeenCalled();
    expect(state()).toBe('Speaking...');
  });

  it('shows the transcription failure and ends hands-free instead of looping', async () => {
    api['transcribe']!.mockReturnValue(
      throwError(() => new AppError({ kind: 'rate-limited', status: 429, message: 'x' })),
    );
    await handsFree();
    await orb();
    await afterGap();
    expect(root().textContent).toContain('usage limit');
    expect(device.recording).toBe(0);
    expect(api['askAssistant']).not.toHaveBeenCalled();
  });

  it('shows a denied microphone clearly', async () => {
    vi.mocked(navigator.mediaDevices.getUserMedia).mockRejectedValue(
      Object.assign(new Error('no'), { name: 'NotAllowedError' }),
    );
    await handsFree();
    expect(root().textContent).toContain('Microphone permission was denied');
    expect(state()).toBe('Ready');
  });
});
