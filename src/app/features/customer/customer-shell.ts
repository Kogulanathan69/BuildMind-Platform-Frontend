import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { EMPTY, catchError, filter, forkJoin, map, merge, of, startWith, switchMap } from 'rxjs';
import { AUTH_API } from '../../core/auth/auth-api';
import { SessionStore } from '../../core/auth/session.store';
import {
  CustomerLayout,
  StudioProjectContext,
  planIdFromUrl,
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
  private readonly activePlans = new Map<string, string>();
  private readonly auth = inject(AUTH_API);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly api = inject(CustomerApi);

  constructor() {
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        startWith(null),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        const pid = projectIdFromUrl(this.router.url);
        const planId = planIdFromUrl(this.router.url);
        if (pid && planId) {
          this.activePlans.set(pid, planId);
          this.project.update((cur) =>
            cur && cur.id === pid ? { ...cur, activePlanId: planId } : cur,
          );
        }
      });

    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        map(() => projectIdFromUrl(this.router.url)),
        startWith(projectIdFromUrl(this.router.url)),
        // Not distinct: the lifecycle changes as the customer works inside one project (generate,
        // confirm, report), so the sidebar ticks are re-read on every navigation.
        switchMap((id) =>
          id
            ? forkJoin({
                project: this.api.getProject(id).pipe(catchError(() => of(null))),
                lifecycle: this.api.getProjectLifecycle(id).pipe(catchError(() => of(null))),
              }).pipe(
                map(({ project, lifecycle }) => {
                  const has = (code: string) =>
                    !!lifecycle?.milestones.some((m) => m.code === code && m.satisfied);
                  return {
                    id,
                    name: project?.name ?? null,
                    location: project?.locationReference ?? null,
                    activePlanId: this.activePlans.get(id) ?? null,
                    completed: {
                      overview: !!project,
                      land: has('LAND_CONFIRMED'),
                      requirements: has('REQUIREMENTS_COMPLETED'),
                      generation: has('PLAN_GENERATED'),
                      studio: has('PLAN_CONFIRMED'),
                      reports: has('REPORT_READY'),
                    },
                  };
                }),
              )
            : of(null),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((context) => this.project.set(context));
    // The badge follows the customer: re-read on every navigation and after notifications are read.
    merge(
      this.router.events.pipe(filter((e) => e instanceof NavigationEnd)),
      this.api.notificationsChanged ?? EMPTY,
    )
      .pipe(
        startWith(null),
        switchMap(() =>
          this.api.unreadNotifications().pipe(
            map((count): number | null => count),
            catchError(() => of(null)),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((count) => this.unread.set(count));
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
