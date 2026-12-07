import { HttpBackend, HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { BUILD_ENV } from './build-env.token';
import {
  RuntimeConfig,
  UNCONFIGURED_RUNTIME_CONFIG,
  runtimeConfigSchema,
} from './runtime-config.schema';

export type RuntimeConfigStatus = 'pending' | 'loaded' | 'missing' | 'invalid';

/**
 * Loads public/config.json once at startup (see provideAppInitializer in app.config.ts).
 * Uses HttpBackend so the request bypasses the API interceptors.
 * Never throws: on failure the app starts with UNCONFIGURED_RUNTIME_CONFIG and
 * screens show a "configuration missing" state.
 */
@Injectable({ providedIn: 'root' })
export class RuntimeConfigService {
  private readonly http = new HttpClient(inject(HttpBackend));
  private readonly env = inject(BUILD_ENV);

  private readonly _config = signal<RuntimeConfig>(UNCONFIGURED_RUNTIME_CONFIG);
  private readonly _status = signal<RuntimeConfigStatus>('pending');
  private readonly _problems = signal<readonly string[]>([]);

  readonly config = this._config.asReadonly();
  readonly status = this._status.asReadonly();
  /** Human-readable reasons when status is 'missing' or 'invalid'. Never contains secrets. */
  readonly problems = this._problems.asReadonly();

  readonly apiConfigured = computed(() => this._config().api.mainBaseUrl.length > 0);
  readonly mapConfigured = computed(() => {
    const map = this._config().map;
    return map.provider !== 'none' && map.publicToken.length > 0;
  });

  async load(): Promise<void> {
    try {
      const raw = await firstValueFrom(this.http.get<unknown>(this.env.runtimeConfigUrl));
      let merged: unknown = raw;
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        const localUrl = this.env.runtimeConfigUrl.replace(
          /config\.json(\?.*)?$/,
          'config.local.json$1',
        );
        if (localUrl !== this.env.runtimeConfigUrl) {
          try {
            const local = await firstValueFrom(this.http.get<unknown>(localUrl));
            if (local && typeof local === 'object' && !Array.isArray(local)) {
              const baseObj = raw as Record<string, unknown>;
              const localObj = local as Record<string, unknown>;
              merged = {
                ...baseObj,
                ...localObj,
                api: {
                  ...(baseObj['api'] as Record<string, unknown> | undefined),
                  ...(localObj['api'] as Record<string, unknown> | undefined),
                },
                map: {
                  ...(baseObj['map'] as Record<string, unknown> | undefined),
                  ...(localObj['map'] as Record<string, unknown> | undefined),
                },
                features: {
                  ...(baseObj['features'] as Record<string, unknown> | undefined),
                  ...(localObj['features'] as Record<string, unknown> | undefined),
                },
              };
            }
          } catch {
            // Optional local override absent — fall back cleanly to base config.json.
          }
        }
      }
      const parsed = runtimeConfigSchema.safeParse(merged);
      if (!parsed.success) {
        this._status.set('invalid');
        this._problems.set(
          parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
        );
        return;
      }
      this._config.set(parsed.data);
      this._status.set('loaded');
      this._problems.set([]);
    } catch {
      this._status.set('missing');
      this._problems.set([`Could not load ${this.env.runtimeConfigUrl}`]);
    }
  }
}
