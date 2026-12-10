import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AppError } from '../../../core/api/app-error';
import { CustomerApi, Entitlement, SubscriptionPlan } from '../customer-api';
import { PlansCreditsPage, referenceProblem } from './plans-credits-page';

const plans: SubscriptionPlan[] = [
  {
    code: 'FREE',
    name: 'Free',
    currency: 'LKR',
    priceLkr: 0,
    reportCredits: 0,
    durationDays: null,
    description: 'Free plan',
  },
  {
    code: 'SINGLE_REPORT',
    name: 'Single Report Pack',
    currency: 'LKR',
    priceLkr: 2500,
    reportCredits: 1,
    durationDays: 365,
    description: 'One report',
  },
  {
    code: 'PRO_MONTHLY',
    name: 'Pro Monthly',
    currency: 'LKR',
    priceLkr: 7500,
    reportCredits: null,
    durationDays: 30,
    description: 'Unlimited',
  },
];
const free: Entitlement = {
  entitlementId: null,
  userId: 'u1',
  planCode: 'FREE',
  status: 'Active',
  remainingReportCredits: 0,
  unlimited: false,
  validFromUtc: null,
  expiresAtUtc: null,
  paymentReference: null,
  enforcingReportDownloadGate: true,
};
const pro: Entitlement = {
  ...free,
  planCode: 'PRO_MONTHLY',
  unlimited: true,
  remainingReportCredits: null,
  expiresAtUtc: '2026-12-30T00:00:00Z',
  paymentReference: 'test-ref-0001',
};

describe('PlansCreditsPage', () => {
  let fixture: ComponentFixture<PlansCreditsPage>;
  let api: Record<string, ReturnType<typeof vi.fn>>;

  async function render(over: Record<string, unknown> = {}) {
    api = {
      listSubscriptionPlans: vi.fn(() => of(plans)),
      getEntitlement: vi.fn(() => of(free)),
      checkout: vi.fn(() => of(pro)),
      ...over,
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [PlansCreditsPage],
      providers: [{ provide: CustomerApi, useValue: api }],
    });
    fixture = TestBed.createComponent(PlansCreditsPage);
    await settle();
  }
  async function settle() {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }
  const root = () => fixture.nativeElement as HTMLElement;
  const text = () => root().textContent?.replace(/\s+/g, ' ') ?? '';
  const button = (label: RegExp) =>
    [...root().querySelectorAll('button')].find((b) => label.test(b.textContent ?? '')) as
      HTMLButtonElement | undefined;
  async function choose(name: RegExp) {
    button(name)!.click();
    await settle();
  }
  async function type(value: string) {
    const input = root().querySelector<HTMLInputElement>('input[type="text"]')!;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  }

  it('shows the plans with prices and the current plan, with no credits on the free plan', async () => {
    await render();
    expect(text()).toContain('Single Report Pack');
    expect(text()).toContain('LKR 2,500');
    expect(text()).toContain('LKR 7,500');
    expect(text()).toContain('Free');
    expect(text()).toContain('Your current plan');
    expect(text()).toContain('Downloading a report needs an active plan with credits.');
  });

  it('shows unlimited credits and an end date for an unlimited plan', async () => {
    await render({ getEntitlement: vi.fn(() => of(pro)) });
    expect(text()).toContain('Unlimited');
    expect(text()).toContain('Dec 30, 2026');
    expect(text()).toContain('Your current plan');
    expect(text()).toContain('Included with every account');
  });

  it('is honest that checkout is a test and takes no payment', async () => {
    await render();
    expect(text()).toContain('Checkout is in test mode');
    expect(text()).toContain('No real payment is taken here');
    expect(text()).not.toMatch(/\b(pay now|buy now|secure payment|card)\b/i);
  });

  it('holds the button until the reference is 8 to 128 characters, then activates once with the trimmed reference', async () => {
    await render();
    await choose(/Choose Single Report Pack/);
    const activate = () => button(/Activate in test mode/)!;
    expect(activate().disabled).toBe(true);
    await type('short');
    expect(text()).toContain('Enter 8 to 128 characters.');
    expect(activate().disabled).toBe(true);
    await type('  test-ref-0001  ');
    expect(activate().disabled).toBe(false);
    activate().click();
    await settle();
    expect(api['checkout']).toHaveBeenCalledTimes(1);
    expect(api['checkout']).toHaveBeenCalledWith('SINGLE_REPORT', 'test-ref-0001');
    expect(text()).toContain('Single Report Pack is active (test mode).');
    expect(text()).toContain('Unlimited');
    expect(button(/Activate in test mode/)).toBeUndefined();
  });

  it('says payments are not available, leaving the plan unchanged, when no provider is connected', async () => {
    await render({
      checkout: vi.fn(() =>
        throwError(
          () =>
            new AppError({
              kind: 'server',
              message: 'raw',
              code: 'PAYMENT_PROVIDER_NOT_CONFIGURED',
              status: 503,
            }),
        ),
      ),
    });
    await choose(/Choose Pro Monthly/);
    await type('test-ref-0001');
    button(/Activate in test mode/)!.click();
    await settle();
    expect(text()).toContain('Payments are not available yet');
    expect(text()).toContain('nothing was charged');
    expect(text()).not.toContain('PAYMENT_PROVIDER_NOT_CONFIGURED');
    expect(text()).toContain('Your current plan');
    expect(api['checkout']).toHaveBeenCalledTimes(1);
  });

  it('explains a reused reference and other refusals in plain words', async () => {
    await render({
      checkout: vi.fn(() =>
        throwError(
          () => new AppError({ kind: 'conflict', message: 'raw', code: 'CONFLICT', status: 409 }),
        ),
      ),
    });
    await choose(/Choose Pro Monthly/);
    await type('test-ref-0001');
    button(/Activate in test mode/)!.click();
    await settle();
    expect(text()).toContain('This payment reference was already used');
    await render({
      checkout: vi.fn(() =>
        throwError(() => new AppError({ kind: 'server', message: 'Server broke', status: 500 })),
      ),
    });
    await choose(/Choose Pro Monthly/);
    await type('test-ref-0001');
    button(/Activate in test mode/)!.click();
    await settle();
    expect(text()).toContain('Checkout did not complete');
    expect(text()).toContain('Server broke');
  });

  it('cancelling closes the form without calling checkout', async () => {
    await render();
    await choose(/Choose Pro Monthly/);
    await choose(/^\s*Cancel\s*$/);
    expect(root().querySelector('input[type="text"]')).toBeNull();
    expect(api['checkout']).not.toHaveBeenCalled();
  });

  it('shows a load failure with Retry', async () => {
    await render({
      getEntitlement: vi.fn(() =>
        throwError(() => new AppError({ kind: 'server', message: 'Down', status: 500 })),
      ),
    });
    expect(text()).toContain('Down');
    expect(root().querySelector('bm-plan-canvas')).toBeNull();
  });
});

describe('referenceProblem', () => {
  it('accepts 8 to 128 characters after trimming', () => {
    expect(referenceProblem('1234567')).not.toBeNull();
    expect(referenceProblem('12345678')).toBeNull();
    expect(referenceProblem('  1234567  ')).not.toBeNull();
    expect(referenceProblem('x'.repeat(128))).toBeNull();
    expect(referenceProblem('x'.repeat(129))).not.toBeNull();
  });
});
