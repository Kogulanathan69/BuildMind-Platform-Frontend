import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from '../../../../shared/ui/icon/icon';
import { IconName } from '../../../../shared/ui/icon/icon-paths';
import { StaticHouseIllustration } from '../cinematic/static-house-illustration';
import { PlanDrawing } from './plan-drawing';
import { SectionHeading } from './section-heading';

/** 11 — Architect review workflow. */
@Component({
  selector: 'bm-architect-showcase',
  imports: [SectionHeading, Icon, PlanDrawing],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './closing-sections.architect-showcase.html',
  styleUrl: './closing-sections.architect-showcase.css',
})
export class ArchitectShowcase {
  protected readonly steps: readonly { icon: IconName; title: string; text: string }[] = [
    {
      icon: 'users',
      title: 'Choose an architect',
      text: 'Browse architects and their verification status.',
    },
    {
      icon: 'lock',
      title: 'Give consent',
      text: 'Pick the exact plan and report snapshot to share.',
    },
    {
      icon: 'file-text',
      title: 'Receive feedback',
      text: 'The architect reviews and replies inside BuildMind.',
    },
    {
      icon: 'x',
      title: 'Withdraw any time',
      text: 'Revoking consent removes their access to your files.',
    },
  ];
}

/** 12 — Benefits, 13 — FAQ, 14 — final call to action. */
@Component({
  selector: 'bm-closing-sections',
  imports: [SectionHeading, Icon, RouterLink, StaticHouseIllustration],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './closing-sections.closing-sections.html',
  styleUrl: './closing-sections.closing-sections.css',
})
export class ClosingSections {
  protected readonly benefits: readonly { icon: IconName; title: string; text: string }[] = [
    {
      icon: 'map-pin',
      title: 'Starts from your actual land',
      text: 'Plans are fitted to your surveyed boundary, not a generic plot.',
    },
    {
      icon: 'ruler',
      title: 'Metres, feet and perches',
      text: 'See areas and lengths in the units you use.',
    },
    {
      icon: 'shield',
      title: 'Evidence you can trace',
      text: 'Planning evidence shows its source and whether a person has reviewed it.',
    },
    {
      icon: 'layers',
      title: 'Alternatives, not a single answer',
      text: 'Compare layouts before choosing the one to refine.',
    },
    {
      icon: 'check-circle',
      title: 'You approve every change',
      text: 'AI suggestions are proposals; your plan changes only when you accept.',
    },
    {
      icon: 'clock',
      title: 'Every version kept',
      text: 'Revisions are saved, so you can look back or start again from an earlier plan.',
    },
  ];
  protected readonly faqs: readonly { q: string; a: string }[] = [
    {
      q: 'Is a BuildMind plan approved for construction?',
      a: 'No. BuildMind produces preliminary 2D plans for planning and discussion. Building approval must come from your local authority, and plans should be reviewed by a qualified professional.',
    },
    {
      q: 'What do I need to get started?',
      a: 'An account and, for the best results, the survey plan of your land as a PDF or image.',
    },
    {
      q: 'Will the AI change my plan without asking?',
      a: 'No. AI suggestions are shown as proposals with a preview. Your plan only changes when you accept a proposal.',
    },
    {
      q: 'Does BuildMind estimate construction costs?',
      a: 'No. BuildMind focuses on land, requirements and 2D planning. Cost estimation is not part of the service.',
    },
    {
      q: 'Is the 3D house on this page my design?',
      a: 'No. It is an illustrative model created for this page. BuildMind delivers your plan as an editable 2D drawing.',
    },
    {
      q: 'Who can see my plans?',
      a: 'Only you, unless you choose to share a specific plan and report with an architect. You can withdraw that consent at any time.',
    },
  ];
}
