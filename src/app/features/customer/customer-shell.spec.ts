import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AUTH_API } from '../../core/auth/auth-api';
import { CustomerApi } from './customer-api';
import { CustomerShell } from './customer-shell';
import { AssistantStore } from './assistant/assistant-store';
import { AssistantWidget } from './assistant/assistant-widget';

@Component({ template: '', selector: 'bm-stub-page' })
class StubPage {}

@Component({ template: '', selector: 'bm-assistant-widget' })
class StubWidget {}

const lifecycle = (satisfied: string[]) => ({
  projectId: 'p1',
  stage: 'DRAFT',
  milestones: ['LAND_CONFIRMED', 'PLAN_GENERATED', 'PLAN_CONFIRMED', 'REPORT_READY'].map(
    (code) => ({
      code,
      required: true,
      satisfied: satisfied.includes(code),
    }),
  ),
  nextActions: [],
  stale: { staleGenerationJobs: 0, stalePlans: 0, staleReports: 0, supersededConfirmations: 0 },
});

describe('CustomerShell project progress', () => {
  it('re-reads progress when the customer moves inside one project, so the sidebar ticks stay current', async () => {
    let done: string[] = ['LAND_CONFIRMED'];
    const getProjectLifecycle = vi.fn(() => of(lifecycle(done)));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'app/projects/:id/:step', component: StubPage }]),
        { provide: AUTH_API, useValue: { signOut: () => of(undefined) } },
        {
          provide: CustomerApi,
          useValue: {
            getProject: () => of({ name: 'Home', locationReference: 'Jaffna' }),
            getProjectLifecycle,
            unreadNotifications: () => of(0),
          },
        },
      ],
    });
    TestBed.overrideComponent(CustomerShell, {
      remove: { imports: [AssistantWidget], providers: [AssistantStore] },
      add: {
        imports: [StubWidget],
        providers: [{ provide: AssistantStore, useValue: { reset: () => undefined } }],
      },
    });
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/app/projects/p1/generation');
    const fixture = TestBed.createComponent(CustomerShell);
    fixture.detectChanges();
    await fixture.whenStable();
    const project = () =>
      (
        fixture.componentInstance as unknown as {
          project(): { completed?: Record<string, boolean> } | null;
        }
      ).project();
    expect(project()?.completed?.['generation']).toBe(false);
    expect(project()?.completed?.['studio']).toBe(false);

    done = ['LAND_CONFIRMED', 'PLAN_GENERATED', 'PLAN_CONFIRMED'];
    await router.navigateByUrl('/app/projects/p1/reports');
    await fixture.whenStable();

    expect(getProjectLifecycle).toHaveBeenCalledTimes(2);
    expect(project()?.completed?.['generation']).toBe(true);
    expect(project()?.completed?.['studio']).toBe(true);
    expect(project()?.completed?.['reports']).toBe(false);
  });

  it('refreshes the unread badge when notifications are read and when the customer navigates', async () => {
    let unread = 2;
    const changed = new Subject<void>();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'app/:page', component: StubPage }]),
        { provide: AUTH_API, useValue: { signOut: () => of(undefined) } },
        {
          provide: CustomerApi,
          useValue: { unreadNotifications: () => of(unread), notificationsChanged: changed },
        },
      ],
    });
    TestBed.overrideComponent(CustomerShell, {
      remove: { imports: [AssistantWidget], providers: [AssistantStore] },
      add: {
        imports: [StubWidget],
        providers: [{ provide: AssistantStore, useValue: { reset: () => undefined } }],
      },
    });
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/app/notifications');
    const fixture = TestBed.createComponent(CustomerShell);
    fixture.detectChanges();
    await fixture.whenStable();
    const badge = () =>
      (fixture.componentInstance as unknown as { unread(): number | null }).unread();
    expect(badge()).toBe(2);

    unread = 1;
    changed.next();
    expect(badge()).toBe(1);

    unread = 0;
    await router.navigateByUrl('/app/dashboard');
    expect(badge()).toBe(0);
  });
});
