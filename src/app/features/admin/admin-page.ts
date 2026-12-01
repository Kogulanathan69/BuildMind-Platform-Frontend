import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { forkJoin, map } from 'rxjs';
import { ErrorState } from '../../shared/ui/states/error-state';
import { EmptyState } from '../../shared/ui/states/empty-state';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { AdminApi, AuditEvent, Integrity, MonitorRow } from './admin-api';
import { MONITORING_KINDS } from './admin.contracts';
import { createLoader } from './loader';

type Section = 'audit' | 'monitoring';

interface OpsData {
  readonly audit: AuditEvent[];
  readonly integrity: Integrity | null;
  readonly monitoring: MonitorRow[];
}

const EMPTY: OpsData = { audit: [], integrity: null, monitoring: [] };

/**
 * Read-only operational lists: the audit chain and metadata monitoring. They have no write
 * actions: develop exposes them as read-only.
 */
@Component({
  selector: 'bm-admin-page',
  imports: [EmptyState, ErrorState, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-page.html',
  styleUrl: './admin-page.css',
})
export class AdminPage {
  readonly section = input<Section>('monitoring');
  /** Route parameter `:kind` for the monitoring section. */
  readonly kind = input('projects');
  private readonly api = inject(AdminApi);

  protected readonly title = computed(() => {
    switch (this.section()) {
      case 'audit':
        return 'Audit log';
      default:
        return MONITORING_KINDS.find((k) => k.kind === this.kind())?.label ?? 'Monitoring';
    }
  });

  protected readonly view = createLoader<OpsData>(() => {
    switch (this.section()) {
      case 'audit':
        return forkJoin({ audit: this.api.audit(), integrity: this.api.verifyAudit() }).pipe(
          map((r) => ({ ...EMPTY, audit: r.audit.items, integrity: r.integrity })),
        );
      default:
        return this.api.monitor(this.kind()).pipe(map((p) => ({ ...EMPTY, monitoring: p.items })));
    }
  });

  constructor() {
    effect(() => {
      this.section();
      this.kind();
      untracked(() => this.view.load());
    });
  }
}
