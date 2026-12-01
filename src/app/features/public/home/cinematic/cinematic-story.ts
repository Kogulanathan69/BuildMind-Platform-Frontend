import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { BUILD_ENV } from '../../../../core/config/build-env.token';
import { Icon } from '../../../../shared/ui/icon/icon';
import { Spinner } from '../../../../shared/ui/spinner/spinner';
import type { CinematicEngine } from './engine/cinematic-engine';
import {
  Capability,
  STATIC_REASON_TEXT,
  StaticReason,
  decideCapability,
  detectWebgl,
  readPreference,
  writePreference,
} from './capability';
import { StaticHouseIllustration } from './static-house-illustration';
import { CINEMATIC_SCENES, sceneAt, sceneLocalProgress } from './eight-scene-timeline';

/**
 * Hero + scroll-driven hybrid story (scenes 01–08). Owner: A — Customer Portal.
 * WebGL mode: a tall section with a sticky full-screen canvas; scroll progress drives the scene.
 * Static mode: the same hero and five chapters as still SVG illustrations.
 * Three.js and GSAP are imported only after the browser is known to support WebGL.
 */
@Component({
  selector: 'bm-cinematic-story',
  imports: [RouterLink, NgTemplateOutlet, Icon, Spinner, StaticHouseIllustration],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  templateUrl: './cinematic-story.html',
  styleUrl: './cinematic-story.css',
})
export class CinematicStory {
  private readonly document = inject(DOCUMENT);
  private readonly env = inject(BUILD_ENV);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly scenes = CINEMATIC_SCENES;
  protected readonly mode = signal<'webgl' | 'static' | 'pending'>('pending');
  protected readonly loading = signal(true);
  protected readonly active = signal(0);
  protected readonly capability = signal<Capability | null>(null);
  protected readonly reason = signal<StaticReason | null>(null);
  protected readonly reasonText = () => STATIC_REASON_TEXT[this.reason() ?? 'user-off'];

  private readonly story = viewChild<ElementRef<HTMLElement>>('story');
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly captions = viewChildren<ElementRef<HTMLElement>>('caption');

  private engine: CinematicEngine | null = null;
  private cleanups: (() => void)[] = [];

  constructor() {
    afterNextRender(() => this.init());
    this.destroyRef.onDestroy(() => this.teardown());
  }

  protected setAnimation(on: boolean): void {
    writePreference(this.document.defaultView?.localStorage ?? null, on ? 'on' : 'off');
    this.teardown();
    this.init();
  }

  protected goToChapter(index: number): void {
    const win = this.document.defaultView;
    const section = this.story()?.nativeElement;
    const scene = CINEMATIC_SCENES[index];
    if (!win || !section || !scene) return;
    const top = section.getBoundingClientRect().top + win.scrollY;
    const travel = section.offsetHeight - win.innerHeight;
    const target =
      index === 0
        ? Math.max(scene.start + 0.08, 0.08)
        : scene.start + (scene.end - scene.start) * 0.45;
    const reduce = win.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    win.scrollTo({ top: top + travel * target, behavior: reduce ? 'auto' : 'smooth' });
  }

  protected illustrationStage(index: number): number {
    return Math.min(index, 3);
  }

  private init(): void {
    const win = this.document.defaultView;
    if (!win) return;
    const cap = decideCapability({
      reducedMotion: win.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
      webgl: detectWebgl(this.document),
      nav: win.navigator as unknown as Parameters<typeof decideCapability>[0]['nav'],
      viewportWidth: win.innerWidth,
      preference: readPreference(win.localStorage),
    });
    this.capability.set(cap);
    if (cap.mode === 'static') {
      this.useStatic(cap.reason ?? 'user-off');
      return;
    }
    this.loading.set(true);
    this.mode.set('webgl');
    // Wait one frame so the WebGL template (canvas, captions) exists.
    win.requestAnimationFrame(() => void this.startWebgl(cap));
  }

  private async startWebgl(cap: Capability): Promise<void> {
    const canvas = this.canvas()?.nativeElement;
    const section = this.story()?.nativeElement;
    if (!canvas || !section) return;
    try {
      const mod = await import('./engine/cinematic-engine');
      if (this.mode() !== 'webgl') return;
      const engine = await mod.createCinematicEngine(canvas, {
        mobile: cap.mobile,
        lowPower: cap.lowPower,
        debug: !this.env.production,
        onContextLost: () => this.useStatic('context-lost'),
      });
      this.engine = engine;
      engine.resize(canvas.clientWidth, canvas.clientHeight);

      const resize = new ResizeObserver(() =>
        engine.resize(canvas.clientWidth, canvas.clientHeight),
      );
      resize.observe(canvas);
      const visibility = new IntersectionObserver(([entry]) =>
        entry?.isIntersecting ? engine.start() : engine.stop(),
      );
      visibility.observe(section);
      const onHidden = (): void => (this.document.hidden ? engine.stop() : engine.start());
      this.document.addEventListener('visibilitychange', onHidden);
      this.cleanups.push(
        () => resize.disconnect(),
        () => visibility.disconnect(),
        () => this.document.removeEventListener('visibilitychange', onHidden),
      );

      const unbind = await mod.bindScrollProgress(section, (p) => this.onProgress(p));
      this.cleanups.push(unbind);
      this.onProgress(0);
      this.loading.set(false);
    } catch (error) {
      console.error(
        '[BuildMind] 3D scene unavailable:',
        error instanceof Error ? error.message : 'unknown error',
      );
      this.useStatic('error');
    }
  }

  private onProgress(p: number): void {
    this.engine?.setProgress(p <= 0.57 ? (p / 0.57) * 0.82 : 1);
    this.captions().forEach((c, i) => {
      const scene = CINEMATIC_SCENES[i];
      if (!scene) return;
      const local = sceneLocalProgress(scene, p);
      const enter = Math.min(1, local / 0.2);
      const leave = i === CINEMATIC_SCENES.length - 1 ? 1 : Math.min(1, (1 - local) / 0.18);
      const o = p < 0.025 && i === 0 ? 0 : enter * leave;
      c.nativeElement.style.opacity = String(o);
      c.nativeElement.style.transform = `translateY(${(1 - o) * 16}px)`;
    });
    const index = CINEMATIC_SCENES.indexOf(sceneAt(p));
    if (index !== this.active()) this.active.set(index);
  }

  private useStatic(reason: StaticReason): void {
    this.teardown();
    this.reason.set(reason);
    this.loading.set(false);
    this.mode.set('static');
  }

  private teardown(): void {
    this.cleanups.forEach((fn) => fn());
    this.cleanups = [];
    this.engine?.dispose();
    this.engine = null;
  }
}
