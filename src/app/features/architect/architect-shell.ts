import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { take } from 'rxjs';
import { AUTH_API } from '../../core/auth/auth-api';
import { SessionStore } from '../../core/auth/session.store';
import { AdminLayout } from '../../layouts/admin-layout/admin-layout';
import { NavGroup } from '../../layouts/parts/nav.model';

@Component({
  selector: 'bm-architect-shell',
  imports: [AdminLayout],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './architect-shell.html',
  styleUrl: './architect-shell.css',
})
export class ArchitectShell {
  protected readonly session = inject(SessionStore);
  protected readonly nav: readonly NavGroup[] = [
    {
      label: 'Architect portal',
      items: [
        { label: 'Dashboard', link: '/architect', icon: 'grid', exact: true },
        { label: 'Review requests', link: '/architect/requests', icon: 'file-text' },
        { label: 'Plan revision reviews', link: '/architect/plan-reviews', icon: 'layers' },
      ],
    },
  ];
  private readonly auth = inject(AUTH_API);
  private readonly router = inject(Router);
  protected signOut() {
    this.auth
      .signOut()
      .pipe(take(1))
      .subscribe({
        next: () => void this.router.navigate(['/auth/sign-in']),
        error: () => void this.router.navigate(['/auth/sign-in']),
      });
  }
}
