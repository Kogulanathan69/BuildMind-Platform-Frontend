import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Button } from '../../shared/ui/button/button';
import { DialogShell } from '../../shared/ui/dialog/dialog-shell';
import { prettyJson } from './proposal-review-dialog';

export interface CatalogueDraftResult {
  readonly version: string;
  readonly provenance: string;
  readonly document: Record<string, unknown>;
}

/** Parses text that must be a JSON object. Returns an error message or the parsed value. */
export function parseJsonObject(
  raw: string,
): { error: string } | { value: Record<string, unknown> } {
  if (raw.trim() === '') return { error: '' };
  try {
    const value: unknown = JSON.parse(raw);
    return value !== null && typeof value === 'object' && !Array.isArray(value)
      ? { value: value as Record<string, unknown> }
      : { error: 'The document must be a JSON object, like { "version": "...", "rooms": [...] }.' };
  } catch {
    return { error: 'The document is not valid JSON.' };
  }
}

/** Import a new DRAFT catalogue version. Values are product preferences, not regulations. */
@Component({
  selector: 'bm-catalogue-draft-dialog',
  imports: [DialogShell, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './catalogue-dialogs.catalogue-draft-dialog.html',
  styleUrl: './catalogue-dialogs.catalogue-draft-dialog.css',
})
export class CatalogueDraftDialog {
  protected readonly ref = inject<DialogRef<CatalogueDraftResult>>(DialogRef);
  protected readonly version = signal('');
  protected readonly provenance = signal('');
  protected readonly text = signal('');
  private readonly parsed = computed(() => parseJsonObject(this.text()));
  protected readonly documentError = computed(() => {
    const p = this.parsed();
    return 'error' in p ? p.error : '';
  });
  protected readonly valid = computed(
    () =>
      this.version().trim() !== '' &&
      this.provenance().trim() !== '' &&
      this.provenance().trim().length <= 64 &&
      'value' in this.parsed(),
  );

  protected save(): void {
    const p = this.parsed();
    if (!this.valid() || !('value' in p)) return;
    this.ref.close({
      version: this.version().trim(),
      provenance: this.provenance().trim(),
      document: p.value,
    });
  }
}

/** Read-only view of one catalogue document. */
@Component({
  selector: 'bm-catalogue-view-dialog',
  imports: [DialogShell, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './catalogue-dialogs.catalogue-view-dialog.html',
  styleUrl: './catalogue-dialogs.catalogue-view-dialog.css',
})
export class CatalogueViewDialog {
  protected readonly data = inject<{ version: string; document: unknown }>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<void>>(DialogRef);
  protected readonly text = prettyJson(JSON.stringify(this.data.document));
}

/** Publish a draft, optionally from a later date. Resolves to an ISO UTC date, '' for now, or undefined if cancelled. */
@Component({
  selector: 'bm-catalogue-publish-dialog',
  imports: [DialogShell, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './catalogue-dialogs.catalogue-publish-dialog.html',
  styleUrl: './catalogue-dialogs.catalogue-publish-dialog.css',
})
export class CataloguePublishDialog {
  protected readonly data = inject<{ version: string }>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<string>>(DialogRef);
  protected readonly effective = signal('');

  protected publish(): void {
    const local = this.effective();
    this.ref.close(local ? new Date(local).toISOString() : '');
  }
}
