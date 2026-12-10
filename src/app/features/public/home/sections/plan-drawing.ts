import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { ROOMS, Room } from '../cinematic/house-model-data';

export type PlanVariant = 'a' | 'b' | 'c';

export function variantRooms(variant: PlanVariant): Room[] {
  if (variant === 'a') return [...ROOMS];
  if (variant === 'b') return ROOMS.map((room) => ({ ...room, x0: -room.x1, x1: -room.x0 }));
  return ROOMS.map((room) => ({ ...room, z0: -room.z1, z1: -room.z0 }));
}

/** Original, illustrative architectural plan used only in public marketing demonstrations. */
@Component({
  selector: 'bm-plan-drawing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  templateUrl: './plan-drawing.html',
  styleUrl: './plan-drawing.css',
})
export class PlanDrawing {
  readonly variant = input<PlanVariant>('a');
  readonly selectable = input(false);
  readonly showLabels = input(true);
  readonly showDimensions = input(false);
  readonly selected = input<number | null>(null);
  readonly zoom = input(1);
  readonly label = input('Illustrative furnished 2D floor plan');
  readonly selectedChange = output<number>();

  protected readonly rooms = computed(() => variantRooms(this.variant()));
  protected readonly roomHit = (index: number) => {
    const hits = [
      { x: 92, y: 87, w: 223, h: 158 },
      { x: 315, y: 87, w: 130, h: 158 },
      { x: 445, y: 87, w: 143, h: 158 },
      { x: 315, y: 245, w: 130, h: 74 },
      { x: 445, y: 245, w: 143, h: 148 },
      { x: 315, y: 319, w: 130, h: 74 },
      { x: 92, y: 245, w: 223, h: 148 },
    ];
    return hits[index % hits.length]!;
  };

  protected pick(index: number): void {
    if (this.selectable()) this.selectedChange.emit(index);
  }
}
