import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AppError } from '../../core/api/app-error';
import { StaffApi, StaffListQuery } from './staff-api';
import { StaffProjectDetailPage } from './staff-project-detail-page';

describe('StaffProjectDetailPage', () => {
  const baseMock = {
    monitor: (_kind: string, q?: StaffListQuery) => {
      if (q?.page === 2) {
        return of({
          items: [
            {
              id: 'proj-page2',
              projectId: 'proj-page2',
              status: 'ACTIVE',
              detail: 'Found on page 2',
              atUtc: '2026-12-04T02:00:00Z',
            },
          ],
          page: 2,
          pageSize: 100,
          total: 101,
        });
      }
      return of({
        items: [
          {
            id: 'proj-123',
            projectId: 'proj-123',
            status: 'ACTIVE',
            detail: 'Residential plot',
            atUtc: '2026-12-04T02:00:00Z',
          },
        ],
        page: 1,
        pageSize: 100,
        total: 101,
      });
    },
    tasks: () =>
      of({
        items: [
          {
            taskId: 'task-1',
            title: 'Verify land boundary metadata',
            status: 'OPEN',
            module: 'PROJECTS',
            projectId: 'proj-123',
            assignedTo: 'u-staff-1',
            createdBy: 'u-admin-1',
            version: 1,
            createdAtUtc: '2026-12-04T02:00:00Z',
            updatedAtUtc: '2026-12-04T02:00:00Z',
          },
        ],
        page: 1,
        pageSize: 100,
        total: 1,
      }),
    proposals: () => of({ items: [], page: 1, pageSize: 100, total: 0 }),
  };

  it('renders permitted project metadata and related staff tasks', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: StaffApi, useValue: baseMock }],
    });
    const f = TestBed.createComponent(StaffProjectDetailPage);
    f.componentRef.setInput('id', 'proj-123');
    await f.whenStable();
    const text = (f.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Project proj-123');
    expect(text).toContain('Residential plot');
    expect(text).toContain('Verify land boundary metadata');
  });

  it('paginates beyond page 1 to locate projects on subsequent pages', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: StaffApi, useValue: baseMock }],
    });
    const f = TestBed.createComponent(StaffProjectDetailPage);
    f.componentRef.setInput('id', 'proj-page2');
    await f.whenStable();
    const text = (f.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Project proj-page2');
    expect(text).toContain('Found on page 2');
  });

  it('renders truthful empty state when project is absent across all pages', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: StaffApi, useValue: baseMock }],
    });
    const f = TestBed.createComponent(StaffProjectDetailPage);
    f.componentRef.setInput('id', 'proj-unknown');
    await f.whenStable();
    const text = (f.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Project not found in your permitted scope');
  });

  it('surfaces tasks API failure truthfully instead of showing an empty task list', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: StaffApi,
          useValue: {
            ...baseMock,
            tasks: () =>
              throwError(
                () => new AppError({ kind: 'server', message: 'Task service unavailable' }),
              ),
          },
        },
      ],
    });
    const f = TestBed.createComponent(StaffProjectDetailPage);
    f.componentRef.setInput('id', 'proj-123');
    await f.whenStable();
    const text = (f.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Task service unavailable');
    expect(text).not.toContain('No staff tasks are currently assigned');
  });

  it('surfaces proposals API failure truthfully instead of showing empty proposals', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: StaffApi,
          useValue: {
            ...baseMock,
            proposals: () =>
              throwError(
                () => new AppError({ kind: 'server', message: 'Proposal service unavailable' }),
              ),
          },
        },
      ],
    });
    const f = TestBed.createComponent(StaffProjectDetailPage);
    f.componentRef.setInput('id', 'proj-123');
    await f.whenStable();
    const text = (f.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Proposal service unavailable');
    expect(text).not.toContain('No governance proposals reference this project');
  });

  it('surfaces permission-denied error state when project monitoring returns 403', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: StaffApi,
          useValue: {
            ...baseMock,
            monitor: () =>
              throwError(
                () => new AppError({ kind: 'forbidden', message: 'PROJECTS module required' }),
              ),
          },
        },
      ],
    });
    const f = TestBed.createComponent(StaffProjectDetailPage);
    f.componentRef.setInput('id', 'proj-123');
    await f.whenStable();
    const text = (f.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('PROJECTS module required');
  });
});
