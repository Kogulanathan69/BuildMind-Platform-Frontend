import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from '../../shared/ui/icon/icon';
import { NavItem } from './nav.model';

/**
 * Account disclosure menu (button + list of links). Closes on Escape, outside click and
 * navigation. Uses the disclosure pattern rather than role="menu" so links behave normally.
 */
@Component({
  selector: 'bm-account-menu',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'relative',
    '(document:click)': 'onDocumentClick($event)',
    '(keydown.escape)': 'close(true)',
  },
  templateUrl: './account-menu.html',
  styleUrl: './account-menu.css',
})
export class AccountMenu {
  /** Null until the session store exists (step 7): shows a neutral "Account" label, never a fake name. */
  readonly userName = input<string | null>(null);
  readonly role = input<string | null>(null);
  readonly items = input<readonly NavItem[]>([]);
  readonly signOut = output<void>();

  protected readonly open = signal(false);
  private readonly host = inject(ElementRef<HTMLElement>);

  protected readonly displayName = computed(() => this.userName() ?? 'Account');
  protected readonly initials = computed(() => {
    const name = this.userName();
    if (!name) return '•';
    return name
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p.charAt(0).toUpperCase())
      .join('');
  });

  protected close(returnFocus: boolean): void {
    if (!this.open()) return;
    this.open.set(false);
    if (returnFocus) this.host.nativeElement.querySelector('button')?.focus();
  }

  protected onDocumentClick(event: MouseEvent): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node))
      this.open.set(false);
  }
}
