import { formatWhen, readable } from './admin-format';
import { AdminStats } from './ui/admin-stats';
import { Dialog } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { Observable, firstValueFrom, take } from 'rxjs';
import { AppError } from '../../core/api/app-error';
import { ToastService } from '../../core/feedback/toast.service';
import { toAppError } from '../../core/http/error-mapping';
import { Badge, BadgeTone } from '../../shared/ui/badge/badge';
import { Button } from '../../shared/ui/button/button';
import { ConfirmService } from '../../shared/ui/dialog/confirm.service';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { EmptyState } from '../../shared/ui/states/empty-state';
import { ErrorState } from '../../shared/ui/states/error-state';
import { AdminApi, CatalogueVersion } from './admin-api';
import { AdminFailure } from './admin-failure';
import {
  CatalogueDraftDialog,
  CatalogueDraftResult,
  CataloguePublishDialog,
  CatalogueViewDialog,
} from './catalogue-dialogs';
import { createLoader } from './loader';
import { AdminHeader } from './ui/admin-header';

const STATUS_TONE: Record<string, BadgeTone> = {
  DRAFT: 'neutral',
  PUBLISHED: 'success',
  RETIRED: 'warning',
};

/** Requirement catalogue versions: product preferences, not regulations. */
@Component({
  selector: 'bm-admin-catalogue',
  imports: [AdminStats, AdminHeader, AdminFailure, Badge, Button, EmptyState, ErrorState, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './catalogue-page.html',
  styleUrl: './catalogue-page.css',
})
export class AdminCataloguePage implements OnInit {
  protected readonly readable = readable;
  protected readonly when = formatWhen;
  protected countStatus(items: readonly { status: string }[], status: string): number {
    return items.filter((i) => i.status === status).length;
  }

  private readonly admin = inject(AdminApi);
  private readonly dialog = inject(Dialog);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);

  protected readonly busy = signal(false);
  protected readonly failure = signal<AppError | null>(null);
  protected readonly view = createLoader(() => this.admin.catalogues());

  ngOnInit(): void {
    this.view.load();
  }

  protected tone(status: string): BadgeTone {
    return STATUS_TONE[status] ?? 'neutral';
  }

  protected reload(): void {
    this.failure.set(null);
    this.view.load();
  }

  protected async createDraft(): Promise<void> {
    const ref = this.dialog.open<CatalogueDraftResult>(CatalogueDraftDialog, {
      ariaLabelledBy: 'catalogue-draft-title',
      restoreFocus: true,
      backdropClass: 'bm-dialog-backdrop',
    });
    const result = await firstValueFrom(ref.closed);
    if (!result) return;
    this.run(this.admin.createCatalogueDraft(result), `Draft ${result.version} created`);
  }

  protected viewDocument(version: string): void {
    this.admin
      .catalogue(version)
      .pipe(take(1))
      .subscribe({
        next: (detail) =>
          this.dialog.open(CatalogueViewDialog, {
            data: { version, document: detail.document },
            ariaLabelledBy: 'catalogue-view-title',
            restoreFocus: true,
            backdropClass: 'bm-dialog-backdrop',
          }),
        error: (e: unknown) => this.failure.set(toAppError(e)),
      });
  }

  protected async publish(v: CatalogueVersion): Promise<void> {
    const ref = this.dialog.open<string>(CataloguePublishDialog, {
      data: { version: v.version },
      ariaLabelledBy: 'catalogue-publish-title',
      restoreFocus: true,
      backdropClass: 'bm-dialog-backdrop',
    });
    const effective = await firstValueFrom(ref.closed);
    if (effective === undefined) return;
    this.run(
      this.admin.transitionCatalogue(v.version, 'publish', v.rowVersion, effective || undefined),
      `${v.version} published`,
    );
  }

  protected async retire(v: CatalogueVersion): Promise<void> {
    const ok = await this.confirm.confirm({
      title: `Retire ${v.version}?`,
      message: 'A retired version stops being used for new planning. It cannot be published again.',
      confirmLabel: 'Retire version',
      tone: 'danger',
    });
    if (!ok) return;
    this.run(
      this.admin.transitionCatalogue(v.version, 'retire', v.rowVersion),
      `${v.version} retired`,
    );
  }

  private run(action: Observable<unknown>, success: string): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.failure.set(null);
    action.pipe(take(1)).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.success(success);
        this.view.load();
      },
      error: (e: unknown) => {
        this.busy.set(false);
        this.failure.set(toAppError(e));
      },
    });
  }
}
