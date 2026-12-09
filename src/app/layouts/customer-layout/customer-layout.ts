import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { Button } from '../../shared/ui/button/button';
import { Drawer } from '../../shared/ui/drawer/drawer';
import { Icon } from '../../shared/ui/icon/icon';
import { AccountMenu } from '../parts/account-menu';
import { BrandLogo } from '../parts/brand-logo';
import {
  CUSTOMER_ACCOUNT_NAV,
  CUSTOMER_NAV,
  CUSTOMER_PRIMARY_ACTION,
  CUSTOMER_PROJECT_NAV,
  CUSTOMER_PROJECT_TOOLS_NAV,
} from '../parts/nav.model';
import { SkipLink } from '../parts/skip-link';

/** The open project, shown at the top of the project menu. */
export interface StudioProjectContext {
  readonly id: string;
  readonly name: string | null;
  readonly location: string | null;
  /** Currently active plan ID for this project (when opened/selected), used by Step 05 Design Studio. */
  readonly activePlanId?: string | null;
  /** Real completion flags derived from ProjectLifecycle (never hardcoded). */
  readonly completed?: Readonly<
    Partial<
      Record<'overview' | 'land' | 'requirements' | 'generation' | 'studio' | 'reports', boolean>
    >
  >;
}

/** Whether the customer left Project Tools open. It starts collapsed. */
const TOOLS_OPEN_KEY = 'buildmind.projectToolsOpen';

function readToolsOpen(): boolean {
  try {
    return localStorage.getItem(TOOLS_OPEN_KEY) === '1';
  } catch {
    return false;
  }
}

/** `/app/projects/:id/...` → `:id`; anything else → null. */
export function projectIdFromUrl(url: string): string | null {
  const match = /^\/app\/projects\/([^/?#]+)/.exec(url);
  return match?.[1] ?? null;
}

/** `/app/projects/:id/plans/:planId` → `:planId`; anything else → null. */
export function planIdFromUrl(url: string): string | null {
  const match = /^\/app\/projects\/[^/?#]+\/plans\/([^/?#]+)/.exec(url);
  return match?.[1] ?? null;
}

/**
 * Signed-in customer studio shell (C06 onward). Owner: F — Foundation.
 * Same palette as the public home page. Desktop: header + sidebar; the sidebar switches to the
 * project menu while a project is open. Small screens: the same menus in a drawer.
 */
@Component({
  selector: 'bm-customer-layout',
  imports: [
    NgTemplateOutlet,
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
  host: { class: 'block' },
  templateUrl: './customer-layout.html',
  styleUrls: ['./customer-layout.css', '../parts/workspace-images.css'],
  // The workspace photography selectors reach into the page components, so they cannot be emulated.
  encapsulation: ViewEncapsulation.None,
})
export class CustomerLayout {
  readonly userName = input<string | null>(null);
  readonly notificationCount = input<number | null>(null);
  /** Name and location of the open project, when the shell has loaded them. */
  readonly project = input<StudioProjectContext | null>(null);
  readonly signOut = output<void>();

  private readonly router = inject(Router);
  protected readonly nav = CUSTOMER_NAV;
  protected readonly projectNav = CUSTOMER_PROJECT_NAV;
  protected readonly projectToolsNav = CUSTOMER_PROJECT_TOOLS_NAV;
  protected readonly primary = CUSTOMER_PRIMARY_ACTION;
  protected readonly accountNav = CUSTOMER_ACCOUNT_NAV;
  protected readonly menuOpen = signal(false);
  protected readonly toolsOpen = signal(readToolsOpen());

  protected toggleTools(): void {
    const open = !this.toolsOpen();
    this.toolsOpen.set(open);
    try {
      localStorage.setItem(TOOLS_OPEN_KEY, open ? '1' : '0');
    } catch {
      // Without storage the choice lasts until the page is reloaded.
    }
  }

  protected isStepDone(
    key?: 'overview' | 'land' | 'requirements' | 'generation' | 'studio' | 'reports',
  ): boolean {
    if (!key) return false;
    return !!this.projectName()?.completed?.[key];
  }

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );
  /** The project whose menu the sidebar shows, from the URL. */
  protected readonly projectId = computed(() => projectIdFromUrl(this.url()));
  protected readonly projectName = computed(() => {
    const p = this.project();
    return p && p.id === this.projectId() ? p : null;
  });

  protected projectLink(segment: string): string[] {
    const id = this.projectId() ?? '';
    if (segment === 'manual-plan') {
      const planId = this.projectName()?.activePlanId;
      if (planId) return ['/app/projects', id, 'plans', planId];
    }
    return segment ? ['/app/projects', id, segment] : ['/app/projects', id];
  }

  protected notificationLabel(): string {
    const n = this.notificationCount() ?? 0;
    return n > 0 ? `Notifications, ${n} unread` : 'Notifications';
  }
}
