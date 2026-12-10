import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { take } from 'rxjs';
import { AccessService } from '../../core/auth/access.service';
import { AUTH_API } from '../../core/auth/auth-api';
import { SessionStore } from '../../core/auth/session.store';
import { AdminLayout } from '../../layouts/admin-layout/admin-layout';
import { buildStaffNav, NavItem } from '../../layouts/parts/nav.model';

/**
 * Staff portal shell. The sidebar lists only the modules the staff member holds (from
 * `GET /users/me/access`); the area itself is guarded by `roleGuard('STAFF')` and the server decides
 * every request.
 */
@Component({
  selector: 'bm-staff-shell',
  imports: [AdminLayout],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './staff-shell.html',
  styleUrl: './staff-shell.css',
})
export class StaffShell {
  protected readonly session = inject(SessionStore);
  private readonly access = inject(AccessService);
  private readonly auth = inject(AUTH_API);
  private readonly router = inject(Router);

  /** Bound as an input so it is not a DOM `role` attribute. */
  protected readonly roleLabel = 'Staff';
  protected readonly accountItems: readonly NavItem[] = [
    { label: 'Profile and security', link: '/staff/profile', icon: 'user' },
    { label: 'Notifications', link: '/staff/notifications', icon: 'bell' },
  ];
  protected readonly nav = computed(() => buildStaffNav(this.access.modules()));

  protected signOut(): void {
    const toSignIn = () => void this.router.navigate(['/auth/sign-in']);
    this.auth.signOut().pipe(take(1)).subscribe({ next: toSignIn, error: toSignIn });
  }
}
