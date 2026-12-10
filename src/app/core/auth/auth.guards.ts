import { inject } from '@angular/core';
import { CanActivateFn, CanMatchFn, Router, UrlSegment, UrlTree } from '@angular/router';
import { Observable, catchError, map, of } from 'rxjs';
import {
  AccessProfile,
  AccessService,
  CHANGE_PASSWORD_URL,
  HomeArea,
  resolveLandingUrl,
} from './access.service';
import { PERMISSION_CHECKER } from './permission';
import { safeReturnUrl } from './return-url';
import { SessionStore } from './session.store';

/** Signed-in users only; others go to sign-in with a safe return URL. Frontend guards are UX only. */
export const authGuard: CanMatchFn = (_route, segments: UrlSegment[]) => {
  const session = inject(SessionStore);
  if (session.isAuthenticated()) return true;
  const router = inject(Router);
  // The whole requested address, including query and fragment.
  const returnUrl =
    router.currentNavigation()?.extractedUrl.toString() ??
    '/' + segments.map((s) => s.path).join('/');
  return router.createUrlTree(['/auth/sign-in'], { queryParams: { returnUrl } });
};

/**
 * Sign-in and registration pages are for signed-out visitors. Someone already signed in (a reload
 * restores the session) goes to their workspace; sending them to the public home page looked as if
 * signing in were impossible.
 */
export const guestGuard: CanMatchFn = () => {
  if (!inject(SessionStore).isAuthenticated()) return true;
  const access = inject(AccessService);
  const router = inject(Router);
  const returnUrl = safeReturnUrl(
    router.currentNavigation()?.extractedUrl.queryParams['returnUrl'],
    '',
  );
  const workspace = (profile: AccessProfile) =>
    router.parseUrl(resolveLandingUrl(profile, returnUrl));
  const known = access.profile();
  if (known) return workspace(known);
  return access.load().pipe(
    map(workspace),
    catchError(() => of(router.createUrlTree(['/app/dashboard']))),
  );
};

/**
 * Area guard for /admin, /staff and /architect. The area is allowed only when the roles from
 * `GET /users/me/access` include it; everyone else goes to /forbidden. A pending temporary
 * password sends the user to change it first. Frontend guards are UX only; the server decides.
 */
export function roleGuard(area: HomeArea): CanMatchFn {
  return () => {
    const access = inject(AccessService);
    const router = inject(Router);
    const decide = (profile: AccessProfile): boolean | UrlTree =>
      profile.mustChangePassword
        ? router.createUrlTree([CHANGE_PASSWORD_URL])
        : access.can(area)
          ? true
          : router.createUrlTree(['/forbidden']);
    const known = access.profile();
    const result: Observable<boolean | UrlTree> = known
      ? of(decide(known))
      : access.load().pipe(
          map(decide),
          catchError(() => of(router.createUrlTree(['/forbidden']))),
        );
    return result;
  };
}

/**
 * Requires a permission issued by the backend. Permission names are taken from the verified
 * permission matrix when it is supplied; none are invented here.
 */
export function permissionGuard(permission: string): CanMatchFn {
  return () => {
    const allowed = inject(PERMISSION_CHECKER)(permission);
    return allowed ? true : inject(Router).createUrlTree(['/forbidden']);
  };
}

/**
 * Staff module pages: the signed-in user must hold one of the modules (from `/users/me/access`).
 * Hiding the sidebar entry is not enough, so a typed URL is checked here too. The server still
 * decides every request.
 */
export function moduleGuard(...modules: readonly string[]): CanActivateFn {
  return () => {
    const access = inject(AccessService);
    return modules.some((m) => access.canView(m))
      ? true
      : inject(Router).createUrlTree(['/forbidden']);
  };
}
