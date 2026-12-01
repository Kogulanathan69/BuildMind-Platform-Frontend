import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

/** BuildMind wordmark (original line mark + text). Links home; the text is the accessible name. */
@Component({
  selector: 'bm-brand-logo',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './brand-logo.html',
  styleUrl: './brand-logo.css',
})
export class BrandLogo {
  readonly link = input('/');
  readonly showTagline = input(true);
}
