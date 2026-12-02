import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { catchError, distinctUntilChanged, filter, map, of, startWith, switchMap } from 'rxjs';
import { AUTH_API } from '../../core/auth/auth-api';
import { SessionStore } from '../../core/auth/session.store';
import {
  CustomerLayout,
  StudioProjectContext,
  projectIdFromUrl,
} from '../../layouts/customer-layout/customer-layout';
import { CustomerApi } from './customer-api';
import { AssistantStore } from './assistant/assistant-store';
import { AssistantWidget } from './assistant/assistant-widget';

@Component({
  selector: 'bm-customer-shell',
  imports: [CustomerLayout, AssistantWidget],
  // One assistant conversation per signed-in shell; it is discarded with the shell.
  providers: [AssistantStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './customer-shell.html',
  styleUrl: './customer-shell.css',
})
export class CustomerShell {
  protected readonly session = inject(SessionStore);
  protected readonly unread = signal<number | null>(null);
  /** Name and location of the open project for the studio sidebar (display only). */
  protected readonly project = signal<StudioProjectContext | null>(null);
  private readonly auth = inject(AUTH_API);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly api = inject(CustomerApi);

  constructor() {
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        map(() => projectIdFromUrl(this.router.url)),
        startWith(projectIdFromUrl(this.router.url)),
        distinctUntilChanged(),
        switchMap((id) =>
          id
            ? this.api.getProject(id).pipe(
                map((p) => ({ id, name: p.name, location: p.locationReference })),
                catchError(() => of({ id, name: null, location: null })),
              )
            : of(null),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((context) => this.project.set(context));
    this.api
      .unreadNotifications()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (count) => this.unread.set(count), error: () => this.unread.set(null) });
  }

  private readonly assistant = inject(AssistantStore);

  protected signOut(): void {
    // Forget the conversation before the session ends.
    this.assistant.reset();
    this.auth
      .signOut()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => void this.router.navigate(['/auth/sign-in']),
        error: () => void this.router.navigate(['/auth/sign-in']),
      });
  }
}
