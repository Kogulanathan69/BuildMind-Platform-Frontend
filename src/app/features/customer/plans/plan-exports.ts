import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { catchError, firstValueFrom, of } from 'rxjs';
import { CustomerApi, ProjectPlan } from '../customer-api';
import { edgeRolesForRing } from './export-edge-roles';
import { drawingSheets, floorSvg, levelName, plansDxf } from '../../../shared/plan/drawing-export';

/** Hands a generated file to the browser as a download (no server round trip, no storage). */
export function downloadFile(name: string, type: string, data: BlobPart): void {
  if (typeof URL.createObjectURL !== 'function') return;
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * Concept drawing exports of the saved plan: A3 PDF sheets, DXF for CAD and SVG per floor.
 * Built in the browser from the plan geometry the server returned for this revision, so they always show
 * the same walls, openings and rooms as the on-screen drawing.
 */
@Component({
  selector: 'bm-plan-exports',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './plan-exports.html',
  styleUrl: './plan-exports.css',
})
export class PlanExports {
  readonly plan = input.required<ProjectPlan>();
  readonly projectName = input('BuildMind project');
  private readonly api = inject(CustomerApi);
  protected readonly busy = signal(false);
  protected readonly message = signal('');

  private baseName(): string {
    const p = this.plan();
    return `buildmind-${p.projectId.slice(0, 8)}-v${p.versionNumber}`;
  }

  protected async pdf(): Promise<void> {
    const p = this.plan();
    this.busy.set(true);
    this.message.set('');
    try {
      // The parcel is drawn only when it is the land revision this plan was generated for.
      const land = await firstValueFrom(this.api.getLand(p.projectId)).catch(() => null);
      const parcel = land && land.landRevisionId === p.landRevisionId ? land.exterior : null;
      const edges =
        parcel && typeof this.api.getLandEdges === 'function'
          ? await firstValueFrom(
              this.api.getLandEdges(p.projectId).pipe(catchError(() => of(null))),
            )
          : null;
      const bytes = drawingSheets({
        projectName: this.projectName(),
        projectRef: `${p.projectId.slice(0, 8).toUpperCase()} / plan v${p.versionNumber}`,
        revision: `P${p.versionNumber}`,
        date: new Date().toISOString().slice(0, 10),
        floors: p.geometry.floors,
        land: parcel,
        edgeRoles: parcel ? edgeRolesForRing(parcel, edges) : null,
        regulatoryStatus: `NOT ESTABLISHED (evidence status ${p.validation.regulatoryEvidenceStatus}; no reviewed jurisdiction rules)`,
      });
      downloadFile(`${this.baseName()}-drawings.pdf`, 'application/pdf', bytes as BlobPart);
      this.message.set('Drawing sheets downloaded.');
    } finally {
      this.busy.set(false);
    }
  }

  protected dxf(): void {
    downloadFile(
      `${this.baseName()}.dxf`,
      'application/dxf',
      plansDxf(this.plan().geometry.floors),
    );
    this.message.set('DXF downloaded (metres, layered).');
  }

  protected svg(): void {
    for (const floor of this.plan().geometry.floors)
      downloadFile(
        `${this.baseName()}-level-${floor.level}.svg`,
        'image/svg+xml',
        floorSvg(floor, `${levelName(floor.level)} plan`),
      );
    this.message.set('SVG downloaded.');
  }
}
