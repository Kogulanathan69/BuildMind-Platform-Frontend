import { MeasurePipe } from '../../../../shared/format/area.pipe';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { EvidencePanel } from './evidence-panel';
import { firstValueFrom } from 'rxjs';
import { AppError } from '../../../../core/api/app-error';
import { ArchitectDirectoryEntry, CustomerApi } from '../../customer-api';
import { downloadFile } from '../plan-exports';
import { RouterLink } from '@angular/router';
import { buildZipBlob } from '../../../../shared/plan/zip-builder';
import {
  ARTIFACT_KINDS,
  ArtifactJob,
  ArtifactKind,
  Evidence,
  EditOperation,
  EditResult,
  Proposal,
  Refinement,
  Review,
  RevisionSummary,
  RevisionV3,
  V3Api,
  V3_REVIEW_POLICY,
  inverseOf,
} from './v3-api';
import {
  LAYER_GROUPS,
  ViewBox,
  pan,
  sanitizeSheet,
  setLayerVisible,
  sheetLayers,
  zoomAt,
} from './svg-sheet';

type Tab = 'drawings' | 'edit' | 'refine' | 'history' | 'evidence' | 'downloads' | 'review';
interface UndoEntry {
  readonly op: EditOperation;
  readonly inverse: EditOperation;
}

/**
 * V3 plan studio: drawings rendered by the server from the authoritative revision, backend-validated editing with
 * undo/redo, controlled refinement proposals, revision history with comparison and server-side drawing packages.
 * It never shows a success the backend did not report; rejected edits list the backend's reasons.
 */
import { currentPlanRefusal } from '../plan-currency';

@Component({
  selector: 'bm-v3-studio',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MeasurePipe, FormsModule, EvidencePanel, RouterLink],
  templateUrl: './v3-studio.html',
  styleUrl: './v3-studio.css',
})
export class V3Studio implements OnInit {
  readonly projectId = input.required<string>();
  readonly planId = input.required<string>();
  private readonly api = inject(V3Api);
  private readonly customer = inject(CustomerApi);
  private readonly sheetHost = viewChild<ElementRef<HTMLDivElement>>('sheetHost');

  protected readonly tab = signal<Tab>('drawings');
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly unavailable = signal(false);
  protected readonly revisions = signal<RevisionSummary[]>([]);
  protected readonly current = signal<RevisionV3 | null>(null);
  protected readonly selectedSpace = signal<string>('');
  protected readonly step = signal(0.1);
  protected readonly lastEdit = signal<EditResult | null>(null);
  protected readonly undoStack = signal<UndoEntry[]>([]);
  protected readonly redoStack = signal<UndoEntry[]>([]);
  protected readonly request = signal('');
  protected readonly refinement = signal<Refinement | null>(null);
  protected readonly compareA = signal<number | null>(null);
  protected readonly compareB = signal<number | null>(null);
  protected readonly comparison = signal<{ name: string; a: number | null; b: number | null }[]>(
    [],
  );
  protected readonly kinds = signal<Record<ArtifactKind, boolean>>({
    PDF_A3: true,
    PDF_A1: true,
    DXF: true,
    SVG: true,
  });
  protected readonly job = signal<ArtifactJob | null>(null);
  protected readonly sheets = signal<{ id: string; label: string }[]>([]);
  protected readonly activeSheet = signal<string>('');
  protected readonly layers = signal<string[]>([]);
  protected readonly hidden = signal<Record<string, boolean>>({});
  protected readonly viewBox = signal<ViewBox | null>(null);
  protected readonly artifactKinds = ARTIFACT_KINDS;
  protected readonly packagingDrawings = signal(false);
  protected readonly layerGroups = Object.keys(LAYER_GROUPS);

  protected readonly rooms = computed(() =>
    (this.current()?.geometry.floors ?? []).flatMap((f) =>
      f.spaces.filter((s) => s.category === 'ROOM').map((s) => ({ ...s, level: f.level })),
    ),
  );
  protected readonly revisionNumber = computed(() => this.current()?.revision ?? 0);
  protected readonly tabs: readonly { id: Tab; label: string }[] = [
    { id: 'drawings', label: 'Drawings' },
    { id: 'edit', label: 'Edit' },
    { id: 'refine', label: 'Refine' },
    { id: 'history', label: 'History' },
    { id: 'evidence', label: 'Evidence' },
    { id: 'downloads', label: 'Downloads' },
    { id: 'review', label: 'Architect review' },
  ];
  protected readonly evidence = signal<Evidence | null>(null);
  protected readonly evidenceUnavailable = signal('');
  protected readonly reviews = signal<Review[]>([]);
  protected readonly architectId = signal('');
  /** Directory of eligible architects; null until it has loaded. */
  protected readonly architects = signal<readonly ArchitectDirectoryEntry[] | null>(null);
  protected readonly reviewNote = signal('');
  protected readonly consent = signal(false);
  /** The policy text version the customer acknowledges when sharing; shown next to the consent box. */
  protected readonly policyVersion = V3_REVIEW_POLICY;
  protected readonly canSubmitReview = computed(
    () =>
      this.consent() &&
      /^[0-9a-f-]{36}$/i.test(this.architectId().trim()) &&
      this.job()?.state === 'SUCCEEDED' &&
      this.job()?.revision === this.revisionNumber(),
  );
  private fullBox: ViewBox | null = null;
  private svg: SVGSVGElement | null = null;

  async ngOnInit(): Promise<void> {
    await this.reload();
  }

  protected async reload(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      const list = await firstValueFrom(this.api.revisions(this.projectId(), this.planId()));
      this.revisions.set(list);
      const latest = list.at(-1);
      if (latest)
        this.current.set(
          await firstValueFrom(this.api.revision(this.projectId(), this.planId(), latest.revision)),
        );
    } catch (e) {
      this.fail(e, true);
    } finally {
      this.loading.set(false);
    }
  }

  private fail(e: unknown, initial = false): void {
    const err = e instanceof AppError ? e : null;
    if (initial && (err?.kind === 'config' || err?.status === 404)) {
      this.unavailable.set(true); // honest empty state: no V3 revision, or V3 not enabled in this build
      return;
    }
    this.error.set(err?.message ?? 'The request did not complete. Nothing was changed.');
  }

  // ---------------------------------------------------------------- evidence
  protected async loadEvidence(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    this.evidenceUnavailable.set('');
    try {
      const report = await firstValueFrom(
        this.api.evidence(this.projectId(), this.planId(), this.revisionNumber()),
      );
      if (report.geometryIntegrityHash !== this.current()?.integrityHash) {
        this.evidence.set(null);
        this.evidenceUnavailable.set('The evidence returned does not belong to this revision.');
        return;
      }
      this.evidence.set(report);
    } catch (e) {
      const err = e instanceof AppError ? e : null;
      this.evidence.set(null);
      this.evidenceUnavailable.set(
        err?.kind === 'conflict' || err?.status === 409
          ? 'No regulation context was recorded for this plan, so per-rule evidence cannot be computed.'
          : (err?.message ?? 'Evidence is not available right now.'),
      );
    } finally {
      this.loading.set(false);
    }
  }

  // ---------------------------------------------------------------- architect review
  protected async loadReviews(): Promise<void> {
    try {
      const all = await firstValueFrom(this.api.projectReviews(this.projectId()));
      this.reviews.set(all.filter((r) => r.planId === this.planId()));
    } catch (e) {
      this.fail(e);
    }
  }

  protected async loadArchitects(): Promise<void> {
    try {
      this.architects.set(await firstValueFrom(this.customer.listArchitects()));
    } catch (e) {
      this.fail(e);
    }
  }

  protected async submitReview(): Promise<void> {
    const job = this.job();
    if (!this.canSubmitReview() || !job) return;
    this.loading.set(true);
    this.error.set('');
    try {
      await firstValueFrom(
        this.api.submitReview(this.projectId(), this.planId(), {
          revision: this.revisionNumber(),
          artifactJobId: job.id,
          architectId: this.architectId().trim(),
          explicitConsent: true,
          policyVersion: this.policyVersion,
          note: this.reviewNote().trim() || undefined,
        }),
      );
      this.consent.set(false);
      this.reviewNote.set('');
      await this.loadReviews();
    } catch (e) {
      this.fail(e);
    } finally {
      this.loading.set(false);
    }
  }

  protected async withdraw(reviewId: string): Promise<void> {
    try {
      await firstValueFrom(this.api.withdrawReview(reviewId));
      await this.loadReviews();
    } catch (e) {
      this.fail(e);
    }
  }

  protected selectTab(t: Tab): void {
    this.tab.set(t);
    if (
      t === 'evidence' &&
      this.evidence()?.geometryIntegrityHash !== this.current()?.integrityHash
    )
      void this.loadEvidence();
    if (t === 'review') {
      void this.loadReviews();
      void this.loadArchitects();
    }
  }

  // ---------------------------------------------------------------- editing
  protected async resize(side: 'N' | 'S' | 'E' | 'W', sign: 1 | -1): Promise<void> {
    const room = this.rooms().find((r) => r.id === this.selectedSpace());
    if (!room) return;
    const op: EditOperation = {
      op: 'RESIZE_ROOM',
      level: room.level,
      spaceId: room.id,
      side,
      deltaM: Math.round(sign * this.step() * 1000) / 1000,
    };
    await this.apply(op, inverseOf(op), 'new');
  }

  protected async undo(): Promise<void> {
    const top = this.undoStack().at(-1);
    if (top) await this.apply(top.inverse, top.op, 'undo');
  }

  protected async redo(): Promise<void> {
    const top = this.redoStack().at(-1);
    if (top) await this.apply(top.op, top.inverse, 'redo');
  }

  private async apply(
    op: EditOperation,
    inverse: EditOperation | null,
    mode: 'new' | 'undo' | 'redo',
  ): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      const result = await firstValueFrom(
        this.api.edit(this.projectId(), this.planId(), this.revisionNumber(), [op]),
      );
      this.lastEdit.set(result);
      if (result.status === 'ACCEPTED' && result.revision) {
        this.current.set(result.revision);
        this.revisions.update((r) => [
          ...r,
          {
            revision: result.revision!.revision,
            integrityHash: result.revision!.integrityHash,
            parentIntegrityHash: null,
            source: result.revision!.source,
            changeSummary: result.changes.join('; '),
            createdAtUtc: '',
          },
        ]);
        if (mode === 'new' && inverse) {
          this.undoStack.update((s) => [...s, { op, inverse }]);
          this.redoStack.set([]);
        } else if (mode === 'undo') {
          const top = this.undoStack().at(-1)!;
          this.undoStack.update((s) => s.slice(0, -1));
          this.redoStack.update((s) => [...s, top]);
        } else if (mode === 'redo') {
          const top = this.redoStack().at(-1)!;
          this.redoStack.update((s) => s.slice(0, -1));
          this.undoStack.update((s) => [...s, top]);
        }
      }
    } catch (e) {
      this.fail(e);
    } finally {
      this.loading.set(false);
    }
  }

  // ---------------------------------------------------------------- refinement
  protected async refine(): Promise<void> {
    const text = this.request().trim();
    if (text.length < 3) return;
    this.loading.set(true);
    this.error.set('');
    try {
      this.refinement.set(
        await firstValueFrom(
          this.api.refine(this.projectId(), this.planId(), this.revisionNumber(), text),
        ),
      );
    } catch (e) {
      this.fail(e);
    } finally {
      this.loading.set(false);
    }
  }

  protected async confirm(p: Proposal): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      const result = await firstValueFrom(
        this.api.confirm(this.projectId(), this.planId(), p.proposalId),
      );
      this.lastEdit.set(result);
      if (result.status === 'ACCEPTED' && result.revision) {
        this.current.set(result.revision);
        this.refinement.set(null);
        await this.reload();
      }
    } catch (e) {
      this.fail(e);
    } finally {
      this.loading.set(false);
    }
  }

  protected async decline(p: Proposal): Promise<void> {
    try {
      await firstValueFrom(this.api.decline(this.projectId(), this.planId(), p.proposalId));
      this.refinement.update((r) =>
        r ? { ...r, proposals: r.proposals.filter((x) => x.proposalId !== p.proposalId) } : r,
      );
    } catch (e) {
      this.fail(e);
    }
  }

  // ---------------------------------------------------------------- history
  protected async compare(): Promise<void> {
    const a = this.compareA();
    const b = this.compareB();
    if (a === null || b === null) return;
    try {
      const [ra, rb] = await Promise.all([
        firstValueFrom(this.api.revision(this.projectId(), this.planId(), a)),
        firstValueFrom(this.api.revision(this.projectId(), this.planId(), b)),
      ]);
      this.comparison.set(compareRevisions(ra, rb));
    } catch (e) {
      this.fail(e);
    }
  }

  // ---------------------------------------------------------------- artifacts and drawings
  protected toggleKind(kind: ArtifactKind): void {
    this.kinds.update((k) => ({ ...k, [kind]: !k[kind] }));
  }

  protected async generate(): Promise<void> {
    const chosen = ARTIFACT_KINDS.filter((k) => this.kinds()[k]);
    if (!chosen.length || !this.current()) return;
    this.loading.set(true);
    this.error.set('');
    try {
      const key = `rev${this.revisionNumber()}-${chosen.join('-')}-${crypto.randomUUID().slice(0, 8)}`;
      let job = await firstValueFrom(
        this.api.createArtifacts(
          this.projectId(),
          this.planId(),
          this.revisionNumber(),
          chosen,
          key,
        ),
      );
      for (let i = 0; i < 60 && ['QUEUED', 'RUNNING', 'RETRY_WAIT'].includes(job.state); i++) {
        this.job.set(job);
        await new Promise((r) => setTimeout(r, 2000));
        job = await firstValueFrom(this.api.job(job.id));
      }
      this.job.set(job);
      this.sheets.set(
        job.artifacts.filter((a) => a.kind === 'SVG').map((a) => ({ id: a.id, label: a.fileName })),
      );
      const first = this.sheets()[0];
      if (first) await this.showSheet(first.id);
    } catch (e) {
      this.fail(e);
    } finally {
      this.loading.set(false);
    }
  }

  protected async cancelJob(): Promise<void> {
    const job = this.job();
    if (job) this.job.set(await firstValueFrom(this.api.cancel(job.id)));
  }

  /** Drawing files of an outdated plan are not handed out as current. */
  private async allowedToExport(): Promise<boolean> {
    const refusal = await currentPlanRefusal(this.customer, this.projectId(), this.planId());
    if (refusal) this.error.set(refusal);
    return !refusal;
  }

  protected async download(id: string, fileName: string, mediaType: string): Promise<void> {
    try {
      if (!(await this.allowedToExport())) return;
      downloadFile(fileName, mediaType, await firstValueFrom(this.api.download(id)));
    } catch (e) {
      this.fail(e);
    }
  }

  protected async downloadDrawingPackage(): Promise<void> {
    const job = this.job();
    if (job?.state !== 'SUCCEEDED' || !job.artifacts.length || this.packagingDrawings()) return;
    const projectId = this.projectId();
    const planId = this.planId();
    if (job.revision !== this.revisionNumber()) return;
    this.packagingDrawings.set(true);
    try {
      if (!(await this.allowedToExport())) return;
      const entries = [];
      for (const artifact of job.artifacts) {
        const blob = await firstValueFrom(this.api.download(artifact.id));
        if (
          this.job()?.id !== job.id ||
          this.projectId() !== projectId ||
          this.planId() !== planId ||
          this.revisionNumber() !== job.revision
        )
          return;
        entries.push({
          name: artifact.fileName.replace(/[^a-zA-Z0-9._-]/g, '_'),
          data: new Uint8Array(await blob.arrayBuffer()),
        });
      }
      if (
        this.job()?.id !== job.id ||
        this.projectId() !== projectId ||
        this.planId() !== planId ||
        this.revisionNumber() !== job.revision
      )
        return;
      downloadFile(
        `buildmind-drawings-r${job.revision}.zip`,
        'application/zip',
        buildZipBlob(entries),
      );
    } catch (error) {
      this.fail(error);
    } finally {
      this.packagingDrawings.set(false);
    }
  }

  protected async showSheet(id: string): Promise<void> {
    this.activeSheet.set(id);
    const projectId = this.projectId();
    const planId = this.planId();
    const revision = this.revisionNumber();
    const isCurrent = () =>
      this.activeSheet() === id &&
      this.projectId() === projectId &&
      this.planId() === planId &&
      this.revisionNumber() === revision;
    let svg: ReturnType<typeof sanitizeSheet>;
    try {
      const blob = await firstValueFrom(this.api.download(id));
      if (!isCurrent()) return;
      svg = sanitizeSheet(await blob.text());
    } catch (error) {
      if (isCurrent()) this.fail(error);
      return;
    }
    if (!isCurrent()) return;
    const host = this.sheetHost()?.nativeElement;
    if (!svg || !host) {
      this.error.set('The drawing sheet could not be displayed.');
      return;
    }
    host.replaceChildren(svg);
    this.svg = svg;
    const [x, y, w, h] = (svg.getAttribute('viewBox') ?? '0 0 420 297').split(/\s+/).map(Number);
    this.fullBox = { x: x ?? 0, y: y ?? 0, w: w ?? 420, h: h ?? 297 };
    this.viewBox.set(this.fullBox);
    this.layers.set(sheetLayers(svg));
    for (const [group, hidden] of Object.entries(this.hidden())) this.applyGroup(group, !hidden);
  }

  protected toggleGroup(group: string): void {
    const hidden = !this.hidden()[group];
    this.hidden.update((h) => ({ ...h, [group]: hidden }));
    this.applyGroup(group, !hidden);
  }

  private applyGroup(group: string, visible: boolean): void {
    if (!this.svg) return;
    for (const layer of LAYER_GROUPS[group] ?? []) setLayerVisible(this.svg, layer, visible);
  }

  protected zoom(factor: number): void {
    const vb = this.viewBox();
    if (!vb || !this.fullBox) return;
    this.setBox(zoomAt(vb, this.fullBox, factor, vb.x + vb.w / 2, vb.y + vb.h / 2));
  }

  protected move(dx: number, dy: number): void {
    const vb = this.viewBox();
    if (vb) this.setBox(pan(vb, dx * vb.w * 0.15, dy * vb.h * 0.15));
  }

  protected fit(): void {
    if (this.fullBox) this.setBox(this.fullBox);
  }

  protected fullscreen(): void {
    void this.sheetHost()?.nativeElement.requestFullscreen?.();
  }

  private setBox(vb: ViewBox): void {
    this.viewBox.set(vb);
    this.svg?.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
  }
}

/** Room-by-room area comparison of two revisions (spaces matched by id; added or removed spaces shown as empty). */
export function compareRevisions(
  a: RevisionV3,
  b: RevisionV3,
): { name: string; a: number | null; b: number | null }[] {
  const areas = (r: RevisionV3) =>
    new Map(r.geometry.floors.flatMap((f) => f.spaces.map((s) => [s.id, s] as const)));
  const ma = areas(a);
  const mb = areas(b);
  const ids = Array.from(new Set([...ma.keys(), ...mb.keys()]));
  const rows = ids.map((id) => ({
    name: mb.get(id)?.name ?? ma.get(id)?.name ?? id,
    a: ma.get(id)?.polygonAreaM2 ?? null,
    b: mb.get(id)?.polygonAreaM2 ?? null,
  }));
  rows.push({
    name: 'Gross floor area',
    a: a.geometry.areas.grossFloorAreaM2,
    b: b.geometry.areas.grossFloorAreaM2,
  });
  return rows;
}
