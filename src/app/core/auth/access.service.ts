import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import * as z from 'zod/mini';
import { ApiClient } from '../api/api-client';
import { AUTH_CONTRACTS } from './auth.contracts';
import { SessionStore } from './session.store';

/** Landing areas issued by `GET /api/v1/users/me/access` (precedence ADMIN, STAFF, ARCHITECT, CUSTOMER). */
export type HomeArea = 'ADMIN' | 'STAFF' | 'ARCHITECT' | 'CUSTOMER';

const accessSchema = z.object({
  userId: z.string(),
  roles: z.array(z.string()),
  modules: z.array(z.string()),
  mustChangePassword: z.boolean(),
  homeArea: z.enum(['ADMIN', 'STAFF', 'ARCHITECT', 'CUSTOMER']),
});

export type AccessProfile = z.infer<typeof accessSchema>;

export const CHANGE_PASSWORD_URL = '/auth/change-password';

const HOME_PATHS: Readonly<Record<HomeArea, string>> = {
  ADMIN: '/admin',
  STAFF: '/staff',
  ARCHITECT: '/architect',
  CUSTOMER: '/app/dashboard',
};

export const homePathFor = (area: HomeArea): string => HOME_PATHS[area];

/** Which area a URL belongs to, or null for shared pages (home, about, ...). */
export function areaOfUrl(url: string): HomeArea | null {
  const first = url.split(/[?#]/)[0]?.split('/')[1] ?? '';
  switch (first) {
    case 'admin':
      return 'ADMIN';
    case 'staff':
      return 'STAFF';
    case 'architect':
      return 'ARCHITECT';
    case 'app':
      return 'CUSTOMER';
    default:
      return null;
  }
}

/** Whether a profile may use an area. Customer pages are open to any signed-in user. */
export function profileCan(profile: AccessProfile | null, area: HomeArea): boolean {
  if (!profile) return false;
  return area === 'CUSTOMER' ? true : profile.roles.includes(area);
}

/**
 * Where to send a user right after sign-in: the password change page first, then a safe return
 * URL only if the user may use its area, otherwise their own home area.
 */
export function resolveLandingUrl(profile: AccessProfile, returnUrl: string): string {
  if (profile.mustChangePassword) return CHANGE_PASSWORD_URL;
  if (returnUrl) {
    const area = areaOfUrl(returnUrl);
    if (area === null || profileCan(profile, area)) return returnUrl;
  }
  return homePathFor(profile.homeArea);
}

/**
 * The signed-in user's roles and modules. The ONLY source of role and module information:
 * nothing is read from the JWT or the login response. Held in memory; cleared when the session ends.
 */
@Injectable({ providedIn: 'root' })
export class AccessService {
  private readonly api = inject(ApiClient);
  private readonly session = inject(SessionStore);
  private readonly _profile = signal<AccessProfile | null>(null);

  readonly profile = this._profile.asReadonly();
  readonly homeArea = computed(() => this._profile()?.homeArea ?? null);
  readonly roles = computed(() => this._profile()?.roles ?? []);
  readonly modules = computed(() => this._profile()?.modules ?? []);
  readonly mustChangePassword = computed(() => this._profile()?.mustChangePassword ?? false);

  constructor() {
    effect(() => {
      if (!this.session.isAuthenticated()) this._profile.set(null);
    });
  }

  load(): Observable<AccessProfile> {
    return this.api
      .get('api/v1/users/me/access', accessSchema, { contractId: AUTH_CONTRACTS.access.id })
      .pipe(tap((profile) => this._profile.set(profile)));
  }

  can(area: HomeArea): boolean {
    return profileCan(this._profile(), area);
  }

  canView(module: string): boolean {
    return this.modules().includes(module);
  }

  clear(): void {
    this._profile.set(null);
  }
}
