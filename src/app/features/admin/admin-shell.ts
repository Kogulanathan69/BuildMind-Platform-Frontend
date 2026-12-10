import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { take } from 'rxjs';
import { AUTH_API } from '../../core/auth/auth-api';
import { SessionStore } from '../../core/auth/session.store';
import { AdminLayout } from '../../layouts/admin-layout/admin-layout';
import { NavItem } from '../../layouts/parts/nav.model';

/** Admin portal shell: the sidebar layout plus sign-out. Access is decided by `roleGuard('ADMIN')`. */
@Component({
  selector: 'bm-admin-shell',
  imports: [AdminLayout],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-shell.html',
  styleUrl: './admin-shell.css',
})
export class AdminShell {
  /** Shown as a badge in the layout; bound as an input so it is not a DOM `role` attribute. */
  protected readonly roleLabel = 'Admin';
  protected readonly accountItems: readonly NavItem[] = [
    { label: 'Profile and security', link: '/admin/profile', icon: 'user' },
    { label: 'Notifications', link: '/admin/notifications', icon: 'bell' },
  ];
  protected readonly session = inject(SessionStore);
  private readonly auth = inject(AUTH_API);
  private readonly router = inject(Router);

  protected signOut(): void {
    const toSignIn = () => void this.router.navigate(['/auth/sign-in']);
    this.auth.signOut().pipe(take(1)).subscribe({ next: toSignIn, error: toSignIn });
  }
}
