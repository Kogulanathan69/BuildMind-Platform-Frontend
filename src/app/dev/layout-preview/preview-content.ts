import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { Card } from '../../shared/ui/card/card';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';

/** DEV ONLY — neutral placeholder content shown inside a layout preview. */
@Component({
  selector: 'bm-preview-content',
  imports: [Card, Skeleton, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './preview-content.html',
  styleUrl: './preview-content.css',
})
export class PreviewContent {
  private readonly data = toSignal(
    inject(ActivatedRoute).data.pipe(map((d) => d as { name?: string; padded?: boolean })),
  );
  protected readonly name = () => this.data()?.name ?? 'Preview';
  protected readonly padded = () => this.data()?.padded ?? false;
}
