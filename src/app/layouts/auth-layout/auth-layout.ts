import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { BrandLogo } from '../parts/brand-logo';
import { SkipLink } from '../parts/skip-link';

/**
 * Sign in, register, verify, forgot and reset password (C02–C05). Owner: F — Foundation.
 * A residence photograph (Pexels, see docs/THREEJS-ASSET-AND-LICENSE-REGISTER.md) fills the left
 * half on desktop and a short strip above the form on smaller screens. The form sits flat on the
 * page background, with no card.
 */
@Component({
  selector: 'bm-auth-layout',
  imports: [RouterOutlet, BrandLogo, SkipLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-h-dvh' },
  template: `
    <bm-skip-link />
    <div class="grid min-h-dvh lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <aside
        class="relative order-first hidden min-h-dvh flex-col justify-between overflow-hidden bg-bg-deep p-10 lg:flex"
        aria-label="About BuildMind"
      >
        <img
          src="assets/marketing/buildmind-villa-pexels-28915352-1600.jpg"
          alt=""
          width="1600"
          height="1067"
          class="absolute inset-0 size-full object-cover"
        />
        <div class="absolute inset-0 bg-bg-deep/70" aria-hidden="true"></div>
        <div class="relative"><bm-brand-logo /></div>
        <p class="relative max-w-lg text-4xl leading-tight font-semibold text-balance text-text">
          Plan your home from your land.
        </p>
        <p class="relative text-xs text-text">
          Preliminary plans only — not approved building drawings. Photograph via Pexels.
        </p>
      </aside>

      <div class="flex flex-col lg:px-10">
        <div class="relative h-36 overflow-hidden bg-bg-deep sm:h-48 lg:hidden">
          <img
            src="assets/marketing/buildmind-villa-pexels-28915352-1600.jpg"
            alt=""
            width="1600"
            height="1067"
            class="size-full object-cover"
          />
          <div class="absolute inset-0 bg-bg-deep/70"></div>
          <div class="absolute bottom-4 left-4 sm:left-8"><bm-brand-logo /></div>
        </div>
        <main
          id="main-content"
          tabindex="-1"
          class="flex flex-1 items-center justify-center px-4 py-8 focus:outline-none sm:px-8 lg:px-0"
        >
          <div class="w-full max-w-md">
            <router-outlet />
          </div>
        </main>
      </div>
    </div>
  `,
})
export class AuthLayout {}
