import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { Subscription, catchError, filter, map, of, switchMap } from 'rxjs';
import { Icon } from '../../../shared/ui/icon/icon';
import { assistantContextFor, projectIdOf, projectPlanningArea } from './assistant-context';
import { CustomerApi, ProjectPlan } from '../customer-api';
import { AssistantStore, AssistantTab } from './assistant-store';
import { DesignAssistant } from '../plans/design-assistant/design-assistant';
import { IconName } from '../../../shared/ui/icon/icon-paths';
import { PlanAssistantBridge } from './plan-assistant-bridge';

/**
 * BuildMind AI panel, mounted once by the customer shell (signed-in pages only) and opened by the
 * BuildMind AI Agent button in each page heading. Chat, Voice and Viva Presentation work on every
 * page, with the context of the open project; only the Design Studio can change a plan.
 * Desktop: a floating panel on the right. Small screens: a full-screen sheet.
 */
@Component({
  selector: 'bm-assistant-widget',
  imports: [Icon, DesignAssistant],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './assistant-widget.html',
  styleUrl: './assistant-widget.css',
  host: { '(document:keydown.escape)': 'onEscape()' },
})
export class AssistantWidget {
  protected readonly store = inject(AssistantStore);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );
  protected readonly context = computed(() => assistantContextFor(this.url()));
  private readonly injector = inject(Injector);
  private readonly bridge = inject(PlanAssistantBridge);

  protected readonly tabs: readonly { id: AssistantTab; label: string; icon: IconName }[] = [
    { id: 'chat', label: 'Chat', icon: 'chat' },
    { id: 'voice', label: 'Voice', icon: 'mic' },
    { id: 'viva', label: 'Viva Presentation', icon: 'screen' },
  ];
  protected readonly size = signal<'normal' | 'expanded' | 'fullscreen'>('normal');
  /** The Design Studio on screen, once its plan has loaded. */
  protected readonly planHost = computed(() => {
    const host = this.bridge.host();
    return host?.plan() ? host : null;
  });
  private readonly openedOnPlan = signal(false);
  private readonly assistant = viewChild(DesignAssistant);
  /** A plan conversation (and its open preview), or a reply still on its way, survives minimising. */
  protected readonly mounted = computed(
    () =>
      this.store.open() ||
      (this.openedOnPlan() && this.planHost() !== null) ||
      (this.assistant()?.working() ?? false),
  );
  /** The project in context: the Design Studio's, otherwise the one in the address. */
  protected readonly projectId = computed(
    () => this.planHost()?.projectId() ?? projectIdOf(this.url()) ?? '',
  );
  /** One assistant per project and sign-in, so nothing crosses between them. */
  protected readonly contextKey = computed(() => `${this.store.session()}|${this.projectId()}`);
  private readonly saved = signal<{ projectId: string; plan: ProjectPlan } | null>(null);
  /** The plan on screen, otherwise the project's saved plan. */
  protected readonly plan = computed(() => {
    const shown = this.planHost()?.plan();
    if (shown) return shown;
    const saved = this.saved();
    return saved && saved.projectId === this.projectId() ? saved.plan : null;
  });
  private planRequest: Subscription | null = null;

  constructor() {
    effect(() => {
      const open = this.store.open();
      const onPlan = this.planHost() !== null;
      untracked(() => {
        if (open && onPlan) this.openedOnPlan.set(true);
        if (!onPlan) this.openedOnPlan.set(false);
      });
    });
    // Outside the Design Studio, read the open project's saved plan afresh on each page.
    effect(() => {
      const open = this.store.open();
      const onPlan = this.planHost() !== null;
      const id = projectIdOf(this.url());
      untracked(() => {
        if (open && !onPlan && id) this.loadSavedPlan(id);
      });
    });
    // The open project's planning area follows the saved land location; other screens have none.
    effect(() => {
      const id = projectIdOf(this.url());
      untracked(() => this.loadProjectArea(id));
    });
    // Opening the panel moves focus to the question box.
    effect(() => {
      if (!this.store.open()) return;
      setTimeout(() =>
        this.element.nativeElement.querySelector<HTMLTextAreaElement>('#bm-da-input')?.focus(),
      );
    });
  }

  /** The confirmed plan if there is one, otherwise the newest saved plan. */
  private loadSavedPlan(projectId: string): void {
    this.planRequest?.unsubscribe();
    let api: CustomerApi;
    try {
      api = this.injector.get(CustomerApi);
    } catch {
      return;
    }
    if (!api.listProjectPlans) return;
    this.planRequest = api
      .listProjectPlans(projectId)
      .pipe(
        switchMap(({ plans }) => {
          const newest = plans
            .filter((p) => p.headRevisionId)
            .sort(
              (a, b) =>
                Number(!!b.confirmation) - Number(!!a.confirmation) ||
                (b.headCreatedAtUtc ?? '').localeCompare(a.headCreatedAtUtc ?? ''),
            )[0];
          return newest ? api.getPlan(projectId, newest.planId) : of(null);
        }),
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((plan) => this.saved.set(plan ? { projectId, plan } : null));
  }

  private loadProjectArea(id: string | null): void {
    this.store.projectArea.set(null);
    if (!id) return;
    let api: CustomerApi;
    try {
      api = this.injector.get(CustomerApi);
    } catch {
      return;
    }
    api
      .getLand(id)
      .pipe(
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((land) => {
        if (projectIdOf(this.url()) === id)
          this.store.projectArea.set(projectPlanningArea(land?.location?.localityName));
      });
  }

  protected toggleSize(size: 'expanded' | 'fullscreen'): void {
    this.size.update((current) => (current === size ? 'normal' : size));
  }

  protected close(): void {
    this.store.open.set(false);
    queueMicrotask(() => {
      // The page may have changed since opening: fall back to the trigger now on screen.
      const opener = this.store.opener;
      const target = opener?.isConnected
        ? opener
        : document.querySelector<HTMLElement>('bm-ai-agent button');
      target?.focus();
    });
  }

  protected onEscape(): void {
    // The presentation is a modal dialog with its own Escape handling.
    if (this.store.open() && this.store.tab() !== 'viva') this.close();
  }
}
