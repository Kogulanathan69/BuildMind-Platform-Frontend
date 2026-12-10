import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  Directive,
  TemplateRef,
  computed,
  contentChildren,
  inject,
  input,
  model,
} from '@angular/core';
import { Icon } from '../icon/icon';

export interface TableColumn {
  readonly key: string;
  readonly header: string;
  readonly align?: 'start' | 'end';
  readonly sortable?: boolean;
  /** Hidden in the mobile card view (keep the most important 3–4 columns visible). */
  readonly hideOnMobile?: boolean;
}

export interface SortState {
  readonly key: string;
  readonly direction: 'asc' | 'desc';
}

/** Custom cell template: `<ng-template bmCell="status" let-row>…</ng-template>` */
@Directive({ selector: 'ng-template[bmCell]' })
export class BmCell {
  readonly bmCell = input.required<string>();
  readonly template = inject(TemplateRef<{ $implicit: unknown }>);
}

/**
 * Accessible table with a caption and sortable headers (aria-sort). Below 768px each row becomes
 * a card. Sorting and paging are done by the parent/server; the table only emits the sort state.
 */
@Component({
  selector: 'bm-data-table',
  imports: [NgTemplateOutlet, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  templateUrl: './data-table.html',
  styleUrl: './data-table.css',
})
export class DataTable<T extends object> {
  readonly caption = input.required<string>();
  readonly columns = input.required<readonly TableColumn[]>();
  readonly rows = input.required<readonly T[]>();
  readonly rowKey = input<keyof T | null>(null);
  readonly sort = model<SortState | null>(null);

  private readonly cells = contentChildren(BmCell);
  protected readonly mobileColumns = computed(() => this.columns().filter((c) => !c.hideOnMobile));

  protected cellTemplate(key: string): TemplateRef<unknown> | null {
    return this.cells().find((c) => c.bmCell() === key)?.template ?? null;
  }

  protected valueOf(row: T, key: string): unknown {
    return (row as Record<string, unknown>)[key] ?? '—';
  }

  protected trackRow(row: T, index: number): unknown {
    const key = this.rowKey();
    return key ? row[key] : index;
  }

  protected toggleSort(key: string): void {
    const s = this.sort();
    this.sort.set({ key, direction: s?.key === key && s.direction === 'asc' ? 'desc' : 'asc' });
  }

  protected ariaSort(col: TableColumn): 'ascending' | 'descending' | 'none' | null {
    if (!col.sortable) return null;
    const s = this.sort();
    return s?.key !== col.key ? 'none' : s.direction === 'asc' ? 'ascending' : 'descending';
  }

  protected sortIcon(col: TableColumn): 'chevron-up' | 'chevron-down' {
    const s = this.sort();
    return s?.key === col.key && s.direction === 'desc' ? 'chevron-down' : 'chevron-up';
  }
}
