import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { SessionStore } from '../../core/auth/session.store';
import { Drawer } from '../../shared/ui/drawer/drawer';
import { Icon } from '../../shared/ui/icon/icon';
import { BrandLogo } from '../parts/brand-logo';
import { PUBLIC_NAV } from '../parts/nav.model';
import { SkipLink } from '../parts/skip-link';

/**
 * Public website shell (Home, About, Contact, legal pages). Owner: F — Foundation.
 * Uses the scoped editorial marketing theme (mk-*). Authenticated portals keep the navy/gold theme.
 */
@Component({
  selector: 'bm-public-layout',
  imports: [RouterOutlet, RouterLink, BrandLogo, SkipLink, Drawer, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-h-dvh flex-col bg-mk-paper text-mk-ink' },
  templateUrl: './public-layout.html',
  styleUrl: './public-layout.css',
})
export class PublicLayout {
  protected readonly nav = PUBLIC_NAV;
  /** A signed-in visitor is offered their workspace, not another sign-in. */
  protected readonly signedIn = inject(SessionStore).isAuthenticated;
  protected readonly menuOpen = signal(false);
}
