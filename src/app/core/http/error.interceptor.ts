import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { IS_API_REQUEST, SUPPRESS_SESSION_EXPIRY } from '../api/http-context';
import { CHANGE_PASSWORD_URL } from '../auth/access.service';
import { SessionEventsService } from '../auth/session-events.service';
import { OnlineStatusService } from '../network/online-status.service';
import { CORRELATION_HEADER } from './correlation-id.interceptor';
import { toAppError } from './error-mapping';

/**
 * Maps every API failure to AppError and raises the session-expired event on 401.
 * A 403 PASSWORD_CHANGE_REQUIRED (temporary password) sends the user to the password change
 * page once; it never navigates when the user is already there, so there is no loop.
 */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.context.get(IS_API_REQUEST)) return next(req);
  const online = inject(OnlineStatusService);
  const session = inject(SessionEventsService);
  const router = inject(Router);
  return next(req).pipe(
    catchError((err: unknown) => {
      const appError = toAppError(
        err,
        online.online(),
        req.headers.get(CORRELATION_HEADER) ?? undefined,
      );
      if (appError.kind === 'unauthorized' && !req.context.get(SUPPRESS_SESSION_EXPIRY))
        session.markExpired();
      if (
        appError.kind === 'forbidden' &&
        appError.code === 'PASSWORD_CHANGE_REQUIRED' &&
        !router.url.startsWith(CHANGE_PASSWORD_URL)
      )
        void router.navigateByUrl(CHANGE_PASSWORD_URL);
      return throwError(() => appError);
    }),
  );
};
