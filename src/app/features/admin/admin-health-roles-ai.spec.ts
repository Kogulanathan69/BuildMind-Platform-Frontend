import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AppError } from '../../core/api/app-error';
import { AdminApi } from './admin-api';
import { AdminAiMonitoringPage } from './ai-monitoring-page';
import { AdminRolesPage } from './roles-page';
import { AdminSystemHealthPage } from './system-health-page';

describe('Admin operational pages (System Health, Roles, AI Monitoring)', () => {
  const mockApi = {
    systemDependencies: () =>
      of({
        status: 'Degraded',
        totalDurationMs: 21.1,
        checks: [
          { name: 'mysql', status: 'Healthy', description: 'reachable', durationMs: 7.2 },
          { name: 'python', status: 'Healthy', description: 'reachable', durationMs: 16.3 },
          { name: 'rag', status: 'Degraded', description: 'unavailable', durationMs: 18.6 },
        ],
      }),
    aiProviders: () =>
      of({
        assistant: {
          name: 'assistant',
          enabled: true,
          reachable: true,
          status: 'REACHABLE',
          model: 'test-model',
        },
        voice: {
          name: 'voice',
          enabled: false,
          reachable: null,
          status: 'NOT_CONFIGURED',
          model: null,
        },
        fallback: 'DETERMINISTIC_RULES',
      }),
    systemWorkers: () =>
      of({
        observedAtUtc: '2026-12-04T04:43:25Z',
        items: [
          {
            worker: 'generation-worker',
            lastSuccessUtc: '2026-12-04T02:28:43Z',
            lastFailureUtc: null,
            lastFailureType: null,
            successes: 2,
            failures: 0,
            healthy: true,
          },
        ],
      }),
    verifyAudit: () => of({ intact: true, eventsChecked: 42 }),
    modules: () =>
      of({
        roles: ['ADMIN', 'ARCHITECT', 'STAFF'] as const,
        modules: ['PROJECTS', 'REGULATORY_CONSTRAINTS', 'REPORTS'] as const,
      }),
    dashboard: () =>
      of({
        customers: 5,
        staff: 1,
        admins: 2,
        projects: 15,
        openTasks: 0,
        pendingProposals: 0,
        auditEvents: 42,
      }),
    staff: () =>
      of({
        items: [
          {
            userId: 'u-staff-1',
            email: 'staff@example.invalid',
            fullName: 'Staff One',
            isActive: true,
            roles: ['STAFF'],
            modules: ['PROJECTS'],
            createdAtUtc: '2026-12-04T00:00:00Z',
          },
        ],
        page: 1,
        pageSize: 50,
        total: 1,
      }),
    monitor: () =>
      of({
        items: [
          {
            id: 'job-1',
            projectId: 'proj-1',
            status: 'Succeeded',
            detail: 'SUCCESS',
            atUtc: '2026-12-04T02:28:42Z',
          },
          {
            id: 'job-2',
            projectId: 'proj-2',
            status: 'Failed',
            detail: 'NEEDS_REVIEW',
            atUtc: '2026-12-04T02:20:08Z',
          },
        ],
        page: 1,
        pageSize: 50,
        total: 2,
      }),
  };

  it('renders AdminSystemHealthPage with live dependency, worker, and audit integrity data', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AdminApi, useValue: mockApi }],
    });
    const f = TestBed.createComponent(AdminSystemHealthPage);
    await f.whenStable();
    const text = (f.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('System health');
    expect(text).toContain('mysql');
    expect(text).toContain('generation-worker');
    expect(text).toContain('42 audit events');
  });

  it('renders AdminRolesPage with live roles, modules, and staff assignments', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AdminApi, useValue: mockApi }],
    });
    const f = TestBed.createComponent(AdminRolesPage);
    await f.whenStable();
    const text = (f.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Roles & permissions');
    expect(text).toContain('Regulatory constraints');
    expect(text).toContain('Staff One');
    const matrix = (f.nativeElement as HTMLElement).querySelector(
      '[data-testid=permission-matrix]',
    );
    // one column per registered module, with a readable name; the granted one is ticked
    expect(matrix?.querySelectorAll('thead th').length).toBe(2 + 3 + 1);
    expect(matrix?.textContent).toContain('Regulatory constraints');
    expect(matrix?.textContent).toContain('Granted');
    expect(matrix?.textContent).toContain('Not granted');
  });

  it('renders AdminAiMonitoringPage with live jobs and truthful RAG ON HOLD status', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AdminApi, useValue: mockApi }],
    });
    const f = TestBed.createComponent(AdminAiMonitoringPage);
    await f.whenStable();
    const text = (f.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('AI & RAG monitoring');
    expect(text).toContain('job-1');
    expect(text).toContain('STEP 8B / G06');
    expect(text).toContain('Reachable · test-model');
    expect(text).toContain('Deterministic rules');
    expect(text).not.toContain('Paid AI providers remain disabled');
  });

  it('shows truthful error state when system health probe fails', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: AdminApi,
          useValue: {
            ...mockApi,
            systemDependencies: () =>
              throwError(() => new AppError({ kind: 'server', message: 'Probe unavailable' })),
          },
        },
      ],
    });
    const f = TestBed.createComponent(AdminSystemHealthPage);
    await f.whenStable();
    const text = (f.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Probe unavailable');
  });
});
