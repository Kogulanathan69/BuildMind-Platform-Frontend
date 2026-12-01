import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRouteSnapshot, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { IconName } from '../../shared/ui/icon/icon-paths';
import { Icon } from '../../shared/ui/icon/icon';
import { BrandLogo } from '../parts/brand-logo';
import { SkipLink } from '../parts/skip-link';

/** Left-hand headline for an auth page, set as `data: { authHero }` on its route. */
export interface AuthHero {
  readonly title: string;
  readonly accent: string;
  readonly lead: string;
}

export const DEFAULT_AUTH_HERO: AuthHero = {
  title: 'Welcome',
  accent: 'Back.',
  lead: 'Sign in to continue your home planning journey with BuildMind.',
};

const FEATURES: readonly { icon: IconName; label: string }[] = [
  { icon: 'layers', label: 'AI-assisted planning' },
  { icon: 'shield', label: 'Regulation aware' },
  { icon: 'users', label: 'Architect support' },
];

function heroOf(root: ActivatedRouteSnapshot): AuthHero {
  let hero = DEFAULT_AUTH_HERO;
  for (let r: ActivatedRouteSnapshot | null = root; r; r = r.firstChild) {
    const value = r.data['authHero'] as AuthHero | undefined;
    if (value) hero = value;
  }
  return hero;
}

/**
 * Sign in, register, verify and password pages (C02–C05). Owner: F — Foundation.
 * Same palette as the public home page: the residence photograph (Pexels, see
 * docs/THREEJS-ASSET-AND-LICENSE-REGISTER.md) fills the screen, the page headline sits on the left on
 * desktop, and the form is a glass card on the right. On small screens only the card is shown.
 */
@Component({
  selector: 'bm-auth-layout',
  imports: [RouterOutlet, BrandLogo, SkipLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-h-dvh' },
  templateUrl: './auth-layout.html',
  styleUrl: './auth-layout.css',
})
export class AuthLayout {
  private readonly router = inject(Router);
  protected readonly features = FEATURES;
  protected readonly hero = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => heroOf(this.router.routerState.snapshot.root)),
    ),
    { initialValue: heroOf(this.router.routerState.snapshot.root) },
  );
}
