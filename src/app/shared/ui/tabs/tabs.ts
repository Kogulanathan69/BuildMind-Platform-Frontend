import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  model,
  viewChildren,
} from '@angular/core';

export interface TabItem {
  readonly id: string;
  readonly label: string;
  readonly count?: number;
}

/**
 * WAI-ARIA tablist with roving focus (Left/Right/Home/End). The panel content is rendered
 * by the parent; give the panel `id="{idPrefix}-panel-{tabId}"` and role="tabpanel".
 */
@Component({
  selector: 'bm-tabs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tabs.html',
  styleUrl: './tabs.css',
})
export class Tabs {
  readonly tabs = input.required<readonly TabItem[]>();
  readonly label = input.required<string>();
  readonly idPrefix = input('bm-tabs');
  readonly selected = model<string>('');

  private readonly buttons = viewChildren<ElementRef<HTMLButtonElement>>('tabButton');

  protected select(id: string): void {
    this.selected.set(id);
  }

  protected onKey(event: KeyboardEvent, index: number): void {
    const count = this.tabs().length;
    const target = {
      ArrowRight: (index + 1) % count,
      ArrowLeft: (index - 1 + count) % count,
      Home: 0,
      End: count - 1,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const tab = this.tabs()[target];
    if (!tab) return;
    this.select(tab.id);
    this.buttons()[target]?.nativeElement.focus();
  }
}
