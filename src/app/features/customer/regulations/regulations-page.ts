import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
@Component({
  selector: 'bm-regulations-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './regulations-page.html',
  styleUrl: './regulations-page.css',
})
export class RegulationsPage {
  readonly id = input.required<string>();
}
