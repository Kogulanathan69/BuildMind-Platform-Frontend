import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { from, switchMap } from 'rxjs';
import { IS_API_REQUEST } from '../api/http-context';
import { AuthTokenStore } from '../auth/auth-token.store';
import { BUILD_ENV } from '../config/build-env.token';

/**
 * Serves in-memory demo data instead of calling a server, ONLY when the build sets
 * `useMocks` (npm run start:mock / build:mock). The production build replaces this file with
 * mock-backend.interceptor.prod.ts (angular.json fileReplacements), so no mock code ships. Placed before the base-url interceptor because demo mode
 * has no API base URL.
 */
export const mockBackendInterceptor: HttpInterceptorFn = (req, next) => {
  if (!inject(BUILD_ENV).useMocks || !req.context.get(IS_API_REQUEST)) return next(req);
  const tokens = inject(AuthTokenStore);
  return from(
    Promise.all([
      import('../mock/mock-backend'),
      import('../mock/mock-auth'),
      import('../mock/mock-admin'),
      import('../mock/mock-admin-ops'),
      import('../mock/mock-admin-reference'),
      import('../mock/mock-staff'),
      import('../mock/mock-customer-plan'),
      import('../mock/mock-customer-planning'),
      import('../mock/mock-email-otp'),
      import('../mock/mock-customer-account'),
      import('../mock/mock-v3'),
    ]),
  ).pipe(switchMap(([backend]) => backend.handleMock(req, tokens.accessToken()) ?? next(req)));
};
