import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AppError } from '../../../core/api/app-error';
import { RequirementsSave, V3Api } from '../plans/v3/v3-api';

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
  imports: [FormsModule],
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

  protected set<K extends keyof AdvancedForm>(key: K, value: AdvancedForm[K]): void {
    this.form.update((f) => ({ ...f, [key]: value }));
  }

  protected async save(): Promise<void> {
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
