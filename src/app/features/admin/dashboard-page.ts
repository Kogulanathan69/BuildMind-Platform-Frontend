import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { forkJoin } from 'rxjs';
import { ErrorState } from '../../shared/ui/states/error-state';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { AdminApi } from './admin-api';
import { createLoader } from './loader';

/** Admin dashboard: counts by role and status, pending proposals and open tasks. */
@Component({
  selector: 'bm-admin-dashboard',
  imports: [ErrorState, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard-page.html',
  styleUrl: './dashboard-page.css',
})
export class AdminDashboardPage implements OnInit {
  private readonly admin = inject(AdminApi);
  protected readonly view = createLoader(() =>
    forkJoin({ d: this.admin.dashboard(), m: this.admin.modules() }),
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
  }): readonly { label: string; value: number }[] {
    return [
      { label: 'Customers', value: d.customers },
      { label: 'Staff', value: d.staff },
      { label: 'Admins', value: d.admins },
      { label: 'Projects', value: d.projects },
      { label: 'Pending proposals', value: d.pendingProposals },
      { label: 'Open tasks', value: d.openTasks },
    ];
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
