import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ToastService } from '../../core/feedback/toast.service';
import { createSubmitState } from '../../shared/forms/submit-state';
import { Button } from '../../shared/ui/button/button';
import { FormField } from '../../shared/ui/form-field/form-field';
import { BmInput } from '../../shared/ui/form-field/input.directive';
import { AdminApi, AdminEntitlement } from './admin-api';
import { AdminFailure } from './admin-failure';
import { createLoader } from './loader';

/** Grant a plan to one account. Test-mode payments are not involved: this is an admin decision. */
@Component({
  selector: 'bm-entitlement-grant',
  imports: [ReactiveFormsModule, AdminFailure, BmInput, Button, FormField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './entitlement-grant.html',
  styleUrl: './entitlement-grant.css',
})
export class EntitlementGrant implements OnInit {
  /** The account that receives the plan. */
  readonly userId = input.required<string>();
  private readonly admin = inject(AdminApi);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(FormBuilder).nonNullable;

  private readonly planLoader = createLoader(() => this.admin.plans());
  protected readonly plans = computed(() => this.planLoader.data() ?? []);

  protected readonly form = this.fb.group({
    planCode: ['', [Validators.required]],
    remainingReportCredits: this.fb.control<number | null>(null, [Validators.min(0)]),
    durationDays: this.fb.control<number | null>(null, [Validators.min(1), Validators.max(3650)]),
    reason: ['', [Validators.maxLength(500)]],
  });
  protected readonly submit$ = createSubmitState();
  protected readonly granted = signal<AdminEntitlement | null>(null);

  ngOnInit(): void {
    this.planLoader.load();
  }

  protected grant(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    this.granted.set(null);
    this.submit$.run(
      () =>
        this.admin.grantEntitlement(this.userId(), {
          planCode: v.planCode,
          ...(v.remainingReportCredits === null
            ? {}
            : { remainingReportCredits: v.remainingReportCredits }),
          ...(v.durationDays === null ? {} : { durationDays: v.durationDays }),
          ...(v.reason.trim() ? { reason: v.reason.trim() } : {}),
        }),
      (entitlement) => {
        this.granted.set(entitlement);
        this.toast.success('Plan granted');
      },
    );
  }
}
