import { DestroyRef, Signal, inject, signal } from '@angular/core';
import { Observable, Subscription, take } from 'rxjs';
import { AppError } from '../../core/api/app-error';
import { toAppError } from '../../core/http/error-mapping';

export interface Loader<T> {
  readonly data: Signal<T | null>;
  readonly loading: Signal<boolean>;
  readonly error: Signal<AppError | null>;
  /** (Re)loads. A newer load cancels an older one still in flight. */
  load(): void;
}

/** Loading, error and data signals for one request. Must be created in an injection context. */
export function createLoader<T>(fetch: () => Observable<T>): Loader<T> {
  const data = signal<T | null>(null);
  const loading = signal(false);
  const error = signal<AppError | null>(null);
  let sub: Subscription | undefined;
  inject(DestroyRef).onDestroy(() => sub?.unsubscribe());
  return {
    data: data.asReadonly(),
    loading: loading.asReadonly(),
    error: error.asReadonly(),
    load(): void {
      sub?.unsubscribe();
      loading.set(true);
      error.set(null);
      sub = fetch()
        .pipe(take(1))
        .subscribe({
          next: (value) => {
            data.set(value);
            loading.set(false);
          },
          error: (e: unknown) => {
            error.set(toAppError(e));
            loading.set(false);
          },
        });
    },
  };
}

/** "This changed since you opened it" applies to 409 and 412 (stale version). */
export const isStale = (error: AppError | null): boolean => error?.kind === 'conflict';
