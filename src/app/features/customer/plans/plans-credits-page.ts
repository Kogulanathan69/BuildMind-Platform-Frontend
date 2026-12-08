import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { AppError } from '../../../core/api/app-error';
import { Button } from '../../../shared/ui/button/button';
import { FormAlert } from '../../../shared/ui/form-alert/form-alert';
import { ErrorState } from '../../../shared/ui/states/error-state';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { CustomerApi, Entitlement, SubscriptionPlan } from '../customer-api';
import { AiAgentButton } from '../assistant/ai-agent-button';

export const FREE_PLAN = 'FREE';
export const PAYMENT_REFERENCE_MIN = 8;
export const PAYMENT_REFERENCE_MAX = 128;

const CHECKOUT_MESSAGES: Readonly<Record<string, { heading: string; message: string }>> = {
  PAYMENT_PROVIDER_NOT_CONFIGURED: {
    heading: 'Payments are not available yet',
    message:
      'No payment provider is connected, so nothing was charged and your plan has not changed.',
  },
  PAYMENT_REFERENCE_INVALID: {
    heading: 'Check the payment reference',
    message: `The test payment reference must be ${PAYMENT_REFERENCE_MIN} to ${PAYMENT_REFERENCE_MAX} characters.`,
  },
  SUBSCRIPTION_PLAN_INVALID: {
    heading: 'That plan cannot be bought',
    message: 'Choose one of the plans listed here.',
  },
  CONFLICT: {
    heading: 'This payment reference was already used',
    message: 'Use a different test reference, or check your current plan above.',
  },
};

/** The reference the server will accept: trimmed, 8 to 128 characters. */
export const referenceProblem = (value: string): string | null => {
  const length = value.trim().length;
  return length >= PAYMENT_REFERENCE_MIN && length <= PAYMENT_REFERENCE_MAX
    ? null
    : `Enter ${PAYMENT_REFERENCE_MIN} to ${PAYMENT_REFERENCE_MAX} characters.`;
};

/**
 * Plans, the current entitlement and checkout. Checkout is a test-mode activation: the server only
 * accepts it when a sandbox payment provider is configured, takes no real payment from this page, and
 * says "not available" otherwise.
 */
@Component({
  selector: 'bm-plans-credits-page',
  imports: [
    AiAgentButton,
    DatePipe,
    DecimalPipe,
    FormsModule,
    Button,
    FormAlert,
    ErrorState,
    Skeleton,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './plans-credits-page.html',
  styleUrl: './plans-credits-page.css',
})
export class PlansCreditsPage {
  private readonly api = inject(CustomerApi);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly freePlan = FREE_PLAN;
  protected readonly plans = signal<readonly SubscriptionPlan[]>([]);
  protected readonly entitlement = signal<Entitlement | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<AppError | null>(null);
  protected readonly choosing = signal<string | null>(null);
  protected readonly reference = signal('');
  protected readonly touched = signal(false);
  protected readonly paying = signal(false);
  protected readonly failure = signal<{ heading: string; message: string } | null>(null);
  protected readonly done = signal<string | null>(null);

  constructor() {
    queueMicrotask(() => this.load());
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({ plans: this.api.listSubscriptionPlans(), entitlement: this.api.getEntitlement() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ plans, entitlement }) => {
          this.plans.set(plans);
          this.entitlement.set(entitlement);
          this.loading.set(false);
        },
        error: (error: AppError) => {
          this.error.set(error);
          this.loading.set(false);
        },
      });
  }

  protected planName(code: string): string {
    return this.plans().find((p) => p.code === code)?.name ?? code;
  }

  protected problemOf(): string | null {
    return referenceProblem(this.reference());
  }

  protected choose(plan: SubscriptionPlan): void {
    this.choosing.set(plan.code);
    this.reference.set('');
    this.touched.set(false);
    this.failure.set(null);
    this.done.set(null);
  }

  protected cancel(): void {
    this.choosing.set(null);
    this.failure.set(null);
  }

  protected pay(plan: SubscriptionPlan): void {
    if (this.problemOf() || this.paying()) return;
    this.paying.set(true);
    this.failure.set(null);
    this.api
      .checkout(plan.code, this.reference().trim())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (entitlement) => {
          this.entitlement.set(entitlement);
          this.choosing.set(null);
          this.paying.set(false);
          this.done.set(`${plan.name} is active (test mode).`);
        },
        error: (error: AppError) => {
          this.paying.set(false);
          this.failure.set(
            (error.code && CHECKOUT_MESSAGES[error.code]) || {
              heading: 'Checkout did not complete',
              message: error.message,
            },
          );
        },
      });
  }
}
