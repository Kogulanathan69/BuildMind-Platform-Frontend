import { readable } from './admin-format';
import { AdminHeader } from './ui/admin-header';
import { AdminStats } from './ui/admin-stats';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Badge } from '../../shared/ui/badge/badge';
import { Button } from '../../shared/ui/button/button';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { EmptyState } from '../../shared/ui/states/empty-state';
import { ErrorState } from '../../shared/ui/states/error-state';
import { createLoader } from './loader';
import { RegulationApi } from './regulation-api';
import { RegulationBanner } from './regulation-banner';
import { REVIEW_STATUSES, reviewTone } from './regulation-status';

const PAGE_SIZE = 25;

/** Rule candidates across all extractions, filtered by review status. */
@Component({
  selector: 'bm-admin-regulation-candidates',
  imports: [
    AdminHeader,
    AdminStats,
    FormsModule,
    RouterLink,
    Badge,
    Button,
    EmptyState,
    ErrorState,
    RegulationBanner,
    Skeleton,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './regulation-candidates-page.html',
  styleUrl: './regulation-candidates-page.css',
})
export class AdminRegulationCandidatesPage implements OnInit {
  protected readonly readable = readable;
  protected countStatus(items: readonly { reviewStatus: string }[], status: string): number {
    return items.filter((i) => i.reviewStatus === status).length;
  }

  private readonly api = inject(RegulationApi);

  protected readonly statuses = REVIEW_STATUSES;
  protected readonly tone = reviewTone;
  protected readonly pageSize = PAGE_SIZE;
  protected readonly status = signal('');
  protected readonly page = signal(1);
  protected readonly view = createLoader(() =>
    this.api.candidates({ status: this.status(), page: this.page(), pageSize: PAGE_SIZE }),
  );

  ngOnInit(): void {
    this.view.load();
  }

  protected setStatus(value: string): void {
    this.status.set(value);
    this.page.set(1);
    this.view.load();
  }

  protected goTo(page: number): void {
    this.page.set(page);
    this.view.load();
  }
}
