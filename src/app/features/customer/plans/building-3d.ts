import { gateSideIndexes } from './site-gates';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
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
import { levelPoints, planAngle } from '../../../shared/plan/planning-frame';
import { entranceOf } from '../../../shared/plan/drawing-export';
import { CustomerApi, ProjectPlan } from '../customer-api';
import { Parcel, fittingElements, parcelOf } from './saved-drawings';
import { V3Api } from './v3/v3-api';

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
  /** The saved plan, so its land can be shown around the model. */
  readonly plan = input<ProjectPlan | null>(null);
  private readonly injector = inject(Injector);
  protected readonly siteShown = signal(false);
  protected readonly siteNote = signal('');
  private addSite: ((parcel: Parcel) => { visible: boolean }) | null = null;
  private site: { visible: boolean } | null = null;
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
      this.addSite = (parcel) => {
        const angle = planAngle(this.floors());
        const at = (p: { x: number; y: number }, z: number) =>
          new THREE.Vector3(p.x - centre.x, p.y - centre.y, z);
        const group = new THREE.Group();
        const line = (points: readonly { x: number; y: number }[], color: number, z: number) =>
          group.add(
            new THREE.LineLoop(
              new THREE.BufferGeometry().setFromPoints(points.map((p) => at(p, z))),
              new THREE.LineBasicMaterial({ color }),
            ),
          );
        const flat = (
          points: readonly { x: number; y: number }[],
          color: number,
          z: number,
          opacity = 1,
        ) => {
          const shape = new THREE.Shape(
            points.map((p) => new THREE.Vector2(p.x - centre.x, p.y - centre.y)),
          );
          const mesh = new THREE.Mesh(
            new THREE.ShapeGeometry(shape),
            new THREE.MeshStandardMaterial({
              color,
              side: THREE.DoubleSide,
              transparent: opacity < 1,
              opacity,
            }),
          );
          mesh.position.z = z;
          group.add(mesh);
        };
        const land = levelPoints(parcel.land, angle);
        line(land, 0x2b2b2b, 0.08);
        for (const part of parcel.envelope ?? []) line(levelPoints(part, angle), 0x2e8b57, 0.06);
        // Setback zones: the band each applied setback keeps clear along its side, drawn inside the parcel.
        const middle = {
          x: land.reduce((a, p) => a + p.x, 0) / land.length,
          y: land.reduce((a, p) => a + p.y, 0) / land.length,
        };
        const bands = new Map<number, number>();
        for (const b of parcel.setbacks ?? [])
          bands.set(b.edgeIndex, Math.max(bands.get(b.edgeIndex) ?? 0, b.distanceM));
        for (const [i, depth] of bands) {
          const p = land[i];
          const q = land[(i + 1) % land.length];
          if (!p || !q) continue;
          const length = Math.hypot(q.x - p.x, q.y - p.y) || 1;
          let nx = -(q.y - p.y) / length;
          let ny = (q.x - p.x) / length;
          if (nx * (middle.x - p.x) + ny * (middle.y - p.y) < 0) {
            nx = -nx;
            ny = -ny;
          }
          flat(
            [
              p,
              q,
              { x: q.x + nx * depth, y: q.y + ny * depth },
              { x: p.x + nx * depth, y: p.y + ny * depth },
            ],
            0xe0a030,
            0.03,
            0.28,
          );
        }
        land.forEach((p, i) => {
          if (parcel.roles?.[i] !== 'FRONT') return;
          const q = land[(i + 1) % land.length]!;
          // A frontage the survey calls a lane or path (and not a road) keeps that colour: it is not drawn as a road.
          const kinds = parcel.edgeKinds?.[i] ?? [];
          const notRoad =
            !kinds.includes('ROAD') && (kinds.includes('LANE') || kinds.includes('PATH'));
          const strip = new THREE.Mesh(
            new THREE.BoxGeometry(Math.hypot(q.x - p.x, q.y - p.y), 0.35, 0.12),
            new THREE.MeshStandardMaterial({ color: notRoad ? 0x4aa3a3 : 0xc9a227 }),
          );
          strip.position.copy(at({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, 0.06));
          strip.rotation.z = Math.atan2(q.y - p.y, q.x - p.x);
          group.add(strip);
        });
        // Gate evidence is per side: the whole side carries a violet rail, because no position is surveyed.
        for (const i of gateSideIndexes(parcel.edgeKinds, land.length)) {
          const p = land[i]!;
          const q = land[(i + 1) % land.length]!;
          const rail = new THREE.Mesh(
            new THREE.BoxGeometry(Math.hypot(q.x - p.x, q.y - p.y), 0.18, 0.7),
            new THREE.MeshStandardMaterial({ color: 0x7a5cf0, transparent: true, opacity: 0.55 }),
          );
          rail.position.copy(at({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, 0.35));
          rail.rotation.z = Math.atan2(q.y - p.y, q.x - p.x);
          group.add(rail);
        }
        const ground = [...this.floors()].sort((a, b) => a.level - b.level)[0]!;
        for (const e of fittingElements(ground, parcel.siteElements ?? []))
          flat(
            levelPoints(e.polygon, angle),
            e.kind === 'PEDESTRIAN_PATH' ? 0xd2b48c : 0x9fb4cc,
            0.04,
          );
        const door = entranceOf(ground);
        if (door) {
          const mark = new THREE.Mesh(
            new THREE.ConeGeometry(0.35, 0.8, 12),
            new THREE.MeshStandardMaterial({ color: 0x8b1e1e }),
          );
          mark.position.copy(at(levelPoints([door], angle)[0]!, 3.4));
          mark.rotation.x = -Math.PI / 2;
          group.add(mark);
        }
        if (parcel.northBearingDeg != null) {
          const a = ((parcel.northBearingDeg + angle) * Math.PI) / 180;
          const corner = {
            x: Math.max(...land.map((p) => p.x)),
            y: Math.max(...land.map((p) => p.y)),
          };
          group.add(
            new THREE.ArrowHelper(
              new THREE.Vector3(Math.sin(a), Math.cos(a), 0),
              at(corner, 0.2),
              3,
              0x8b1e1e,
              1,
              0.7,
            ),
          );
        }
        scene.add(group);
        return group;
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

  protected async toggleSite(): Promise<void> {
    const plan = this.plan();
    if (!plan) return;
    if (!this.site) {
      const parcel = await parcelOf(this.injector.get(CustomerApi), plan, this.injector.get(V3Api));
      if (!parcel || !this.addSite) {
        this.siteNote.set('The land for this saved plan is not available.');
        return;
      }
      this.site = this.addSite(parcel);
      this.site.visible = false;
      this.siteNote.set(
        'Dark line: land boundary · Gold: confirmed road side · Green line: buildable area · ' +
          'Tan: walking path · Amber band: setback · Teal strip: surveyed lane or path · Violet rail: a gate is on this side (position not surveyed) · Red cone: entrance · ' +
          (parcel.northBearingDeg == null ? 'North not established' : 'Red arrow: north'),
      );
    }
    this.siteShown.set(!this.siteShown());
    this.site.visible = this.siteShown();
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
