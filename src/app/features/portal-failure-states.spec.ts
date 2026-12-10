import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AppError } from '../core/api/app-error';
import { AdminApi } from './admin/admin-api';
import { AdminDashboardPage } from './admin/dashboard-page';
import { V3Api } from './customer/plans/v3/v3-api';
import { ArchitectApi } from './architect/architect-api';
import { ArchitectDashboardPage } from './architect/dashboard-page';
import { ArchitectRequestPage } from './architect/request-page';
import { ArchitectRequestsPage } from './architect/requests-page';
import { StaffApi } from './staff/staff-api';
import { StaffDashboardPage } from './staff/staff-dashboard-page';

const denied = new AppError({
  kind: 'forbidden',
  status: 403,
  message: 'Your account is not authorized for this workspace.',
});

describe('privileged portal load failures', () => {
  it('replaces the architect loading message with the safe API error', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ArchitectApi, useValue: { dashboard: () => throwError(() => denied) } },
        { provide: V3Api, useValue: { assignedReviews: () => throwError(() => denied) } },
      ],
    });
    const fixture = TestBed.createComponent(ArchitectDashboardPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Access denied');
    expect(fixture.nativeElement.textContent).toContain(denied.message);
    expect(fixture.nativeElement.textContent).not.toContain(
      'Loading verified professional profile',
    );
  });

  it('shows an error when the architect request queue cannot load', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ArchitectApi, useValue: { requests: () => throwError(() => denied) } },
      ],
    });
    const fixture = TestBed.createComponent(ArchitectRequestsPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Access denied');
    expect(fixture.nativeElement.textContent).toContain(denied.message);
    expect(fixture.nativeElement.textContent).not.toContain('No active review requests.');
  });

  it('replaces a missing architect consent record with the safe API error', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ArchitectApi, useValue: { request: () => throwError(() => denied) } },
      ],
    });
    const fixture = TestBed.createComponent(ArchitectRequestPage);
    fixture.componentRef.setInput('requestId', 'request-1');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Access denied');
    expect(fixture.nativeElement.textContent).toContain(denied.message);
    expect(fixture.nativeElement.textContent).not.toContain('Loading consent record');
  });

  it('shows an error instead of a blank staff workspace', async () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: StaffApi,
          useValue: {
            dashboard: () => throwError(() => denied),
            tasks: () => of([]),
            proposals: () => of([]),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(StaffDashboardPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Access denied');
    expect(fixture.nativeElement.textContent).toContain(denied.message);
  });

  it('shows an error instead of a blank admin workspace', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: AdminApi,
          useValue: {
            dashboard: () => throwError(() => denied),
            modules: () => of({ roles: [], modules: [] }),
            systemDependencies: () => throwError(() => denied),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(AdminDashboardPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Access denied');
    expect(fixture.nativeElement.textContent).toContain(denied.message);
  });
});
