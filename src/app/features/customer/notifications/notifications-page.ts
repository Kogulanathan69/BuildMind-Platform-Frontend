import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { AppError } from '../../../core/api/app-error';
import { Button } from '../../../shared/ui/button/button';
import { FormAlert } from '../../../shared/ui/form-alert/form-alert';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { ErrorState } from '../../../shared/ui/states/error-state';
import { CustomerApi, CustomerNotification } from '../customer-api';
import { AiAgentButton } from '../assistant/ai-agent-button';

@Component({
  selector: 'bm-notifications-page',
  imports: [AiAgentButton, DatePipe, RouterLink, Button, FormAlert, Skeleton, ErrorState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './notifications-page.html',
  styleUrl: './notifications-page.css',
})
export class NotificationsPage {
  private readonly api = inject(CustomerApi);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly items = signal<readonly CustomerNotification[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<AppError | null>(null);
  protected readonly markingAll = signal(false);
  protected readonly emailEnabled = signal(false);
  protected readonly preferenceLoaded = signal(false);
  protected readonly savingPreference = signal(false);
  protected readonly preferenceError = signal<string | null>(null);
  protected readonly isUnread = (item: CustomerNotification): boolean => !item.readAtUtc;
  protected readonly unreadOnly = signal(false);
  protected readonly visibleItems = computed(() =>
    this.unreadOnly() ? this.items().filter(this.isUnread) : this.items(),
  );

  constructor() {
    queueMicrotask(() => this.load());
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .listNotifications()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          this.items.set(value.items);
          this.loading.set(false);
        },
        error: (error: AppError) => {
          this.error.set(error);
          this.loading.set(false);
        },
      });
    this.api
      .getNotificationPreferences()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          this.emailEnabled.set(value.emailEnabled);
          this.preferenceLoaded.set(true);
        },
        error: (error: AppError) => this.preferenceError.set(error.message),
      });
  }

  protected markRead(item: CustomerNotification): void {
    this.api
      .markNotificationRead(item.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () =>
          this.items.update((items) =>
            items.map((entry) =>
              entry.id === item.id ? { ...entry, readAtUtc: new Date().toISOString() } : entry,
            ),
          ),
        error: (error: AppError) => this.error.set(error),
      });
  }

  protected markAllRead(): void {
    this.markingAll.set(true);
    this.api
      .markAllNotificationsRead()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          const now = new Date().toISOString();
          this.items.update((items) =>
            items.map((item) => (item.readAtUtc ? item : { ...item, readAtUtc: now })),
          );
          this.markingAll.set(false);
        },
        error: (error: AppError) => {
          this.error.set(error);
          this.markingAll.set(false);
        },
      });
  }

  protected setEmailPreference(event: Event): void {
    const control = event.target as HTMLInputElement;
    const enabled = control.checked;
    this.savingPreference.set(true);
    this.preferenceError.set(null);
    this.api
      .updateNotificationPreferences(enabled)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          this.emailEnabled.set(value.emailEnabled);
          this.savingPreference.set(false);
        },
        error: (error: AppError) => {
          control.checked = this.emailEnabled();
          this.preferenceError.set(error.message);
          this.savingPreference.set(false);
        },
      });
  }
}
