import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { CustomerApi, ProjectPlan } from '../customer-api';
import { floorSvg, levelName, plansDxf } from '../../../shared/plan/drawing-export';
import { parcelOf, planSheetsPdf, siteDxfOf } from './saved-drawings';
import { V3Api } from './v3/v3-api';
import { currentPlanRefusal } from './plan-currency';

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
  private readonly v3 = inject(V3Api, { optional: true });
  protected readonly busy = signal(false);
  protected readonly message = signal('');

  /** Outdated plans are not exported; the server is asked at the moment of the click. */
  private async allowed(): Promise<boolean> {
    const p = this.plan();
    const refusal = await currentPlanRefusal(this.api, p.projectId, p.planId);
    this.message.set(refusal ?? '');
    return !refusal;
  }

  private baseName(): string {
    const p = this.plan();
    return `buildmind-${p.projectId.slice(0, 8)}-v${p.versionNumber}`;
  }

  protected async pdf(): Promise<void> {
    const p = this.plan();
    this.busy.set(true);
    try {
      if (!(await this.allowed())) return;
      const bytes = planSheetsPdf(p, this.projectName(), await parcelOf(this.api, p, this.v3));
      downloadFile(`${this.baseName()}-drawings.pdf`, 'application/pdf', bytes as BlobPart);
      this.message.set('Drawing sheets downloaded.');
    } finally {
      this.busy.set(false);
    }
  }

  protected async dxf(): Promise<void> {
    if (!(await this.allowed())) return;
    downloadFile(
      `${this.baseName()}.dxf`,
      'application/dxf',
      plansDxf(
        this.plan().geometry.floors,
        siteDxfOf(this.plan().geometry.floors, await parcelOf(this.api, this.plan(), this.v3)),
      ),
    );
    this.message.set('DXF downloaded (metres, layered).');
  }

  protected async svg(): Promise<void> {
    if (!(await this.allowed())) return;
    for (const floor of this.plan().geometry.floors)
      downloadFile(
        `${this.baseName()}-level-${floor.level}.svg`,
        'image/svg+xml',
        floorSvg(floor, `${levelName(floor.level)} plan`),
      );
    this.message.set('SVG downloaded.');
  }
}
