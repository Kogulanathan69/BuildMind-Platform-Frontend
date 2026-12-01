import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Badge } from '../../shared/ui/badge/badge';
import { Button } from '../../shared/ui/button/button';
import { BmCell, DataTable, SortState, TableColumn } from '../../shared/ui/data-table/data-table';
import { Paginator } from '../../shared/ui/paginator/paginator';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { EmptyState } from '../../shared/ui/states/empty-state';
import { ErrorState } from '../../shared/ui/states/error-state';
import { AdminApi } from './admin-api';
import { createLoader } from './loader';

const PAGE_SIZE = 25;

/** Accounts (all) or customers only, with search, status filter, sort and paging. */
@Component({
  selector: 'bm-admin-accounts',
  imports: [
    FormsModule,
    RouterLink,
    Badge,
    BmCell,
    Button,
    DataTable,
    EmptyState,
    ErrorState,
    Paginator,
    Skeleton,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './accounts-page.html',
  styleUrl: './accounts-page.css',
})
export class AdminAccountsPage {
  /** Route data: the customers list uses a different endpoint. */
  readonly customersOnly = input(false);
  private readonly admin = inject(AdminApi);

  protected readonly title = computed(() => (this.customersOnly() ? 'Customers' : 'Accounts'));
  protected readonly searchText = signal('');
  private readonly query = signal({ search: '', page: 1 });
  protected readonly status = signal('');
  protected readonly sort = signal<SortState | null>(null);
  protected readonly columns: readonly TableColumn[] = [
    { key: 'email', header: 'Account', sortable: true },
    { key: 'isActive', header: 'Status' },
    { key: 'roles', header: 'Roles', hideOnMobile: true },
    { key: 'projectCount', header: 'Projects', align: 'end', hideOnMobile: true },
    { key: 'createdAtUtc', header: 'Created', hideOnMobile: true },
    { key: 'open', header: '', align: 'end' },
  ];

  protected readonly view = createLoader(() => {
    const sort = this.sort();
    return this.admin.accounts(
      {
        page: this.query().page,
        pageSize: PAGE_SIZE,
        search: this.query().search,
        status: this.status(),
        sort: sort ? (sort.direction === 'desc' ? '-email' : 'email') : undefined,
      },
      this.customersOnly(),
    );
  });

  constructor() {
    // The same component serves /accounts and /customers: reload when the route data changes.
    effect(() => {
      this.customersOnly();
      untracked(() => {
        this.query.set({ search: '', page: 1 });
        this.searchText.set('');
        this.status.set('');
        this.sort.set(null);
        this.view.load();
      });
    });
  }

  protected search(): void {
    this.query.set({ search: this.searchText().trim(), page: 1 });
    this.view.load();
  }

  protected setStatus(value: string): void {
    this.status.set(value);
    this.query.update((q) => ({ ...q, page: 1 }));
    this.view.load();
  }

  protected setSort(value: SortState | null): void {
    this.sort.set(value);
    this.query.update((q) => ({ ...q, page: 1 }));
    this.view.load();
  }

  protected setPage(page: number): void {
    this.query.update((q) => ({ ...q, page }));
    this.view.load();
  }

  protected shortDate(iso: string): string {
    return iso.slice(0, 10);
  }
}
