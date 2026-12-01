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
  templateUrl: './auth-layout.html',
  styleUrl: './auth-layout.css',
})
export class AuthLayout {}
