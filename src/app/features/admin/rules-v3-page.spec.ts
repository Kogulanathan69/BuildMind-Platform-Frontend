import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AppError } from '../../core/api/app-error';
import { RuleV3Api } from './rule-v3-api';
import { AdminRulesV3Page } from './rules-v3-page';

const rule = {
  id: 'r',
  ruleId: 'SYN-SETBACK_FRONT',
  version: 1,
  category: 'SETBACK_FRONT',
  payloadSha256: 'c'.repeat(64),
  synthetic: true,
  publication: 'UNPUBLISHED' as const,
  effectiveFrom: '2020-01-01',
  effectiveTo: null,
  declaredReviewerId: 'synthetic-reviewer',
  declaredReviewedOn: '2026-01-01',
  createdBy: 'a1',
  createdAtUtc: '',
  events: [],
};

describe('AdminRulesV3Page', () => {
  function render(api: Partial<Record<keyof RuleV3Api, unknown>>) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: RuleV3Api, useValue: { list: () => of([rule]), ...api } },
      ],
    });
    const fixture = TestBed.createComponent(AdminRulesV3Page);
    return fixture;
  }
  interface Hooks {
    payload: { set(v: string): void };
    register(): Promise<void>;
    setPublication(r: typeof rule, p: boolean): Promise<void>;
  }

  it('labels synthetic rules and shows the reviewer only as declared', async () => {
    const fixture = render({});
    await new Promise((r) => setTimeout(r));
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('SYNTHETIC (test only)');
    expect(text).toContain('as declared in the payload');
    expect(text).toContain('requires a second administrator');
  });

  it('explains the two-person rule when the registering administrator tries to publish', async () => {
    const fixture = render({
      setPublication: () =>
        throwError(
          () =>
            new AppError({
              kind: 'conflict',
              status: 409,
              code: 'SECOND_ADMINISTRATOR_REQUIRED',
              message: 'x',
            }),
        ),
    });
    await (fixture.componentInstance as unknown as Hooks).setPublication(rule, true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('a different administrator must publish');
  });

  it('rejects invalid JSON locally without calling the API', async () => {
    let called = false;
    const fixture = render({
      register: () => {
        called = true;
        return of({});
      },
    });
    const s = fixture.componentInstance as unknown as Hooks;
    s.payload.set('{not json');
    await s.register();
    fixture.detectChanges();
    expect(called).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('not valid JSON');
  });
});
