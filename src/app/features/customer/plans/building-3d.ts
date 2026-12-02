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
import { Box, buildingBoxes } from '../../../shared/plan/building-model';
import {
  elevations,
  projectionSvg,
  roofPlanSvg,
  sections,
} from '../../../shared/plan/building-drawings';
import { levelName } from '../../../shared/plan/drawing-export';
import { PlanFloor } from '../../../shared/plan/plan-geometry';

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
      scene.background = new THREE.Color(0xf7f4ee);
      scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a8a, 2.2));
      const sun = new THREE.DirectionalLight(0xffffff, 1.6);
      sun.position.set(-20, -30, 40);
      scene.add(sun);
      const boxes = buildingBoxes(this.floors());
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
      for (const b of boxes) {
        let m = materials.get(b.kind);
        if (!m) {
          m = new THREE.MeshStandardMaterial({
            color: COLOURS[b.kind],
            transparent: b.kind === 'glass',
            opacity: b.kind === 'glass' ? 0.55 : 1,
          });
          materials.set(b.kind, m);
        }
        const mesh = new THREE.Mesh(geometry, m);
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
        new THREE.MeshStandardMaterial({ color: 0xdfe6d3 }),
      );
      scene.add(ground);
      const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 1000);
      camera.up.set(0, 0, 1);
      const controls = new OrbitControls(camera, renderer.domElement);
      this.resetView = () => {
        camera.position.set(size * 0.9, -size * 1.3, size * 0.9);
        controls.target.set(0, 0, 2);
        controls.update();
      };
      this.resetView();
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
  }
}
