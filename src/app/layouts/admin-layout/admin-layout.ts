import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Badge } from '../../shared/ui/badge/badge';
import { Drawer } from '../../shared/ui/drawer/drawer';
import { Icon } from '../../shared/ui/icon/icon';
import { AccountMenu } from '../parts/account-menu';
import { BrandLogo } from '../parts/brand-logo';
import { ADMIN_NAV, NavGroup } from '../parts/nav.model';
import { SkipLink } from '../parts/skip-link';

/**
 * Portal shell for the admin and staff portals: same brand, a sidebar for operational sections
 * and a portal marker so people always know which portal they are in.
 * Owner: F — Foundation. Role and name are wired to verified claims in step 7.
 */
@Component({
  selector: 'bm-admin-layout',
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    NgTemplateOutlet,
    BrandLogo,
    SkipLink,
    AccountMenu,
    Drawer,
    Icon,
    Badge,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-h-dvh' },
  templateUrl: './admin-layout.html',
  styleUrl: './admin-layout.css',
})
export class AdminLayout {
  readonly userName = input<string | null>(null);
  /** Display label of a verified role claim (e.g. "Auditor"). Null until step 7. */
  readonly role = input<string | null>(null);
  readonly signOut = output<void>();

  /** Sidebar groups. Defaults to the admin navigation; the staff portal passes its own. */
  readonly nav = input<readonly NavGroup[]>(ADMIN_NAV);
  /** Portal name shown as a badge and used in labels ("Admin", "Staff"). */
  readonly portal = input('Admin');
  readonly homeLink = input('/admin');
  protected readonly menuOpen = signal(false);
}
