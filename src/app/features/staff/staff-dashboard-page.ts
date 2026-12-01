import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ErrorState } from '../../shared/ui/states/error-state';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { createLoader } from '../admin/loader';
import { StaffApi } from './staff-api';

/** Staff dashboard: your task counts, pending proposals and the modules you can view. */
@Component({
  selector: 'bm-staff-dashboard',
  imports: [RouterLink, ErrorState, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './staff-dashboard-page.html',
  styleUrl: './staff-dashboard-page.css',
})
export class StaffDashboardPage implements OnInit {
  private readonly api = inject(StaffApi);
  protected readonly view = createLoader(() => this.api.dashboard());

  ngOnInit(): void {
    this.view.load();
  }
}
