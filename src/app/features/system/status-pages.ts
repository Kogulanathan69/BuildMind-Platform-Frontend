import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Button } from '../../shared/ui/button/button';
import { Icon } from '../../shared/ui/icon/icon';

/** Unauthorised access. Shown when a signed-in user opens a page their role does not allow. */
@Component({
  selector: 'bm-forbidden',
  imports: [RouterLink, Button, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './status-pages.forbidden.html',
  styleUrl: './status-pages.forbidden.css',
})
export class Forbidden {}

/** Session ended (e.g. after expiry or sign-out from another device). */
@Component({
  selector: 'bm-session-ended',
  imports: [RouterLink, Button, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './status-pages.session-ended.html',
  styleUrl: './status-pages.session-ended.css',
})
export class SessionEnded {}
