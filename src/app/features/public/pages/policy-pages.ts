import { ChangeDetectionStrategy, Component } from '@angular/core';
import { DraftNotice, InfoPage } from './info-page';

@Component({
  selector: 'bm-privacy-page',
  imports: [InfoPage, DraftNotice],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './policy-pages.privacy-page.html',
  styleUrl: './policy-pages.privacy-page.css',
})
export class PrivacyPage {}

@Component({
  selector: 'bm-terms-page',
  imports: [InfoPage, DraftNotice],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './policy-pages.terms-page.html',
  styleUrl: './policy-pages.terms-page.css',
})
export class TermsPage {}
