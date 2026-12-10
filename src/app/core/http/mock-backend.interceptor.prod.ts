import { HttpInterceptorFn } from '@angular/common/http';

/**
 * Production replacement for mock-backend.interceptor.ts (angular.json fileReplacements).
 * It is a pass-through, so nothing under core/mock/ is in the production module graph and no
 * demo account or password can ship to users.
 */
export const mockBackendInterceptor: HttpInterceptorFn = (req, next) => next(req);
