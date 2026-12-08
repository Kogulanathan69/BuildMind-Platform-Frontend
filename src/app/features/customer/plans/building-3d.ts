import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { DomSanitizer, SafeUrl } from '@angular/platform-browser';
import { Box, buildingBoxes, levelZ } from '../../../shared/plan/building-model';
import {
  elevations,
  projectionSvg,
  roofPlanSvg,
  sections,
} from '../../../shared/plan/building-drawings';
import { levelName } from '../../../shared/plan/drawing-export';
import { PlanFloor } from '../../../shared/plan/plan-geometry';

type ViewMode = 'exterior' | 'cutaway' | 'top';

const COLOURS: Record<Box['kind'], number> = {
  'wall-ext': 0xf4f1ea,
  'wall-int': 0xd9d5cc,
  slab: 0xb9b6ae,
  roof: 0x9a978f,
  parapet: 0xece8df,
  stair: 0x8c7a5b,
  glass: 0x8fb3d9,
  door: 0x6b4f2e,
};

/**
 * Concept 3D model, elevations, sections and roof plan of the saved plan. Every view is built from the
 * same building model as the 2D drawing; heights are concept defaults. Three.js is loaded only on demand.
 */
@Component({
  selector: 'bm-building-3d',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './building-3d.html',
  styleUrl: './building-3d.css',
})
export class Building3d {
  readonly floors = input.required<readonly PlanFloor[]>();
  private readonly host = viewChild<ElementRef<HTMLDivElement>>('viewport');
  private readonly sanitizer = inject(DomSanitizer);
  protected readonly open = signal(false);
  protected readonly failed = signal('');
  protected readonly hidden = signal<ReadonlySet<number>>(new Set());
  protected readonly levels = computed(() =>
    [...this.floors()].map((f) => f.level).sort((a, b) => a - b),
  );
  protected readonly levelName = levelName;
  protected readonly views = computed(() => {
    const f = this.floors();
    const url = (svg: string): SafeUrl =>
      // our own generated SVG (no user markup), shown as an image
      this.sanitizer.bypassSecurityTrustUrl(
        `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
      );
    return [
      ...elevations(f).map((p) => ({ title: p.title, src: url(projectionSvg(p)) })),
      ...sections(f).map((p) => ({ title: p.title, src: url(projectionSvg(p)) })),
      { title: 'Roof plan', src: url(roofPlanSvg(f)) },
    ];
  });
  private dispose: (() => void) | null = null;
  private groups = new Map<number, { visible: boolean }>();
  private resetView: (() => void) | null = null;
  private applyView: ((view: ViewMode) => void) | null = null;
  protected readonly mode = signal<ViewMode>('exterior');

  constructor() {
    inject(DestroyRef).onDestroy(() => this.dispose?.());
  }

  protected async show(): Promise<void> {
    if (this.dispose) return;
    this.open.set(true);
    await new Promise((r) => setTimeout(r)); // let the viewport become visible so it has a width
    const el = this.host()?.nativeElement;
    if (!el) return;
    try {
      const THREE = await import('three');
      const { OrbitControls } = await import('three/examples/jsm/controls/OrbitControls.js');
      const renderer = new THREE.WebGLRenderer({ antialias: true });
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      const width = el.clientWidth || 640;
      const height = Math.max(320, Math.round(width * 0.6));
      renderer.setSize(width, height);
      el.replaceChildren(renderer.domElement);
      renderer.domElement.setAttribute(
        'aria-label',
        'Concept 3D model; drag to orbit, scroll to zoom',
      );
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0xe9eef2);
      scene.add(new THREE.HemisphereLight(0xffffff, 0x77705f, 1.6));
      const sun = new THREE.DirectionalLight(0xfff1dc, 2.1);
      sun.position.set(-20, -30, 40);
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.bias = -0.0005;
      scene.add(sun);
      const boxes = buildingBoxes(this.floors(), true);
      const xs = boxes.flatMap((b) => [b.cx - b.sx / 2, b.cx + b.sx / 2]);
      const ys = boxes.flatMap((b) => [b.cy - b.sy / 2, b.cy + b.sy / 2]);
      const centre = new THREE.Vector3(
        (Math.min(...xs) + Math.max(...xs)) / 2,
        (Math.min(...ys) + Math.max(...ys)) / 2,
        0,
      );
      const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
      const geometry = new THREE.BoxGeometry(1, 1, 1);
      const materials = new Map<Box['kind'], InstanceType<typeof THREE.MeshStandardMaterial>>();
      const groups = new Map<number, InstanceType<typeof THREE.Group>>();
      const tops: InstanceType<typeof THREE.Mesh>[] = [];
      for (const b of boxes) {
        let m = materials.get(b.kind);
        if (!m) {
          m = new THREE.MeshStandardMaterial({
            color: COLOURS[b.kind],
            transparent: b.kind === 'glass',
            opacity: b.kind === 'glass' ? 0.55 : 1,
            roughness: b.kind === 'glass' ? 0.1 : 0.85,
            metalness: b.kind === 'glass' ? 0.3 : 0,
          });
          materials.set(b.kind, m);
        }
        const mesh = new THREE.Mesh(geometry, m);
        mesh.castShadow = b.kind !== 'glass';
        mesh.receiveShadow = true;
        if (b.kind === 'roof' || b.kind === 'parapet') tops.push(mesh);
        mesh.position.set(b.cx - centre.x, b.cy - centre.y, b.cz);
        mesh.scale.set(b.sx, b.sy, b.sz);
        let g = groups.get(b.level);
        if (!g) {
          g = new THREE.Group();
          groups.set(b.level, g);
          scene.add(g);
        }
        g.add(mesh);
      }
      const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(size * 3, size * 3),
        new THREE.MeshStandardMaterial({ color: 0xb9c7a4, roughness: 1 }),
      );
      ground.receiveShadow = true;
      scene.add(ground);
      const reach = size * 1.2;
      Object.assign(sun.shadow.camera, {
        left: -reach,
        right: reach,
        top: reach,
        bottom: -reach,
        far: 150,
      });
      sun.shadow.camera.updateProjectionMatrix();
      const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 1000);
      camera.up.set(0, 0, 1);
      const controls = new OrbitControls(camera, renderer.domElement);
      this.resetView = () => {
        if (this.mode() === 'top') camera.position.set(0, -0.01, size * 2.1);
        else if (this.mode() === 'cutaway')
          camera.position.set(size * 0.55, -size * 0.85, size * 1.25);
        else camera.position.set(size * 0.9, -size * 1.3, size * 0.9);
        controls.target.set(0, 0, this.mode() === 'exterior' ? 2 : 0.5);
        controls.update();
      };
      // Cutaway and top views take the roof off; cutaway also cuts the walls so the rooms can be seen.
      this.applyView = (view) => {
        this.mode.set(view);
        for (const mesh of tops) mesh.visible = view === 'exterior';
        const highest = Math.max(...this.levels().filter((l) => !this.hidden().has(l)), 0);
        renderer.clippingPlanes =
          view === 'cutaway'
            ? [new THREE.Plane(new THREE.Vector3(0, 0, -1), levelZ(highest) + 1.4)]
            : [];
        this.resetView?.();
      };
      this.applyView(this.mode());
      this.groups = groups as unknown as Map<number, { visible: boolean }>;
      let frame = 0;
      const loop = () => {
        controls.update();
        renderer.render(scene, camera);
        frame = requestAnimationFrame(loop);
      };
      loop();
      this.dispose = () => {
        cancelAnimationFrame(frame);
        controls.dispose();
        geometry.dispose();
        materials.forEach((m) => m.dispose());
        renderer.dispose();
      };
    } catch {
      this.failed.set(
        '3D view is not available in this browser (WebGL is required). The drawings below still work.',
      );
    }
  }

  protected setView(view: ViewMode): void {
    this.applyView?.(view);
  }

  protected fullscreen(): void {
    void this.host()?.nativeElement.requestFullscreen?.();
  }

  protected reset(): void {
    this.resetView?.();
  }

  protected toggleLevel(level: number): void {
    const next = new Set(this.hidden());
    if (next.has(level)) next.delete(level);
    else next.add(level);
    this.hidden.set(next);
    const g = this.groups.get(level);
    if (g) g.visible = !next.has(level);
    if (this.mode() === 'cutaway') this.applyView?.('cutaway');
  }
}
