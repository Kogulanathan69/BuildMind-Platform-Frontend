import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AppError } from '../../core/api/app-error';
import { Button } from '../../shared/ui/button/button';
import { downloadFile } from '../customer/plans/plan-exports';
import { sanitizeSheet } from '../customer/plans/v3/svg-sheet';
import { Review, ReviewView, V3Api } from '../customer/plans/v3/v3-api';
import { reviewLabel } from '../../shared/review-label';

/**
 * Architect side of the V3 review workflow: reviews of exact plan revisions shared with this architect. The architect
 * comments, requests changes and closes with CHANGES_REQUESTED or NO_FURTHER_COMMENTS. There is no approve action:
 * nothing here is a professional approval, certification or permit, and the page says so.
 */
@Component({
  selector: 'bm-architect-v3-reviews',
  imports: [DatePipe, FormsModule, Button],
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

  protected readonly label = reviewLabel;
  /** Sheets in drawing-number order; the server returns them unordered. */
  protected readonly files = computed(() =>
    [...(this.selected()?.files ?? [])].sort((a, b) =>
      a.fileName.localeCompare(b.fileName, undefined, { numeric: true }),
    ),
  );
  protected readonly preview = signal<{ url: string; name: string } | null>(null);
  private previewRequest = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.clearPreview());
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
    void this.loadPreview();
  }

  /** Shows the ground floor plan sheet (A-002, otherwise the first SVG) of the selected review. */
  private async loadPreview(): Promise<void> {
    const request = ++this.previewRequest;
    this.clearPreview();
    const view = this.selected();
    const sheets = this.files().filter((f) => f.kind === 'SVG');
    const file = sheets.find((f) => f.fileName.includes('A-002')) ?? sheets[0];
    if (!view || !file) return;
    try {
      const blob = await firstValueFrom(this.api.downloadReviewArtifact(view.review.id, file.id));
      const sheet = sanitizeSheet(await blob.text());
      if (!sheet || request !== this.previewRequest) return;
      const safe = new Blob([new XMLSerializer().serializeToString(sheet)], {
        type: 'image/svg+xml',
      });
      this.preview.set({ url: URL.createObjectURL(safe), name: file.fileName });
    } catch {
      // The file list stays available for download when a preview cannot be drawn.
    }
  }

  private clearPreview(): void {
    const current = this.preview();
    if (current) URL.revokeObjectURL(current.url);
    this.preview.set(null);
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
