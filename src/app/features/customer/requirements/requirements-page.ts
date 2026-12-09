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
import { Router } from '@angular/router';
import { catchError, forkJoin, of, throwError } from 'rxjs';
import { AppError } from '../../../core/api/app-error';
import { Button } from '../../../shared/ui/button/button';
import { Icon } from '../../../shared/ui/icon/icon';
import { IconName } from '../../../shared/ui/icon/icon-paths';
import { FormAlert } from '../../../shared/ui/form-alert/form-alert';
import { ErrorState } from '../../../shared/ui/states/error-state';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import {
  Capacity,
  CustomerApi,
  RequirementsCatalogue,
  RequirementsSnapshot,
} from '../customer-api';
import { StudioHeroHeader } from '../studio/studio-hero-header';
import { DesignMethodCard } from './design-method-card';
import {
  CapacityAlternative,
  CapacityState,
  RequirementFit,
  capacityReason,
} from './requirement-fit';
import { AdvancedRequirements } from './advanced-requirements';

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

import { LayoutCheck } from '../generation/layout-check';

@Component({
  selector: 'bm-requirements-page',
  imports: [
    LayoutCheck,
    FormsModule,
    Button,
    Icon,
    FormAlert,
    ErrorState,
    Skeleton,
    StudioHeroHeader,
    DesignMethodCard,
    AdvancedRequirements,
    RequirementFit,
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
  protected readonly tabs = [
    { key: 'core', label: '1. Core Spaces' },
    { key: 'spaces', label: '2. Additional Spaces' },
    { key: 'style', label: '3. Style, Access & Parking' },
  ] as const;
  protected readonly tab = signal<'core' | 'spaces' | 'style'>('core');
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
  protected readonly roomCounts = computed(() =>
    this.rooms().map(({ roomType, count }) => ({ roomType, count })),
  );
  protected readonly selectedSpaces = computed(() =>
    this.spaces()
      .filter((s) => s.selected)
      .map((s) => s.option),
  );
  protected readonly roomLabel = roomLabel;
  protected readonly roomIcon = roomIcon;

  /** What may still be added on the confirmed land, evaluated by the server for the unsaved selection. */
  protected readonly capacity = signal<Capacity | null>(null);
  protected readonly capacityState = signal<CapacityState>('idle');
  protected readonly capacityMessage = signal('');
  private capacityTimer: ReturnType<typeof setTimeout> | null = null;
  private capacityRun = 0;
  /** The room the customer just changed: its own limit stays valid while the rest is re-evaluated. */
  private lastRoom: string | null = null;
  private readonly roomCaps = computed(
    () => new Map((this.capacity()?.rooms ?? []).map((r) => [r.roomType, r])),
  );
  private readonly spaceCaps = computed(
    () => new Map((this.capacity()?.spaces ?? []).map((s) => [s.option, s])),
  );
  private readonly floorCaps = computed(
    () => new Map((this.capacity()?.floors ?? []).map((f) => [f.floorCount, f])),
  );
  /** The unsaved selection, offered to the layout dry run once its area is enough. */
  protected readonly layoutSelection = computed(() => {
    const policy = this.catalogue();
    if (!policy || this.capacityState() !== 'ready' || this.capacity()?.status !== 'FEASIBLE')
      return null;
    return {
      floorCount: this.floorCount(),
      catalogueVersion: policy.version,
      rooms: this.rooms().map(({ roomType, count }) => ({ roomType, count })),
      additionalSpaces: this.selectedSpaces(),
    };
  });
  /** Layout generation needs a selection that fits; saving a draft never does. */
  protected readonly generationBlocked = computed(() => {
    const c = this.capacity();
    return !!c && (c.status === 'INFEASIBLE' || c.status === 'UNSUPPORTED');
  });

  constructor() {
    // Load again when the route switches to another project on the same page.
    effect(() => {
      this.id();
      untracked(() => this.load());
    });
    this.destroyRef.onDestroy(() => this.capacityTimer && clearTimeout(this.capacityTimer));
    // Every change to floors, rooms or optional spaces re-evaluates every option, after a short pause.
    effect(() => {
      const policy = this.catalogue();
      this.floorCount();
      this.rooms();
      this.spaces();
      untracked(() => {
        if (policy) this.scheduleCapacity(policy.version);
      });
    });
  }

  private scheduleCapacity(version: string): void {
    if (this.capacityTimer) clearTimeout(this.capacityTimer);
    this.capacityState.set('checking');
    this.capacityTimer = setTimeout(() => this.checkCapacity(version), 250);
  }

  private checkCapacity(version: string): void {
    const run = ++this.capacityRun;
    this.api
      .capacity(this.id(), {
        floorCount: this.floorCount(),
        catalogueVersion: version,
        rooms: this.rooms().map(({ roomType, count }) => ({ roomType, count })),
        additionalSpaces: this.selectedSpaces(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          if (run !== this.capacityRun) return;
          this.capacity.set(value);
          this.capacityState.set('ready');
        },
        error: (e: { code?: string; kind?: string }) => {
          if (run !== this.capacityRun) return;
          // Without an answer nothing is locked here; the server still refuses to generate an infeasible selection.
          this.capacity.set(null);
          this.capacityState.set('unavailable');
          this.capacityMessage.set(
            e.code === 'LAND_REVISION_MISSING' || e.kind === 'not-found'
              ? 'Confirm your land first, then your selection can be checked against it.'
              : 'The fit check is not available right now. You can still save a draft.',
          );
        },
      });
  }

  /** Whether one more of this room may be added without making the whole selection infeasible. */
  protected canAddRoom(room: RoomDraft): boolean {
    if (room.count >= room.maximum) return false;
    const cap = this.roomCaps().get(room.roomType);
    if (!cap) return true;
    if (this.capacityState() === 'checking')
      // Only the room just changed still has a valid limit while the other options are re-evaluated.
      return (
        room.roomType === this.lastRoom &&
        cap.supported &&
        (cap.reasonCode === null || cap.reasonCode === 'NO_SPACE_LEFT') &&
        room.count < cap.maxFeasible
      );
    return cap.canAdd;
  }
  protected roomLockReason(room: RoomDraft): string | null {
    if (room.count >= room.maximum) return capacityReason('AT_MAXIMUM');
    const cap = this.roomCaps().get(room.roomType);
    if (!cap || this.capacityState() !== 'ready' || cap.canAdd) return null;
    return capacityReason(cap.reasonCode);
  }
  protected canAddFloor(): boolean {
    const b = this.catalogue()?.floorCountBounds;
    if (!b || this.floorCount() >= b.maximum) return false;
    if (this.capacityState() !== 'ready') return true;
    const next = this.floorCaps().get(this.floorCount() + 1);
    return !next || next.feasible || next.reasonCode === 'NOT_CHECKABLE';
  }
  protected canRemoveFloor(): boolean {
    const b = this.catalogue()?.floorCountBounds;
    if (!b || this.floorCount() <= b.minimum) return false;
    if (this.capacityState() !== 'ready') return true;
    const previous = this.floorCaps().get(this.floorCount() - 1);
    return !previous || previous.feasible || previous.reasonCode === 'NOT_CHECKABLE';
  }
  protected floorLockReason(): string | null {
    if (this.capacityState() !== 'ready') return null;
    const b = this.catalogue()?.floorCountBounds;
    if (b && this.floorCount() < b.maximum && !this.canAddFloor())
      return capacityReason(this.floorCaps().get(this.floorCount() + 1)?.reasonCode);
    if (b && this.floorCount() > b.minimum && !this.canRemoveFloor())
      return capacityReason(this.floorCaps().get(this.floorCount() - 1)?.reasonCode);
    return null;
  }
  protected canSelectSpace(space: SpaceDraft): boolean {
    if (space.selected) return true;
    const cap = this.spaceCaps().get(space.option);
    return !cap || this.capacityState() !== 'ready' || cap.canAdd;
  }
  protected spaceLockReason(space: SpaceDraft): string | null {
    if (space.selected || this.capacityState() !== 'ready') return null;
    const cap = this.spaceCaps().get(space.option);
    return cap && !cap.canAdd ? capacityReason(cap.reasonCode) : null;
  }
  /** A space with no verified area rule is not part of the area check. */
  protected spaceUnchecked(space: SpaceDraft): boolean {
    const cap = this.spaceCaps().get(space.option);
    return !!cap && !cap.areaEstimated && this.capacityState() === 'ready';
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
    // A catalogue that offers a single method leaves nothing to choose: pre-select it, so a required
    // method never blocks saving. Saved choices, and catalogues with several methods, are untouched.
    const only =
      policy.designMethodPolicyAvailable && policy.designMethods.length === 1
        ? (policy.designMethods[0] ?? null)
        : null;
    this.designMethod.set(data?.designMethod ?? only);
  }
  /** The customer chose a complete selection the server found to fit; it only edits the form, nothing is saved. */
  protected applyAlternative(alt: CapacityAlternative): void {
    this.lastRoom = null;
    this.floorCount.set(alt.floorCount);
    this.rooms.update((items) =>
      items.map((room) => ({
        ...room,
        count: Math.max(
          room.minimum,
          Math.min(room.maximum, alt.rooms.find((r) => r.roomType === room.roomType)?.count ?? 0),
        ),
      })),
    );
    this.spaces.update((items) =>
      items.map((space) => {
        const selected = alt.additionalSpaces.includes(space.option);
        return { ...space, selected, otherText: selected ? space.otherText : '' };
      }),
    );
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
    if (!b) return;
    let next = Math.max(b.minimum, Math.min(b.maximum, Number(value) || b.minimum));
    // A locked step cannot be taken by typing either: only the neighbouring floor count is ever offered.
    if (next > this.floorCount() && !this.canAddFloor()) next = this.floorCount();
    if (next < this.floorCount() && !this.canRemoveFloor()) next = this.floorCount();
    this.lastRoom = null;
    this.floorCount.set(next);
  }
  protected setCount(index: number, value: number): void {
    const current = this.rooms()[index];
    if (!current) return;
    let next = Math.max(current.minimum, Math.min(current.maximum, Number(value) || 0));
    if (next > current.count) {
      // Never above what still fits (typing a larger number is held to the same limit as the "+" button).
      const cap = this.roomCaps().get(current.roomType);
      next = this.canAddRoom(current) ? Math.min(next, cap?.maxFeasible ?? next) : current.count;
    }
    this.lastRoom = current.roomType;
    this.rooms.update((items) =>
      items.map((room, i) => (i === index ? { ...room, count: next } : room)),
    );
  }
  protected toggleSpace(index: number, selected: boolean): void {
    const space = this.spaces()[index];
    if (!space || (selected && !this.canSelectSpace(space))) return;
    this.lastRoom = null;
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
    // A draft is always savable; only moving on to layout generation needs a selection that fits.
    if (continueToGeneration && this.generationBlocked()) return;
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
