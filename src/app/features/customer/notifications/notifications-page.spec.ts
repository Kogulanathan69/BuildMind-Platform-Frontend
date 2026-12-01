import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { CustomerApi } from '../customer-api';
import { NotificationsPage } from './notifications-page';

describe('NotificationsPage', () => {
  it('loads notifications and marks an unread item through the verified endpoint', async () => {
    const api = {
      listNotifications: vi.fn(() =>
        of({
          items: [
            {
              id: 'n1',
              title: 'Survey ready',
              body: 'Review evidence.',
              kind: 'Survey',
              link: '/app/projects/p1/survey/s1',
              readAtUtc: null,
              createdAtUtc: '2026-11-29T00:00:00Z',
            },
          ],
          page: 1,
          pageSize: 20,
          total: 1,
        }),
      ),
      getNotificationPreferences: vi.fn(() => of({ emailEnabled: true })),
      markNotificationRead: vi.fn(() => of(undefined)),
      markAllNotificationsRead: vi.fn(() => of(1)),
      updateNotificationPreferences: vi.fn(() => of({ emailEnabled: true })),
    };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: CustomerApi, useValue: api }],
    });
    const fixture = TestBed.createComponent(NotificationsPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Survey ready');
    const button = [...fixture.nativeElement.querySelectorAll('button')].find(
      (element: HTMLButtonElement) => element.textContent?.trim() === 'Mark read',
    ) as HTMLButtonElement;
    button.click();
    expect(api.markNotificationRead).toHaveBeenCalledWith('n1');
  });
});
