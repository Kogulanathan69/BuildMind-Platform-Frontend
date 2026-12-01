import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { LoadingService } from '../../../core/feedback/loading.service';

/** Thin gold bar at the top of the viewport while requests are in flight. */
@Component({
  selector: 'bm-global-progress',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './global-progress.html',
  styleUrl: './global-progress.css',
})
export class GlobalProgress {
  protected readonly loading = inject(LoadingService);
}
