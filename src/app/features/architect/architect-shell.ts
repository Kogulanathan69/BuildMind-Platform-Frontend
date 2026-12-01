import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { take } from 'rxjs';
import { AUTH_API } from '../../core/auth/auth-api';
import { BrandLogo } from '../../layouts/parts/brand-logo';
import { SkipLink } from '../../layouts/parts/skip-link';
import { Button } from '../../shared/ui/button/button';

@Component({
  selector: 'bm-architect-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, BrandLogo, SkipLink, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './architect-shell.html',
  styleUrl: './architect-shell.css',
})
export class ArchitectShell {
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
