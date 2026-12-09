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
import { forkJoin, map } from 'rxjs';
import { Button } from '../../shared/ui/button/button';
import { Badge } from '../../shared/ui/badge/badge';
import { BmCell, DataTable, TableColumn } from '../../shared/ui/data-table/data-table';
import { Paginator } from '../../shared/ui/paginator/paginator';
import { EmptyState } from '../../shared/ui/states/empty-state';
import { ErrorState } from '../../shared/ui/states/error-state';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { AdminApi, AuditEvent, Integrity, MonitorRow } from './admin-api';
import { MONITORING_KINDS } from './admin.contracts';
import { formatWhen, readable, shortId, statusTone } from './admin-format';
import { createLoader } from './loader';

type Section = 'audit' | 'monitoring';

interface OpsData {
  readonly audit: AuditEvent[];
  readonly integrity: Integrity | null;
  readonly monitoring: MonitorRow[];
  readonly total: number;
}

const EMPTY: OpsData = { audit: [], integrity: null, monitoring: [], total: 0 };
const PAGE_SIZE = 25;

const MONITOR_COLUMNS: readonly TableColumn[] = [
  { key: 'id', header: 'Reference' },
  { key: 'projectId', header: 'Project' },
  { key: 'status', header: 'Status' },
  { key: 'detail', header: 'Detail', hideOnMobile: true },
  { key: 'atUtc', header: 'Time' },
];

const AUDIT_COLUMNS: readonly TableColumn[] = [
  { key: 'sequence', header: '#' },
  { key: 'action', header: 'Event' },
  { key: 'targetType', header: 'Entity' },
  { key: 'actorId', header: 'Actor', hideOnMobile: true },
  { key: 'occurredAtUtc', header: 'When' },
];

/**
 * Read-only operational lists: the audit chain and metadata monitoring. They have no write
 * actions: develop exposes them as read-only. Metadata only; no customer documents are shown.
 */
@Component({
  selector: 'bm-admin-page',
  imports: [Badge, BmCell, Button, DataTable, EmptyState, ErrorState, Paginator, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-page.html',
  styleUrl: './admin-page.css',
})
export class AdminPage {
  readonly section = input<Section>('monitoring');
  /** Route parameter `:kind` for the monitoring section. */
  readonly kind = input('projects');
  private readonly api = inject(AdminApi);

  protected readonly pageNumber = signal(1);
  protected readonly search = signal('');
  protected readonly status = signal('');
  protected readonly pageSize = PAGE_SIZE;
  protected readonly format = { when: formatWhen, readable, shortId, tone: statusTone };

  protected readonly title = computed(() =>
    this.section() === 'audit'
      ? 'Audit log'
      : (MONITORING_KINDS.find((k) => k.kind === this.kind())?.label ?? 'Monitoring'),
  );
  protected readonly columns = computed(() =>
    this.section() === 'audit' ? AUDIT_COLUMNS : MONITOR_COLUMNS,
  );
  protected readonly statusOptions = computed(() => {
    switch (this.kind()) {
      case 'surveys':
        return ['ACCEPTED', 'PENDING', 'REJECTED', 'FAILED'];
      case 'generation-jobs':
        return ['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED'];
      case 'reports':
        return ['PENDING', 'READY', 'FAILED'];
      case 'architect-requests':
        return ['SUBMITTED', 'ACCEPTED', 'DECLINED', 'COMPLETED'];
      default:
        return [];
    }
  });

  protected readonly view = createLoader<OpsData>(() => {
    const query = {
      page: this.pageNumber(),
      pageSize: PAGE_SIZE,
      search: this.search(),
      status: this.status(),
    };
    if (this.section() === 'audit')
      return forkJoin({ audit: this.api.audit(query), integrity: this.api.verifyAudit() }).pipe(
        map((r) => ({
          ...EMPTY,
          audit: r.audit.items,
          integrity: r.integrity,
          total: r.audit.total,
        })),
      );
    return this.api
      .monitor(this.kind(), query)
      .pipe(map((p) => ({ ...EMPTY, monitoring: p.items, total: p.total })));
  });

  constructor() {
    // A different list starts again from page 1 with no filters.
    effect(() => {
      this.section();
      this.kind();
      untracked(() => {
        this.pageNumber.set(1);
        this.search.set('');
        this.status.set('');
        this.view.load();
      });
    });
  }

  protected goTo(page: number): void {
    this.pageNumber.set(page);
    this.view.load();
  }

  protected apply(search: string): void {
    this.search.set(search.trim());
    this.pageNumber.set(1);
    this.view.load();
  }
}
