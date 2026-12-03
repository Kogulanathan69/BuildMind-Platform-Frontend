import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AppError } from '../../core/api/app-error';
import { Button } from '../../shared/ui/button/button';
import { downloadFile } from '../customer/plans/plan-exports';
import { Review, ReviewView, V3Api } from '../customer/plans/v3/v3-api';

/**
 * Architect side of the V3 review workflow: reviews of exact plan revisions shared with this architect. The architect
 * comments, requests changes and closes with CHANGES_REQUESTED or NO_FURTHER_COMMENTS. There is no approve action:
 * nothing here is a professional approval, certification or permit, and the page says so.
 */
@Component({
  selector: 'bm-architect-v3-reviews',
  imports: [FormsModule, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './v3-reviews-page.html',
})
export class ArchitectV3ReviewsPage {
  private readonly api = inject(V3Api);
  protected readonly reviews = signal<Review[]>([]);
  protected readonly selected = signal<ReviewView | null>(null);
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  protected readonly text = signal('');
  protected readonly kind = signal<'COMMENT' | 'REQUESTED_CHANGE'>('COMMENT');

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.error.set('');
    try {
      this.reviews.set(await firstValueFrom(this.api.assignedReviews()));
    } catch (e) {
      this.error.set(e instanceof AppError ? e.message : 'Reviews could not be loaded.');
    }
  }

  protected async open(id: string): Promise<void> {
    await this.run(async () => this.selected.set(await firstValueFrom(this.api.review(id))));
  }

  protected closed(r: Review): boolean {
    return ['CHANGES_REQUESTED', 'NO_FURTHER_COMMENTS', 'WITHDRAWN'].includes(r.state);
  }

  protected async addEntry(): Promise<void> {
    const view = this.selected();
    const text = this.text().trim();
    if (!view || !text) return;
    await this.run(async () => {
      await firstValueFrom(this.api.addReviewEntry(view.review.id, this.kind(), text));
      this.text.set('');
      await this.open(view.review.id);
    });
  }

  protected async close(outcome: 'CHANGES_REQUESTED' | 'NO_FURTHER_COMMENTS'): Promise<void> {
    const view = this.selected();
    if (!view) return;
    await this.run(async () => {
      await firstValueFrom(this.api.closeReview(view.review.id, outcome));
      await this.open(view.review.id);
      await this.load();
    });
  }

  protected async download(fileId: string, fileName: string, mediaType: string): Promise<void> {
    const view = this.selected();
    if (!view) return;
    await this.run(async () => {
      const blob = await firstValueFrom(this.api.downloadReviewArtifact(view.review.id, fileId));
      downloadFile(fileName, mediaType, blob);
    });
  }

  private async run(work: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await work();
    } catch (e) {
      this.error.set(e instanceof AppError ? e.message : 'The request did not complete.');
    } finally {
      this.busy.set(false);
    }
  }
}
