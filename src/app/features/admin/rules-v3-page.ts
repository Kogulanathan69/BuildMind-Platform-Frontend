import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AppError } from '../../core/api/app-error';
import { Button } from '../../shared/ui/button/button';
import { RuleV3Api, RuleVersion } from './rule-v3-api';

/**
 * Administration of stored bm-rule/3.0 versions. Registration runs the backend's structural check and stores the
 * payload UNPUBLISHED; publication is a separate, audited action by a second administrator. Real (non-synthetic)
 * rules are refused while STEP 8B / G06 is on hold. The reviewer named inside a payload is shown as declared only.
 */
@Component({
  selector: 'bm-admin-rules-v3',
  imports: [FormsModule, RouterLink, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './rules-v3-page.html',
})
export class AdminRulesV3Page {
  private readonly api = inject(RuleV3Api);
  protected readonly rules = signal<RuleVersion[]>([]);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly busy = signal(false);
  protected readonly payload = signal('');
  protected readonly note = signal('');

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    await this.run(async () => this.rules.set(await firstValueFrom(this.api.list())));
  }

  protected async register(): Promise<void> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(this.payload());
    } catch {
      this.error.set('The payload is not valid JSON.');
      return;
    }
    await this.run(async () => {
      await firstValueFrom(this.api.register(parsed));
      this.payload.set('');
      this.notice.set('Registered as UNPUBLISHED. A second administrator must publish it.');
      this.rules.set(await firstValueFrom(this.api.list()));
    });
  }

  protected async setPublication(rule: RuleVersion, publish: boolean): Promise<void> {
    await this.run(async () => {
      await firstValueFrom(this.api.setPublication(rule.id, publish, this.note().trim()));
      this.note.set('');
      this.notice.set(`${rule.ruleId} v${rule.version} ${publish ? 'published' : 'unpublished'}.`);
      this.rules.set(await firstValueFrom(this.api.list()));
    });
  }

  private async run(work: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      await work();
    } catch (e) {
      const err = e instanceof AppError ? e : null;
      const code = err?.code ?? '';
      this.error.set(
        code === 'SECOND_ADMINISTRATOR_REQUIRED'
          ? 'You registered this version; a different administrator must publish it.'
          : code === 'REAL_RULE_ACTIVATION_ON_HOLD'
            ? 'Real (non-synthetic) rules cannot be activated while STEP 8B / G06 is on hold.'
            : (err?.message ?? 'The request did not complete.'),
      );
    } finally {
      this.busy.set(false);
    }
  }
}
