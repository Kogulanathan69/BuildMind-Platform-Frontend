import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, firstValueFrom, of } from 'rxjs';
import { AppError } from '../../../core/api/app-error';
import { plansDxf } from '../../../shared/plan/drawing-export';
import { buildZipBlob } from '../../../shared/plan/zip-builder';
import {
  Parcel,
  parcelOf,
  planSheetsPdf,
  siteDxfOf,
  savedDrawingSheets,
  savedPlanOf,
  sheetFileName,
} from '../plans/saved-drawings';
import { Button } from '../../../shared/ui/button/button';
import { FormAlert } from '../../../shared/ui/form-alert/form-alert';
import { Icon } from '../../../shared/ui/icon/icon';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { ErrorState } from '../../../shared/ui/states/error-state';
import {
  CustomerApi,
  ProjectPlan,
  ProjectReport,
  ProjectSummary,
  RequirementsSnapshot,
} from '../customer-api';
import { StudioHeroHeader } from '../studio/studio-hero-header';

import { ARTIFACT_KINDS, ArtifactFile, ArtifactKind, V3Api } from '../plans/v3/v3-api';
import { revisionSheets, sanitizedDrawing } from '../plans/v3/drawing-preview';

/** A report download the plan does not cover answers 402 (`ENTITLEMENT_REQUIRED` on develop). */
export const isEntitlementRequired = (error: AppError): boolean =>
  error.status === 402 || error.code === 'ENTITLEMENT_REQUIRED';

const FORMAT_LABELS: Record<ArtifactKind, string> = {
  PDF_A3: 'PDF (A3)',
  PDF_A1: 'PDF (A1)',
  DXF: 'CAD (DXF)',
  SVG: 'Vector (SVG)',
};

type ReportsTab = 'drawings' | 'report' | 'files' | 'history';

import { currentPlanRefusal } from '../plans/plan-currency';

@Component({
  selector: 'bm-reports-page',
  imports: [DatePipe, RouterLink, Button, Icon, FormAlert, ErrorState, Skeleton, StudioHeroHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './reports-page.html',
  styleUrl: './reports-page.css',
})
export class ReportsPage {
  readonly id = input.required<string>();
  private readonly api = inject(CustomerApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly v3 = inject(V3Api);
  protected readonly previews = signal<readonly { id: string; name: string; url: string }[]>([]);
  protected readonly previewPlanId = signal<string | null>(null);
  protected readonly previewRevision = signal<number | null>(null);
  protected readonly previewState = signal<'loading' | 'ready' | 'unavailable'>('loading');
  /** Unexpired files of the drawing package that was verified against its saved revision. */
  private readonly packageFiles = signal<readonly ArtifactFile[]>([]);
  protected readonly exporting = signal<ArtifactKind | null>(null);
  /** The saved revision drawn here, when no server package matches it. */
  protected readonly saved = signal<{ plan: ProjectPlan; parcel: Parcel | null } | null>(null);
  protected readonly formats = computed(() =>
    ARTIFACT_KINDS.map((kind) => {
      const packaged = this.packageFiles().filter((f) => f.kind === kind).length;
      // A1 sheets only come from a server package; the others can be drawn from the saved plan.
      const drawn = this.saved() && kind !== 'PDF_A1' ? 1 : 0;
      return { kind, label: FORMAT_LABELS[kind], count: packaged || drawn };
    }),
  );

  protected readonly activeTab = signal<ReportsTab>('drawings');
  protected readonly project = signal<ProjectSummary | null>(null);
  protected readonly requirements = signal<RequirementsSnapshot | null>(null);
  protected readonly reports = signal<readonly ProjectReport[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<AppError | null>(null);
  protected readonly downloading = signal<string | null>(null);
  protected readonly packagingZip = signal(false);
  protected readonly needsPlan = signal(false);
  protected readonly downloadError = signal<string | null>(null);

  protected readonly readyReports = computed(() =>
    this.reports().filter((r) => r.status === 'Ready'),
  );
  protected readonly studioLink = computed(() => {
    const planId = this.previewPlanId() ?? this.readyReports()[0]?.planId;
    return planId
      ? ['/app/projects', this.id(), 'plans', planId]
      : ['/app/projects', this.id(), 'generation'];
  });
  protected readonly roomTotal = computed(() =>
    (this.requirements()?.groundFloorRooms ?? []).reduce((s, r) => s + r.count, 0),
  );
  protected readonly tabs: readonly {
    id: ReportsTab;
    label: string;
    icon: 'layers' | 'file-text' | 'download' | 'clock';
  }[] = [
    { id: 'drawings', label: 'Drawings', icon: 'layers' },
    { id: 'report', label: 'Planning Report', icon: 'file-text' },
    { id: 'files', label: 'Files & Exports', icon: 'download' },
    { id: 'history', label: 'Revision History', icon: 'clock' },
  ];

  constructor() {
    effect((onCleanup) => {
      const projectId = this.id();
      let cancelled = false;
      untracked(() => {
        this.load();
        void this.loadPreviews(projectId, () => cancelled || this.id() !== projectId);
      });
      onCleanup(() => {
        cancelled = true;
        for (const preview of this.previews()) URL.revokeObjectURL(preview.url);
        this.previews.set([]);
        this.previewRevision.set(null);
        this.previewPlanId.set(null);
        this.packageFiles.set([]);
        this.saved.set(null);
      });
    });
  }

  /** The server package of the saved revision if there is one, otherwise that revision drawn here. */
  private async loadPreviews(projectId: string, cancelled: () => boolean): Promise<void> {
    this.previewState.set('loading');
    try {
      const plan = await savedPlanOf(this.api, projectId).catch(() => null);
      const packages = await firstValueFrom(this.v3.drawingPackages(projectId)).catch((e) => {
        if (plan) return [];
        throw e;
      });
      const job = plan
        ? packages.find(
            (j) =>
              j.planId === plan.planId &&
              j.revision === plan.versionNumber &&
              j.state === 'SUCCEEDED',
          )
        : packages[0];
      if (cancelled()) return;
      if (job) {
        const files = await revisionSheets(this.v3, projectId, job);
        if (cancelled()) return;
        const sheets = await Promise.all(
          files.slice(0, 4).map(async (file) => ({
            file,
            drawing: await sanitizedDrawing(this.v3, file).catch(() => null),
          })),
        );
        if (cancelled()) return;
        this.packageFiles.set(
          job.artifacts.filter(
            (f) =>
              f.revision === job.revision &&
              f.geometryHash === job.geometryHash &&
              Date.parse(f.expiresAtUtc) > Date.now(),
          ),
        );
        this.previewRevision.set(job.revision);
        this.previewPlanId.set(job.planId ?? null);
        this.previews.set(
          sheets.flatMap(({ file, drawing }) =>
            drawing
              ? [{ id: file.id, name: drawing.title, url: URL.createObjectURL(drawing.blob) }]
              : [],
          ),
        );
      } else if (plan) {
        const parcel = await parcelOf(this.api, plan, this.v3);
        if (cancelled()) return;
        const all = savedDrawingSheets(plan.geometry.floors, parcel);
        // One of each kind first: a floor plan, an elevation, a section, then the site or roof.
        const picked = [
          all[0],
          all.find((s) => /elevation/i.test(s.title)),
          all.find((s) => s.title.startsWith('Section')),
          all.at(-1),
        ];
        this.saved.set({ plan, parcel });
        this.previewRevision.set(plan.versionNumber);
        this.previewPlanId.set(plan.planId);
        this.previews.set(
          picked.flatMap((sheet, i) =>
            sheet
              ? [
                  {
                    id: `saved-${i}`,
                    name: sheet.title,
                    url: URL.createObjectURL(new Blob([sheet.svg], { type: 'image/svg+xml' })),
                  },
                ]
              : [],
          ),
        );
      }
      this.previewState.set('ready');
    } catch {
      if (!cancelled()) this.previewState.set('unavailable');
    }
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    const projectId = this.id();
    this.api
      .listReports(projectId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.reports.set(r);
          this.loading.set(false);
        },
        error: (e: AppError) => {
          this.error.set(e);
          this.loading.set(false);
        },
      });
    // Optional metadata for the studio header pill (never blocks report loading or tests).
    this.api
      .getProject?.(projectId)
      ?.pipe(
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((p) => this.project.set(p));
    this.api
      .getRequirements?.(projectId)
      ?.pipe(
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((req) => this.requirements.set(req));
  }

  protected download(report: ProjectReport): void {
    this.downloading.set(report.reportId);
    this.needsPlan.set(false);
    this.downloadError.set(null);
    this.api
      .downloadReport(this.id(), report.reportId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => {
          this.saveBlob(blob, `buildmind-report-${report.reportId}.pdf`);
          this.downloading.set(null);
        },
        error: (e: AppError) => {
          this.downloading.set(null);
          if (isEntitlementRequired(e)) this.needsPlan.set(true);
          else this.downloadError.set(e.message);
        },
      });
  }

  /**
   * Bundles every authorized, ready server report into a standards-compliant ZIP archive.
   * Never fabricates missing artifacts; only includes files returned by the authenticated backend.
   */
  protected async downloadCompletePackage(): Promise<void> {
    const projectId = this.id();
    const ready = this.readyReports();
    if (!ready.length || this.packagingZip()) return;
    this.packagingZip.set(true);
    this.needsPlan.set(false);
    this.downloadError.set(null);
    try {
      const entries = [];
      for (const report of ready) {
        const blob = await firstValueFrom(this.api.downloadReport(projectId, report.reportId));
        if (this.id() !== projectId) return;
        const buf = new Uint8Array(await blob.arrayBuffer());
        entries.push({ name: `buildmind-report-${report.reportId}.pdf`, data: buf });
      }
      if (this.id() !== projectId) return;
      const zip = buildZipBlob(entries);
      const safeName = (this.project()?.name ?? 'project').replace(/[^a-zA-Z0-9_-]+/g, '-');
      this.saveBlob(zip, `buildmind-${safeName}-package.zip`);
    } catch (e) {
      const err = e as AppError;
      if (err && isEntitlementRequired(err)) this.needsPlan.set(true);
      else this.downloadError.set(err?.message ?? 'The package could not be downloaded.');
    } finally {
      this.packagingZip.set(false);
    }
  }

  /** Downloads one format of the verified package: a single file as it is, several as one ZIP. */
  protected async exportFormat(kind: ArtifactKind): Promise<void> {
    const projectId = this.id();
    const files = this.packageFiles().filter((f) => f.kind === kind);
    if (this.exporting()) return;
    const planId = this.saved()?.plan.planId;
    if (planId) {
      const refusal = await currentPlanRefusal(this.api, projectId, planId);
      if (refusal || this.id() !== projectId) {
        this.downloadError.set(refusal);
        return;
      }
    }
    if (!files.length) return this.exportSaved(kind);
    this.exporting.set(kind);
    this.downloadError.set(null);
    try {
      const entries = [];
      for (const file of files) {
        const blob = await firstValueFrom(this.v3.download(file.id));
        if (this.id() !== projectId) return;
        if (files.length === 1) {
          this.saveBlob(blob, file.fileName);
          return;
        }
        entries.push({ name: file.fileName, data: new Uint8Array(await blob.arrayBuffer()) });
      }
      if (this.id() !== projectId) return;
      this.saveBlob(buildZipBlob(entries), `buildmind-${kind.toLowerCase()}.zip`);
    } catch (e) {
      this.downloadError.set((e as AppError)?.message ?? 'The export could not be downloaded.');
    } finally {
      this.exporting.set(null);
    }
  }

  /** The same files the Design Studio exports, made from the saved revision in this browser. */
  private exportSaved(kind: ArtifactKind): void {
    const saved = this.saved();
    if (!saved || kind === 'PDF_A1') return;
    const { plan, parcel } = saved;
    const revision = plan.versionNumber;
    this.downloadError.set(null);
    if (kind === 'PDF_A3') {
      const bytes = planSheetsPdf(plan, this.project()?.name ?? 'Project', parcel);
      this.saveBlob(
        new Blob([bytes as BlobPart], { type: 'application/pdf' }),
        `plan-rev${revision}-drawings.pdf`,
      );
    } else if (kind === 'DXF') {
      this.saveBlob(
        new Blob([plansDxf(plan.geometry.floors, siteDxfOf(plan.geometry.floors, parcel))], {
          type: 'application/dxf',
        }),
        `plan-rev${revision}.dxf`,
      );
    } else {
      const encoder = new TextEncoder();
      this.saveBlob(
        buildZipBlob(
          savedDrawingSheets(plan.geometry.floors, parcel).map((sheet) => ({
            name: sheetFileName(revision, sheet.title),
            data: encoder.encode(sheet.svg),
          })),
        ),
        `plan-rev${revision}-svg.zip`,
      );
    }
  }

  private saveBlob(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }
}
