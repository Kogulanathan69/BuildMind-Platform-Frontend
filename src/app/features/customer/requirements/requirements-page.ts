import { AdvancedRequirements } from './advanced-requirements';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  signal,
  effect,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { catchError, forkJoin, of, throwError } from 'rxjs';
import { AppError } from '../../../core/api/app-error';
import { Button } from '../../../shared/ui/button/button';
import { Icon } from '../../../shared/ui/icon/icon';
import { IconName } from '../../../shared/ui/icon/icon-paths';
import { FormAlert } from '../../../shared/ui/form-alert/form-alert';
import { ErrorState } from '../../../shared/ui/states/error-state';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { CustomerApi, RequirementsCatalogue, RequirementsSnapshot } from '../customer-api';
import { DesignMethodCard } from './design-method-card';

/** Catalogue code ("BEDROOM", "Living room") → "Bedroom". Codes are sent unchanged. */
export function roomLabel(code: string): string {
  const words = code.replace(/[_-]+/g, ' ').trim().toLocaleLowerCase();
  return words ? words[0]!.toLocaleUpperCase() + words.slice(1) : code;
}

function pluralLabel(code: string, count: number): string {
  const label = roomLabel(code).toLocaleLowerCase();
  return count === 1 || label.endsWith('s') ? label : `${label}s`;
}

export function roomIcon(code: string): IconName {
  const c = code.toLocaleLowerCase();
  if (c.includes('bed')) return 'bed';
  if (c.includes('bath') || c.includes('toilet') || c.includes('wash')) return 'bath';
  if (c.includes('kitchen') || c.includes('dining') || c.includes('pantry')) return 'grid';
  if (c.includes('living') || c.includes('lounge') || c.includes('family')) return 'home';
  if (c.includes('garage') || c.includes('parking') || c.includes('car')) return 'compass';
  if (c.includes('store') || c.includes('utility') || c.includes('laundry')) return 'folder';
  return 'bookmark';
}

interface RoomDraft {
  count: number;
  roomType: string;
  minimum: number;
  maximum: number;
  required: boolean;
}
interface SpaceDraft {
  option: string;
  selected: boolean;
  otherText: string;
  allowsOtherText: boolean;
  maximumLength: number | null;
}

@Component({
  selector: 'bm-requirements-page',
  imports: [
    AdvancedRequirements,
    FormsModule,
    RouterLink,
    Button,
    Icon,
    FormAlert,
    ErrorState,
    Skeleton,
    DesignMethodCard,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './requirements-page.html',
  styleUrl: './requirements-page.css',
})
export class RequirementsPage {
  readonly id = input.required<string>();
  private readonly api = inject(CustomerApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  protected readonly snapshot = signal<RequirementsSnapshot | null>(null);
  protected readonly catalogue = signal<RequirementsCatalogue | null>(null);
  protected readonly rooms = signal<RoomDraft[]>([]);
  protected readonly spaces = signal<SpaceDraft[]>([]);
  protected readonly floorCount = signal(1);
  protected readonly designMethod = signal<string | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<AppError | null>(null);
  protected readonly saving = signal(false);
  protected readonly saveError = signal<string | null>(null);
  protected readonly validationError = signal<string | null>(null);
  protected readonly saved = signal(false);
  protected readonly catalogueChanged = signal(false);
  /** One line of what is chosen so far, e.g. "1 floor · 3 bedrooms · 2 bathrooms". */
  protected readonly summary = computed(() => {
    const floors = this.floorCount();
    const parts = [`${floors} ${floors === 1 ? 'floor' : 'floors'}`];
    for (const room of this.rooms()) {
      if (room.count > 0) parts.push(`${room.count} ${pluralLabel(room.roomType, room.count)}`);
    }
    const extras = this.spaces().filter((s) => s.selected).length;
    if (extras) parts.push(`${extras} extra ${extras === 1 ? 'space' : 'spaces'}`);
    return parts.join(' · ');
  });
  protected readonly roomLabel = roomLabel;
  protected readonly roomIcon = roomIcon;
  constructor() {
    // Load again when the route switches to another project on the same page.
    effect(() => {
      this.id();
      untracked(() => this.load());
    });
  }
  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({
      catalogue: this.api.getRequirementsCatalogue(this.id()),
      snapshot: this.api
        .getRequirements(this.id())
        .pipe(
          catchError((error: AppError) =>
            error.kind === 'not-found' ? of(null) : throwError(() => error),
          ),
        ),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ catalogue, snapshot }) => {
          this.catalogue.set(catalogue);
          this.snapshot.set(snapshot);
          this.catalogueChanged.set(!!snapshot && snapshot.catalogueVersion !== catalogue.version);
          this.populate(catalogue, snapshot);
          this.loading.set(false);
        },
        error: (error: AppError) => {
          this.error.set(error);
          this.loading.set(false);
        },
      });
  }
  private populate(policy: RequirementsCatalogue, data: RequirementsSnapshot | null): void {
    this.floorCount.set(data?.floorCount ?? policy.floorCountBounds.minimum);
    this.rooms.set(
      policy.rooms.map((rule) => ({
        roomType: rule.roomType,
        minimum: rule.bounds.minimum,
        maximum: rule.bounds.maximum,
        required: rule.required,
        count:
          data?.groundFloorRooms.find((room) => room.roomType === rule.roomType)?.count ??
          rule.bounds.minimum,
      })),
    );
    this.spaces.set(
      policy.additionalSpaces.map((rule) => {
        const saved = data?.additionalSpaces.find((space) => space.option === rule.option);
        return {
          option: rule.option,
          selected: !!saved,
          otherText: saved?.otherText ?? '',
          allowsOtherText: rule.allowsOtherText,
          maximumLength: rule.otherTextMaximumLength,
        };
      }),
    );
    this.designMethod.set(data?.designMethod ?? null);
  }
  protected adoptCatalogue(): void {
    const policy = this.catalogue();
    if (policy) {
      this.populate(policy, this.snapshot());
      this.catalogueChanged.set(false);
    }
  }
  protected setFloors(value: number): void {
    const b = this.catalogue()?.floorCountBounds;
    if (b)
      this.floorCount.set(Math.max(b.minimum, Math.min(b.maximum, Number(value) || b.minimum)));
  }
  protected setCount(index: number, value: number): void {
    this.rooms.update((items) =>
      items.map((room, i) =>
        i === index
          ? { ...room, count: Math.max(room.minimum, Math.min(room.maximum, Number(value) || 0)) }
          : room,
      ),
    );
  }
  protected toggleSpace(index: number, selected: boolean): void {
    this.spaces.update((items) =>
      items.map((space, i) =>
        i === index ? { ...space, selected, otherText: selected ? space.otherText : '' } : space,
      ),
    );
  }
  protected setSpaceText(index: number, value: string): void {
    this.spaces.update((items) =>
      items.map((space, i) =>
        i === index
          ? { ...space, otherText: String(value).slice(0, space.maximumLength ?? 256) }
          : space,
      ),
    );
  }
  protected save(continueToGeneration: boolean): void {
    const policy = this.catalogue();
    if (!policy || this.catalogueChanged()) return;
    const missing = this.rooms().find((room) => room.required && room.count < room.minimum);
    if (missing) {
      this.validationError.set(`${missing.roomType} must meet the catalogue minimum.`);
      return;
    }
    if (policy.designMethodRequired && !this.designMethod()) {
      this.validationError.set('Select a design method.');
      return;
    }
    this.validationError.set(null);
    this.saving.set(true);
    this.saved.set(false);
    this.saveError.set(null);
    this.api
      .saveRequirements(this.id(), {
        expectedRevisionId: this.snapshot()?.revisionId ?? null,
        catalogueVersion: policy.version,
        floorCount: this.floorCount(),
        groundFloorRooms: this.rooms().map(({ roomType, count }) => ({ roomType, count })),
        additionalSpaces: this.spaces()
          .filter((space) => space.selected)
          .map((space) => ({
            option: space.option,
            otherText:
              space.allowsOtherText && space.otherText.trim() ? space.otherText.trim() : null,
          })),
        relationships: this.snapshot()?.relationships ?? [],
        designMethod: this.designMethod(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          this.snapshot.set(value);
          this.saving.set(false);
          this.saved.set(true);
          if (continueToGeneration)
            void this.router.navigate(['/app/projects', this.id(), 'generation']);
        },
        error: (error: AppError) => {
          this.saving.set(false);
          this.saveError.set(
            error.kind === 'conflict'
              ? 'Requirements changed in another session. Reload the latest revision before trying again.'
              : error.message,
          );
        },
      });
  }
}
