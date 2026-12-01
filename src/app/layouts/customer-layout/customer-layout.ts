import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Button } from '../../shared/ui/button/button';
import { Drawer } from '../../shared/ui/drawer/drawer';
import { Icon } from '../../shared/ui/icon/icon';
import { AccountMenu } from '../parts/account-menu';
import { BrandLogo } from '../parts/brand-logo';
import { CUSTOMER_ACCOUNT_NAV, CUSTOMER_NAV, CUSTOMER_PRIMARY_ACTION } from '../parts/nav.model';
import { SkipLink } from '../parts/skip-link';

/**
 * Signed-in customer shell (C06 onward): top navigation as in the reference screens.
 * Owner: F — Foundation. User name and notification count are wired to the session in step 7.
 */
@Component({
  selector: 'bm-customer-layout',
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    BrandLogo,
    SkipLink,
    AccountMenu,
    Drawer,
    Icon,
    Button,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-h-dvh flex-col' },
  templateUrl: './customer-layout.html',
  styleUrl: './customer-layout.css',
})
export class CustomerLayout {
  readonly userName = input<string | null>(null);
  readonly notificationCount = input<number | null>(null);
  readonly signOut = output<void>();

  protected readonly nav = CUSTOMER_NAV;
  protected readonly primary = CUSTOMER_PRIMARY_ACTION;
  protected readonly accountNav = CUSTOMER_ACCOUNT_NAV;
  protected readonly menuOpen = signal(false);

  protected notificationLabel(): string {
    const n = this.notificationCount() ?? 0;
    return n > 0 ? `Notifications, ${n} unread` : 'Notifications';
  }
}
