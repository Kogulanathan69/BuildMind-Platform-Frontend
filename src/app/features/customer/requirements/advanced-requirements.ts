import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AppError } from '../../../core/api/app-error';
import { Button } from '../../../shared/ui/button/button';
import { RequirementsRevision, RequirementsSave, V3Api } from '../plans/v3/v3-api';

export type Priority = 'MANDATORY' | 'PREFERRED';
export interface AdvancedForm {
  style: 'ANY' | 'COMPACT_MODERN' | 'LINEAR' | 'L_SHAPED' | 'COURTYARD' | 'U_SHAPED';
  stylePriority: Priority;
  privacy: 'STANDARD' | 'HIGH';
  naturalLight: 'STANDARD' | 'HIGH';
  budget: 'ECONOMY' | 'STANDARD' | 'PREMIUM';
  targetBuildingAreaM2: number | null;
  targetAreaPriority: Priority;
  ensuiteBedrooms: number;
  ensuitePriority: Priority;
  groundFloorBedroom: boolean;
  stepFreeEntrance: boolean;
  minDoorWidthM: number | null;
  accessibilityPriority: Priority;
  parkingSpaces: number | null;
  parkingPriority: Priority;
}

export const DEFAULT_FORM: AdvancedForm = {
  style: 'ANY',
  stylePriority: 'PREFERRED',
  privacy: 'STANDARD',
  naturalLight: 'STANDARD',
  budget: 'STANDARD',
  targetBuildingAreaM2: null,
  targetAreaPriority: 'PREFERRED',
  ensuiteBedrooms: 0,
  ensuitePriority: 'PREFERRED',
  groundFloorBedroom: false,
  stepFreeEntrance: false,
  minDoorWidthM: null,
  accessibilityPriority: 'PREFERRED',
  parkingSpaces: null,
  parkingPriority: 'PREFERRED',
};

/** The bm-requirements/3.0 document for a form (slot-independent: en-suites are a count resolved by the engine). */
export function toRequirementsV3(form: AdvancedForm, storeys: number): Record<string, unknown> {
  const doc: Record<string, unknown> = {
    schemaVersion: 'bm-requirements/3.0',
    storeys,
    style: form.style,
    stylePriority: form.stylePriority,
    privacy: form.privacy,
    naturalLight: form.naturalLight,
    budget: form.budget,
    ensuiteBedrooms: Math.max(0, Math.min(10, Math.trunc(form.ensuiteBedrooms))),
    ensuitePriority: form.ensuitePriority,
    targetAreaPriority: form.targetAreaPriority,
    parkingPriority: form.parkingPriority,
    accessibility: {
      groundFloorBedroom: form.groundFloorBedroom,
      stepFreeEntrance: form.stepFreeEntrance,
      priority: form.accessibilityPriority,
      ...(form.minDoorWidthM ? { minDoorWidthM: form.minDoorWidthM } : {}),
    },
  };
  if (form.targetBuildingAreaM2) doc['targetBuildingAreaM2'] = form.targetBuildingAreaM2;
  if (form.parkingSpaces !== null) doc['parkingSpaces'] = form.parkingSpaces;
  return doc;
}

/**
 * Advanced customer requirements (WP01): architectural style, privacy, daylight, accessibility, budget, target area,
 * parking and en-suites, each MANDATORY or PREFERRED. Saving runs the backend conflict check and stores an immutable
 * revision; conflicts are listed exactly as the backend reports them, and V3 generation uses the latest revision.
 */
@Component({
  selector: 'bm-advanced-requirements',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Button],
  templateUrl: './advanced-requirements.html',
})
export class AdvancedRequirements {
  readonly projectId = input.required<string>();
  readonly floorCount = input(1);
  readonly rooms = input<{ roomType: string; count: number }[]>([]);
  private readonly api = inject(V3Api);
  protected readonly form = signal<AdvancedForm>({ ...DEFAULT_FORM });
  protected readonly revision = signal(0);
  protected readonly result = signal<RequirementsSave | null>(null);
  protected readonly error = signal('');
  protected readonly saving = signal(false);
  protected readonly loading = signal(true);
  private loadSequence = 0;
  private readonly loaded = signal(false);

  constructor() {
    effect(() => {
      this.projectId();
      untracked(() => void this.load());
    });
  }

  private async load(): Promise<void> {
    const sequence = ++this.loadSequence;
    const projectId = this.projectId();
    this.loaded.set(false);
    this.form.set({ ...DEFAULT_FORM });
    this.revision.set(0);
    this.result.set(null);
    this.loading.set(true);
    this.error.set('');
    try {
      const revisions = await firstValueFrom(this.api.listRequirements(projectId));
      if (sequence !== this.loadSequence) return;
      const latest = revisions.reduce<RequirementsRevision | undefined>(
        (current, item) => (!current || item.revision > current.revision ? item : current),
        undefined,
      );
      if (latest) this.hydrate(latest);
      this.loaded.set(true);
    } catch (e) {
      if (sequence !== this.loadSequence) return;
      this.error.set(
        e instanceof AppError ? e.message : 'Saved advanced preferences could not be loaded.',
      );
    } finally {
      if (sequence === this.loadSequence) this.loading.set(false);
    }
  }

  private hydrate(latest: RequirementsRevision): void {
    const requirements = latest.requirements as Record<string, unknown>;
    if (requirements['schemaVersion'] !== 'bm-requirements/3.0') return;
    const accessibility = requirements['accessibility'] as Record<string, unknown> | undefined;
    this.form.set({
      ...DEFAULT_FORM,
      style: asChoice(requirements['style'], DEFAULT_FORM.style),
      stylePriority: asPriority(requirements['stylePriority']),
      privacy: asChoice(requirements['privacy'], DEFAULT_FORM.privacy),
      naturalLight: asChoice(requirements['naturalLight'], DEFAULT_FORM.naturalLight),
      budget: asChoice(requirements['budget'], DEFAULT_FORM.budget),
      targetBuildingAreaM2: asNumber(requirements['targetBuildingAreaM2']),
      targetAreaPriority: asPriority(requirements['targetAreaPriority']),
      ensuiteBedrooms: asNumber(requirements['ensuiteBedrooms']) ?? 0,
      ensuitePriority: asPriority(requirements['ensuitePriority']),
      groundFloorBedroom: accessibility?.['groundFloorBedroom'] === true,
      stepFreeEntrance: accessibility?.['stepFreeEntrance'] === true,
      minDoorWidthM: asNumber(accessibility?.['minDoorWidthM']),
      accessibilityPriority: asPriority(accessibility?.['priority']),
      parkingSpaces: asNumber(requirements['parkingSpaces']),
      parkingPriority: asPriority(requirements['parkingPriority']),
    });
    this.revision.set(latest.revision);
    this.result.set({
      revision: latest.revision,
      payloadSha256: latest.payloadSha256,
      valid: latest.valid,
      conflicts: latest.conflicts,
      createdAtUtc: latest.createdAtUtc,
    });
  }

  protected set<K extends keyof AdvancedForm>(key: K, value: AdvancedForm[K]): void {
    this.form.update((f) => ({ ...f, [key]: value }));
  }

  protected async save(): Promise<void> {
    if (!this.loaded() || this.loading() || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    const rooms = this.rooms().flatMap((r) =>
      Array.from({ length: r.count }, (_, i) => ({
        slotId: `00000000-0000-4000-8000-${(this.rooms().indexOf(r) * 100 + i + 1).toString(16).padStart(12, '0')}`,
        roomType: r.roomType,
        dimensions: { minWidthM: 2.4, minDepthM: 2.4 },
        floorLevel: 0,
      })),
    );
    try {
      const saved = await firstValueFrom(
        this.api.saveRequirements(
          this.projectId(),
          this.revision(),
          toRequirementsV3(this.form(), this.floorCount()),
          rooms,
          this.floorCount(),
        ),
      );
      this.result.set(saved);
      this.revision.set(saved.revision);
    } catch (e) {
      this.error.set(e instanceof AppError ? e.message : 'The requirements were not saved.');
    } finally {
      this.saving.set(false);
    }
  }
}

function asChoice<T extends string>(value: unknown, fallback: T): T {
  return typeof value === 'string' ? (value as T) : fallback;
}
function asPriority(value: unknown): Priority {
  return value === 'MANDATORY' ? 'MANDATORY' : 'PREFERRED';
}
function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
