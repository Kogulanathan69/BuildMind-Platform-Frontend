import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { IS_API_REQUEST } from '../api/http-context';
import { SESSION_HEADERS } from '../auth/auth-refresh.service';
import { AUTH_TOKEN_PROVIDER } from '../auth/auth-token';

/** The only calls (besides refresh) that set or end the HttpOnly session cookie. */
const SESSION_ENDPOINT = /\/api\/v1\/auth\/(login|logout)$/;

/**
 * API requests use the verified bearer-token contract. Browser credentials are omitted everywhere
 * except sign-in and sign-out, the only places the backend's CORS policy accepts them.
 * Non-API requests (config.json, assets) are never touched.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.context.get(IS_API_REQUEST)) return next(req);
  const token = inject(AUTH_TOKEN_PROVIDER)();
  const session = SESSION_ENDPOINT.test(req.url);
  return next(
    req.clone({
      setHeaders: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(session ? SESSION_HEADERS : {}),
      },
      ...(session ? { withCredentials: true } : {}),
    }),
  );
};
