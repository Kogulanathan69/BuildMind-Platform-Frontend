import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { catchError, forkJoin, of } from 'rxjs';
import { RouterLink } from '@angular/router';
import { Button } from '../../shared/ui/button/button';
import { Icon } from '../../shared/ui/icon/icon';
import { IconName } from '../../shared/ui/icon/icon-paths';
import { ErrorState } from '../../shared/ui/states/error-state';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { AdminApi } from './admin-api';
import { createLoader } from './loader';

/** Admin dashboard: counts by role and status, pending proposals and open tasks. */
@Component({
  selector: 'bm-admin-dashboard',
  imports: [RouterLink, Button, ErrorState, Icon, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard-page.html',
  styleUrl: './dashboard-page.css',
})
export class AdminDashboardPage implements OnInit {
  private readonly admin = inject(AdminApi);
  protected readonly view = createLoader(() =>
    forkJoin({
      d: this.admin.dashboard(),
      m: this.admin.modules(),
      // Optional panel: a probe failure must not hide the counts.
      health: this.admin.systemDependencies().pipe(catchError(() => of(null))),
      // Recent activity is the authorised audit log; null when it cannot be read.
      activity:
        typeof this.admin.audit === 'function'
          ? this.admin.audit({ page: 1, pageSize: 6 }).pipe(catchError(() => of(null)))
          : of(null),
    }),
  );

  ngOnInit(): void {
    this.view.load();
  }

  protected stats(d: {
    customers: number;
    staff: number;
    admins: number;
    projects: number;
    pendingProposals: number;
    openTasks: number;
  }): readonly {
    label: string;
    value: number;
    icon: IconName;
    tint: string;
    link: string;
  }[] {
    return [
      {
        label: 'Customers',
        value: d.customers,
        icon: 'users',
        tint: 'blue',
        link: '/admin/customers',
      },
      { label: 'Staff', value: d.staff, icon: 'shield', tint: 'purple', link: '/admin/staff' },
      {
        label: 'Administrators',
        value: d.admins,
        icon: 'lock',
        tint: 'copper',
        link: '/admin/accounts',
      },
      {
        label: 'Projects',
        value: d.projects,
        icon: 'folder',
        tint: 'emerald',
        link: '/admin/monitoring/projects',
      },
      {
        label: 'Pending proposals',
        value: d.pendingProposals,
        icon: 'file-text',
        tint: 'amber',
        link: '/admin/proposals',
      },
      {
        label: 'Open tasks',
        value: d.openTasks,
        icon: 'check-circle',
        tint: 'pink',
        link: '/admin/tasks',
      },
    ];
  }

  protected tone(status: string): 'ok' | 'warn' | 'bad' {
    const s = status.toLowerCase();
    return s === 'healthy' || s === 'ok' ? 'ok' : s === 'degraded' ? 'warn' : 'bad';
  }

  protected moduleIcon(name: string): IconName {
    const n = name.toUpperCase();
    return n.includes('SURVEY')
      ? 'file'
      : n.includes('REPORT')
        ? 'download'
        : n.includes('ARCHITECT')
          ? 'compass'
          : n.includes('REGULATORY')
            ? 'shield'
            : n.includes('POLIC')
              ? 'settings'
              : 'folder';
  }

  protected label(value: string): string {
    const words = value.replaceAll('_', ' ').toLowerCase();
    const acronym = ({ mysql: 'MySQL', rag: 'RAG' } as Record<string, string>)[words];
    return acronym ?? words.charAt(0).toUpperCase() + words.slice(1);
  }

  protected groups(d: {
    surveysByStatus: Record<string, number>;
    generationJobsByStatus: Record<string, number>;
    reportsByStatus: Record<string, number>;
    architectRequestsByStatus: Record<string, number>;
  }) {
    const rows = (counts: Record<string, number>) =>
      Object.entries(counts)
        .map(([status, count]) => ({ status, count }))
        .sort((a, b) => a.status.localeCompare(b.status));
    return [
      { id: 'surveys-heading', title: 'Survey uploads', rows: rows(d.surveysByStatus) },
      {
        id: 'jobs-heading',
        title: 'Generation jobs',
        rows: rows(d.generationJobsByStatus),
      },
      { id: 'reports-heading', title: 'Reports', rows: rows(d.reportsByStatus) },
      {
        id: 'requests-heading',
        title: 'Architect requests',
        rows: rows(d.architectRequestsByStatus),
      },
    ];
  }
}
