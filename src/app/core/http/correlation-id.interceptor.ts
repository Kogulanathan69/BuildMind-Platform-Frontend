import { HttpInterceptorFn } from '@angular/common/http';
import { IS_API_REQUEST, LOCAL_CORRELATION_ID } from '../api/http-context';

/**
 * Legacy response header name retained for error mapping only.
 * Client-generated correlation IDs remain local and are not sent to the backend.
 */
export const CORRELATION_HEADER = 'X-Correlation-ID';

export const createCorrelationId = (): string =>
  globalThis.crypto?.randomUUID?.() ??
  `bm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export const correlationIdInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.context.get(IS_API_REQUEST) || req.context.get(LOCAL_CORRELATION_ID)) return next(req);
  return next(req.clone({ context: req.context.set(LOCAL_CORRELATION_ID, createCorrelationId()) }));
};
