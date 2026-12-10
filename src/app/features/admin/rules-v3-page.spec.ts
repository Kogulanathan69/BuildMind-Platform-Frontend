import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AppError } from '../../core/api/app-error';
import { RegulationApi } from './regulation-api';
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
        {
          provide: RegulationApi,
          useValue: { documents: () => of({ synthetic: true, documents: [] }) },
        },
      ],
    });
    const fixture = TestBed.createComponent(AdminRulesV3Page);
    return fixture;
  }
  interface Hooks {
    register(payload: Record<string, unknown>): Promise<void>;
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

  it('passes a structured payload straight to the backend check', async () => {
    const sent: unknown[] = [];
    const fixture = render({
      register: (payload: unknown) => {
        sent.push(payload);
        return of({ id: 'new', publication: 'UNPUBLISHED' });
      },
    });
    await (fixture.componentInstance as unknown as Hooks).register({ ruleId: 'SYN-X', version: 2 });
    fixture.detectChanges();
    expect(sent).toEqual([{ ruleId: 'SYN-X', version: 2 }]);
    expect(fixture.nativeElement.textContent).toContain('A second administrator must publish it');
  });
});
