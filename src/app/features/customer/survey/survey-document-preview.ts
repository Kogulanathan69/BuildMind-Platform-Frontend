import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Subscription } from 'rxjs';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { CustomerApi } from '../customer-api';

const PREVIEW_TYPES = ['application/pdf', 'image/png', 'image/jpeg'];

/** A region of one page, as fractions of the page: [left, top, right, bottom]. */
export interface PageRegion {
  readonly page: number;
  readonly region: readonly number[];
  readonly label?: string;
}

/**
 * The stored survey, shown from the owner-authorised download. A PDF is shown one page at a time as an image
 * rendered by the server, so a value's source region can be marked on it; when that is not possible the whole
 * PDF is shown in the browser's own viewer instead.
 */
@Component({
  selector: 'bm-survey-document-preview',
  imports: [Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (fileError(); as message) {
      <p class="border border-border bg-surface p-4 text-sm text-muted">{{ message }}</p>
    } @else if (fileUrl(); as url) {
      <div
        #frame
        class="flex flex-col overflow-hidden rounded-lg border border-border bg-surface"
        [class.fullscreen-frame]="fullscreen()"
      >
        <div
          class="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border px-3 py-2 text-sm"
          role="toolbar"
          aria-label="Document viewer"
        >
          @if (pageImageMode()) {
            <span class="flex items-center gap-1">
              <button
                type="button"
                class="viewer-button"
                aria-label="Previous page"
                [disabled]="page() <= 1"
                (click)="goTo(page() - 1)"
              >
                ‹
              </button>
              <span class="text-muted tabular-nums" aria-live="polite"
                >Page {{ page() }} of {{ pageCount() }}</span
              >
              <button
                type="button"
                class="viewer-button"
                aria-label="Next page"
                [disabled]="page() >= pageCount()"
                (click)="goTo(page() + 1)"
              >
                ›
              </button>
            </span>
          }
          @if (pageImageMode() || fileType()?.startsWith('image/')) {
            <span class="flex items-center gap-1">
              <button type="button" class="viewer-button" (click)="zoomBy(-25)">Zoom out</button>
              <span class="w-12 text-center text-muted tabular-nums">{{ zoomLabel() }}</span>
              <button type="button" class="viewer-button" (click)="zoomBy(25)">Zoom in</button>
            </span>
            <span class="flex items-center gap-1">
              <button
                type="button"
                class="viewer-button"
                [attr.aria-pressed]="fit() === 'page'"
                (click)="fit.set('page')"
              >
                Fit page
              </button>
              <button
                type="button"
                class="viewer-button"
                [attr.aria-pressed]="fit() === 'width'"
                (click)="fitWidth()"
              >
                Fit width
              </button>
              <button type="button" class="viewer-button" (click)="rotate()">Rotate</button>
            </span>
          }
          <span class="ml-auto flex items-center gap-3">
            <button type="button" class="viewer-button" (click)="toggleFullscreen()">
              {{ fullscreen() ? 'Exit full screen' : 'Full screen' }}
            </button>
            <a [href]="url" [download]="downloadName()">Download document</a>
          </span>
        </div>
        <div
          tabindex="0"
          role="region"
          aria-label="Document page, scrollable"
          class="viewer-surface min-h-72 overflow-auto bg-bg-deep p-3"
          [class.max-h-[min(78vh,60rem)]]="!fullscreen()"
          [class.flex-1]="fullscreen()"
        >
          @if (fileType() === 'application/pdf' && pageFailed()) {
            @if (!inlinePdf) {
              <p class="p-4 text-sm text-muted">
                This browser cannot show PDF files inside the page. Download the document to read it
                next to the extracted values.
              </p>
            } @else {
              <p class="pb-2 text-xs text-muted">
                This document is shown in the browser's own viewer. Source regions cannot be marked
                on it.
              </p>
              <iframe title="Uploaded survey document" class="h-[36rem] w-full" [src]="safeUrl()">
              </iframe>
            }
          } @else {
            @if (pageLoading()) {
              <bm-skeleton height="24rem" />
            }
            <div
              class="relative mx-auto"
              [class.hidden]="pageLoading()"
              [style.width]="widthStyle()"
              [style.aspect-ratio]="quarterTurn() ? ratio() : null"
            >
              <div
                class="drawing-surface"
                [class.absolute]="quarterTurn()"
                [style.width.%]="quarterTurn() ? quarterWidth() : 100"
                [style.left]="quarterTurn() ? '50%' : null"
                [style.top]="quarterTurn() ? '50%' : null"
                [style.transform]="transform()"
              >
                <img
                  [alt]="pageImageMode() ? 'Survey page ' + page() : 'Uploaded survey document'"
                  class="block h-auto w-full select-none"
                  [style.max-height]="fit() === 'page' && !quarterTurn() ? 'min(76vh,58rem)' : null"
                  [style.object-fit]="'contain'"
                  [src]="imageUrl()"
                  (load)="measured($event)"
                />
                @if (mark(); as box) {
                  <div
                    class="source-mark"
                    role="img"
                    [attr.aria-label]="
                      'Source region' + (highlight()?.label ? ': ' + highlight()?.label : '')
                    "
                    [style.left.%]="box.left"
                    [style.top.%]="box.top"
                    [style.width.%]="box.width"
                    [style.height.%]="box.height"
                  ></div>
                }
              </div>
            </div>
          }
        </div>
      </div>
    } @else {
      <bm-skeleton height="24rem" />
    }
  `,
  styles: `
    .viewer-button {
      border: 1px solid var(--color-border);
      border-radius: 0.375rem;
      padding: 0.25rem 0.625rem;
      min-height: 2rem;
    }
    .viewer-button:disabled {
      opacity: 0.45;
    }
    .viewer-button[aria-pressed='true'] {
      border-color: var(--color-accent);
    }
    .drawing-surface {
      background: var(--color-paper);
      line-height: 0;
    }
    .source-mark {
      position: absolute;
      border: 2px solid var(--color-accent-strong);
      background: color-mix(in srgb, var(--color-accent) 28%, transparent);
      pointer-events: none;
    }
    .fullscreen-frame {
      height: 100vh;
      border-radius: 0;
    }
  `,
})
export class SurveyDocumentPreview {
  readonly projectId = input.required<string>();
  readonly surveyId = input.required<string>();
  /** Pages in the document, when the analysis knows it. */
  readonly pageCount = input(1);
  /** The page being shown. */
  readonly page = model(1);
  /** A region to mark on the page. It is only drawn on the page it belongs to. */
  readonly highlight = input<PageRegion | null>(null);
  private readonly api = inject(CustomerApi);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly frame = viewChild<ElementRef<HTMLElement>>('frame');

  /** Mobile and some embedded browsers have no PDF viewer and leave a framed PDF blank. */
  protected readonly inlinePdf = navigator.pdfViewerEnabled !== false;
  protected readonly fileUrl = signal<string | null>(null);
  protected readonly safeUrl = signal<SafeResourceUrl | null>(null);
  protected readonly fileType = signal<string | null>(null);
  protected readonly fileError = signal<string | null>(null);
  protected readonly pageUrl = signal<string | null>(null);
  protected readonly pageFailed = signal(false);
  protected readonly pageLoading = signal(false);
  protected readonly zoom = signal(100);
  protected readonly fit = signal<'page' | 'width'>('width');
  protected readonly turns = signal(0);
  protected readonly fullscreen = signal(false);
  protected readonly shape = signal<{ width: number; height: number }>({ width: 1, height: 1.414 });
  protected readonly pageImageMode = computed(
    () => this.fileType() === 'application/pdf' && !this.pageFailed(),
  );
  protected readonly imageUrl = computed(() =>
    this.fileType() === 'application/pdf' ? this.pageUrl() : this.fileUrl(),
  );
  protected readonly quarterTurn = computed(() => this.turns() % 2 === 1);
  protected readonly zoomLabel = computed(() => `${this.zoom()}%`);
  protected readonly downloadName = computed(
    () => `survey-document.${this.fileType()?.split('/')[1] ?? 'pdf'}`,
  );
  protected readonly ratio = computed(() => `${this.shape().height} / ${this.shape().width}`);
  protected readonly quarterWidth = computed(
    () => (100 * this.shape().width) / this.shape().height,
  );
  protected readonly widthStyle = computed(() =>
    this.fit() === 'page' ? 'fit-content' : `${this.zoom()}%`,
  );
  protected readonly transform = computed(() => {
    const angle = (this.turns() % 4) * 90;
    return this.quarterTurn()
      ? `translate(-50%, -50%) rotate(${angle}deg)`
      : angle
        ? `rotate(${angle}deg)`
        : null;
  });
  protected readonly mark = computed(() => {
    const target = this.highlight();
    if (!target || target.page !== this.page() || target.region.length !== 4) return null;
    const [left, top, right, bottom] = target.region as [number, number, number, number];
    if (!(right > left && bottom > top)) return null;
    return {
      left: left * 100,
      top: top * 100,
      width: (right - left) * 100,
      height: (bottom - top) * 100,
    };
  });
  private readonly destroyRef = inject(DestroyRef);
  private request: Subscription | null = null;
  private pageRequest: Subscription | null = null;

  constructor() {
    effect(() => {
      const projectId = this.projectId();
      const surveyId = this.surveyId();
      untracked(() => this.load(projectId, surveyId));
    });
    effect(() => {
      const page = this.page();
      const type = this.fileType();
      const projectId = this.projectId();
      const surveyId = this.surveyId();
      if (type === 'application/pdf') untracked(() => this.loadPage(projectId, surveyId, page));
    });
    const onFullscreen = () =>
      this.fullscreen.set(document.fullscreenElement === this.frame()?.nativeElement);
    document.addEventListener('fullscreenchange', onFullscreen);
    this.destroyRef.onDestroy(() => {
      document.removeEventListener('fullscreenchange', onFullscreen);
      this.reset();
    });
  }

  protected goTo(page: number): void {
    this.page.set(Math.min(Math.max(1, page), Math.max(1, this.pageCount())));
  }

  protected zoomBy(step: number): void {
    this.fit.set('width');
    this.zoom.update((value) => Math.min(300, Math.max(50, value + step)));
  }

  protected fitWidth(): void {
    this.fit.set('width');
    this.zoom.set(100);
  }

  protected rotate(): void {
    this.turns.update((value) => (value + 1) % 4);
  }

  protected measured(event: Event): void {
    const image = event.target as HTMLImageElement;
    if (image.naturalWidth > 0 && image.naturalHeight > 0)
      this.shape.set({ width: image.naturalWidth, height: image.naturalHeight });
  }

  protected toggleFullscreen(): void {
    const element = this.frame()?.nativeElement;
    if (!element) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void element.requestFullscreen?.().catch(() => undefined);
  }

  private load(projectId: string, surveyId: string): void {
    this.reset();
    this.request = this.api
      .getSurveyFile(projectId, surveyId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => {
          if (!PREVIEW_TYPES.includes(blob.type)) {
            this.fileError.set(
              'The stored document has an unsupported media type and cannot be previewed safely.',
            );
            return;
          }
          const url = URL.createObjectURL(blob);
          this.fileType.set(blob.type);
          this.fileUrl.set(url);
          this.safeUrl.set(this.sanitizer.bypassSecurityTrustResourceUrl(url));
        },
        error: () =>
          this.fileError.set(
            'The original document is unavailable. Your extraction evidence remains unchanged.',
          ),
      });
  }

  private loadPage(projectId: string, surveyId: string, page: number): void {
    this.pageRequest?.unsubscribe();
    const previous = this.pageUrl();
    if (previous) URL.revokeObjectURL(previous);
    this.pageUrl.set(null);
    this.pageFailed.set(false);
    this.pageLoading.set(true);
    this.pageRequest = this.api
      .getSurveyPageImage(projectId, surveyId, page)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => {
          this.pageUrl.set(URL.createObjectURL(blob));
          this.pageLoading.set(false);
        },
        error: () => {
          this.pageFailed.set(true);
          this.pageLoading.set(false);
        },
      });
  }

  /** Drops the previous document so one survey is never shown under another. */
  private reset(): void {
    this.request?.unsubscribe();
    this.pageRequest?.unsubscribe();
    for (const url of [this.fileUrl(), this.pageUrl()]) if (url) URL.revokeObjectURL(url);
    this.fileUrl.set(null);
    this.pageUrl.set(null);
    this.safeUrl.set(null);
    this.fileType.set(null);
    this.fileError.set(null);
    this.pageFailed.set(false);
    this.pageLoading.set(false);
    this.zoom.set(100);
    this.fit.set('width');
    this.turns.set(0);
  }
}
