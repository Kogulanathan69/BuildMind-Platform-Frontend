import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { InfoPage } from './info-page';

/**
 * Contact / help. No support address, phone number or form endpoint has been provided yet, so
 * this page does not invent one; it says so plainly and points to the help that exists.
 */
@Component({
  selector: 'bm-contact-page',
  imports: [InfoPage, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './contact-page.html',
  styleUrl: './contact-page.css',
})
export class ContactPage {}
