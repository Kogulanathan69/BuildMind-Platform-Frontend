import { Dialog } from '@angular/cdk/dialog';
import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom, take } from 'rxjs';
import { AppError } from '../../core/api/app-error';
import { AccessService } from '../../core/auth/access.service';
import { ToastService } from '../../core/feedback/toast.service';
import { toAppError } from '../../core/http/error-mapping';
import { Badge } from '../../shared/ui/badge/badge';
import { Button } from '../../shared/ui/button/button';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { EmptyState } from '../../shared/ui/states/empty-state';
import { ErrorState } from '../../shared/ui/states/error-state';
import { AdminFailure } from '../admin/admin-failure';
import { MONITORING_KINDS } from '../admin/admin.contracts';
import { createLoader } from '../admin/loader';
import { prettyJson } from '../admin/proposal-review-dialog';
import { RegulationBanner } from '../admin/regulation-banner';
import { REVIEW_STATUSES, reviewTone } from '../admin/regulation-status';
import { ProposalDialogData, ProposalSubmitDialog } from './proposal-submit-dialog';
import { ProposalInput, StaffApi } from './staff-api';

/** Metadata monitoring for one kind (the route and the sidebar only offer kinds the modules allow). */
@Component({
  selector: 'bm-staff-monitoring',
  imports: [DatePipe, RouterLink, FormsModule, EmptyState, ErrorState, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './staff-reference-pages.staff-monitoring-page.html',
  styleUrl: './staff-reference-pages.staff-monitoring-page.css',
})
export class StaffMonitoringPage {
  /** Pill colour only; the status text itself is the server value. */
  protected tone(status: string): string {
    if (/fail|reject|error|expired/i.test(status)) return 'border-danger/60 text-danger';
    if (/confirm|succe|ready|complete|accept/i.test(status))
      return 'border-success/60 text-success';
    return 'border-info/60 text-info';
  }

  /** Route parameter `:kind`. */
  readonly kind = input('projects');
  private readonly api = inject(StaffApi);

  protected readonly title = computed(
    () => MONITORING_KINDS.find((k) => k.kind === this.kind())?.label ?? 'Monitoring',
  );
  protected readonly pageNumber = signal(1);
  protected readonly query = signal('');
  protected readonly status = signal('');
  protected readonly sort = signal<'' | 'at'>('');
  protected readonly view = createLoader(() =>
    this.api.monitor(this.kind(), {
      page: this.pageNumber(),
      pageSize: 50,
      ...(this.status() ? { status: this.status() } : {}),
      ...(this.sort() ? { sort: 'at' as const } : {}),
    }),
  );
  protected readonly rows = computed(() => {
    const query = this.query().trim().toLowerCase();
    return (this.view.data()?.items ?? []).filter((row) =>
      [row.projectId, row.id, row.status].some((value) => value?.toLowerCase().includes(query)),
    );
  });

  protected changePage(page: number): void {
    this.pageNumber.set(page);
    this.view.load();
  }

  constructor() {
    effect(() => {
      this.kind();
      untracked(() => {
        this.query.set('');
        this.status.set('');
        this.sort.set('');
        this.changePage(1);
      });
    });
  }
}

/** System policies, read-only, with a way to propose a change. */
@Component({
  selector: 'bm-staff-policies',
  imports: [AdminFailure, Button, EmptyState, ErrorState, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './staff-reference-pages.staff-policies-page.html',
  styleUrl: './staff-reference-pages.staff-policies-page.css',
})
export class StaffPoliciesPage implements OnInit {
  private readonly api = inject(StaffApi);
  private readonly access = inject(AccessService);
  private readonly dialog = inject(Dialog);
  private readonly toast = inject(ToastService);

  protected readonly pretty = prettyJson;
  protected readonly busy = signal(false);
  protected readonly submitted = signal(false);
  protected readonly failure = signal<AppError | null>(null);
  protected readonly view = createLoader(() => this.api.policies());

  ngOnInit(): void {
    this.view.load();
  }

  protected reload(): void {
    this.failure.set(null);
    this.view.load();
  }

  protected async propose(policy?: {
    key: string;
    version: number;
    valueJson: string;
  }): Promise<void> {
    const ref = this.dialog.open<ProposalInput, ProposalDialogData>(ProposalSubmitDialog, {
      data: {
        modules: this.access.modules(),
        prefill: {
          targetType: 'SYSTEM_POLICY',
          ...(policy
            ? {
                changeType: 'UPDATE' as const,
                targetKey: policy.key,
                baseVersion: policy.version,
                payload: JSON.parse(policy.valueJson) as unknown,
              }
            : {}),
        },
      },
      ariaLabelledBy: 'proposal-submit-title',
      restoreFocus: true,
      backdropClass: 'bm-dialog-backdrop',
    });
    const input = await firstValueFrom(ref.closed);
    if (!input || this.busy()) return;
    this.busy.set(true);
    this.failure.set(null);
    this.submitted.set(false);
    this.api
      .submitProposal(input)
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.submitted.set(true);
          this.toast.success('Proposal submitted for admin approval');
        },
        error: (e: unknown) => {
          this.busy.set(false);
          this.failure.set(toAppError(e));
        },
      });
  }
}

/** Admin-approved regulatory constraint sets, read-only. */
@Component({
  selector: 'bm-staff-constraints',
  imports: [Badge, EmptyState, ErrorState, RegulationBanner, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './staff-reference-pages.staff-constraints-page.html',
  styleUrl: './staff-reference-pages.staff-constraints-page.css',
})
export class StaffConstraintsPage implements OnInit {
  private readonly api = inject(StaffApi);
  protected readonly view = createLoader(() => this.api.constraintSets());

  ngOnInit(): void {
    this.view.load();
  }

  protected pretty(value: unknown): string {
    return JSON.stringify(value, null, 2);
  }
}

/** Extracted rule candidates, read-only, with the source page and the original text. */
@Component({
  selector: 'bm-staff-candidates',
  imports: [FormsModule, Badge, EmptyState, ErrorState, RegulationBanner, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './staff-reference-pages.staff-candidates-page.html',
  styleUrl: './staff-reference-pages.staff-candidates-page.css',
})
export class StaffCandidatesPage implements OnInit {
  private readonly api = inject(StaffApi);

  protected readonly statuses = REVIEW_STATUSES;
  protected readonly tone = reviewTone;
  protected readonly status = signal('');
  protected readonly view = createLoader(() =>
    this.api.ruleCandidates({ page: 1, pageSize: 50, status: this.status() }),
  );

  ngOnInit(): void {
    this.view.load();
  }

  protected setStatus(value: string): void {
    this.status.set(value);
    this.view.load();
  }
}
