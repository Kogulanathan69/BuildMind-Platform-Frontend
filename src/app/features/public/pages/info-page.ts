import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Frame for plain public information pages (About, Contact, Privacy, Terms). Owner: A. */
@Component({
  selector: 'bm-info-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  templateUrl: './info-page.info-page.html',
  styleUrl: './info-page.info-page.css',
})
export class InfoPage {
  readonly eyebrow = input.required<string>();
  readonly heading = input.required<string>();
  readonly lead = input('');
}

/** Notice for policy pages whose final text has not been approved. */
@Component({
  selector: 'bm-draft-notice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './info-page.draft-notice.html',
  styleUrl: './info-page.draft-notice.css',
})
export class DraftNotice {
  readonly document = input.required<string>();
}
