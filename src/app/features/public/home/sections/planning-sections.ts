import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { Icon } from '../../../../shared/ui/icon/icon';
import { variantRooms, PlanDrawing, PlanVariant } from './plan-drawing';
import { IllustrativeTag, SectionHeading } from './section-heading';

/** 6 — Regulation evidence (RAG) showcase. Shows the STRUCTURE of evidence, never real citations. */
@Component({
  selector: 'bm-regulation-showcase',
  imports: [SectionHeading, IllustrativeTag, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './planning-sections.regulation-showcase.html',
  styleUrl: './planning-sections.regulation-showcase.css',
})
export class RegulationShowcase {}

/** 7 — AI plan generation and 8 — layout alternatives. */
@Component({
  selector: 'bm-generation-showcase',
  imports: [SectionHeading, IllustrativeTag, PlanDrawing, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './planning-sections.generation-showcase.html',
  styleUrl: './planning-sections.generation-showcase.css',
})
export class GenerationShowcase {
  protected readonly variants: readonly {
    id: PlanVariant;
    name: string;
    area: string;
    character: string;
  }[] = [
    { id: 'a', name: 'Option A', area: '118 m²', character: 'Courtyard living' },
    { id: 'b', name: 'Option B', area: '116 m²', character: 'Central living' },
    { id: 'c', name: 'Option C', area: '120 m²', character: 'Linear circulation' },
  ];
  protected readonly chosen = signal<PlanVariant>('a');
  protected readonly expanded = signal<PlanVariant | null>(null);
  protected readonly chosenName = () => `Option ${this.chosen().toUpperCase()}`;
  protected readonly variantName = (variant: PlanVariant) => `Option ${variant.toUpperCase()}`;
}

/** 9 — Interactive 2D editor showcase and 10 — natural-language AI editing. */
@Component({
  selector: 'bm-editor-showcase',
  imports: [SectionHeading, IllustrativeTag, PlanDrawing, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './planning-sections.editor-showcase.html',
  styleUrl: './planning-sections.editor-showcase.css',
})
export class EditorShowcase {
  protected readonly selected = signal<number | null>(null);
  protected readonly zoom = signal(1);
  protected zoomIn(): void {
    this.zoom.update((value) => Math.min(1.25, value + 0.1));
  }
  protected zoomOut(): void {
    this.zoom.update((value) => Math.max(0.8, value - 0.1));
  }
  protected readonly selectedRoom = () => {
    const index = this.selected();
    return index === null ? null : variantRooms('a')[index]!;
  };
  protected readonly selectionTitle = () => this.selectedRoom()?.name ?? 'No room selected';
  protected readonly selectionSize = () => {
    const room = this.selectedRoom();
    return room
      ? `${(room.x1 - room.x0).toFixed(1)} m × ${(room.z1 - room.z0).toFixed(1)} m`
      : 'Select a room to inspect';
  };
  protected readonly selectionText = () => {
    const i = this.selected();
    if (i === null) return 'No room selected.';
    const r = variantRooms('a')[i]!;
    return `${r.name}: ${(r.x1 - r.x0).toFixed(1)} m by ${(r.z1 - r.z0).toFixed(1)} m.`;
  };
}
