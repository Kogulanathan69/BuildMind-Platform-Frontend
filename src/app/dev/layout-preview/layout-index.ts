import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Card } from '../../shared/ui/card/card';
import { Icon } from '../../shared/ui/icon/icon';

/** DEV ONLY — index of layout previews. */
@Component({
  selector: 'bm-layout-index',
  imports: [RouterLink, Card, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './layout-index.html',
  styleUrl: './layout-index.css',
})
export class LayoutIndex {
  protected readonly layouts = [
    { name: 'Public', use: 'Welcome and legal pages (C01)', link: '/dev/layouts/public' },
    { name: 'Auth', use: 'Sign in, register, reset (C02–C05)', link: '/dev/layouts/auth' },
    { name: 'Customer', use: 'Signed-in customer pages (C06+)', link: '/dev/layouts/customer' },
    {
      name: 'Customer + wizard frame',
      use: 'Requirements and planning steps',
      link: '/dev/layouts/customer/wizard',
    },
    { name: 'Admin', use: 'Admin Portal (A01–A18)', link: '/dev/layouts/admin' },
  ];
}
