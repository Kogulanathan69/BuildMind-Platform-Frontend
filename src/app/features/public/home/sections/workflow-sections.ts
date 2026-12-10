import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { Icon } from '../../../../shared/ui/icon/icon';
import { IconName } from '../../../../shared/ui/icon/icon-paths';
import { PARCEL, edgeLength, polygonArea } from '../cinematic/house-model-data';
import { m2ToPerches } from '../../../../core/units/units';
import { IllustrativeTag, SectionHeading } from './section-heading';

/** 3 — How BuildMind works. */
@Component({
  selector: 'bm-how-it-works',
  imports: [SectionHeading, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './workflow-sections.how-it-works.html',
  styleUrl: './workflow-sections.how-it-works.css',
})
export class HowItWorks {
  protected readonly steps: readonly { icon: IconName; title: string; text: string }[] = [
    {
      icon: 'upload',
      title: 'Upload your survey plan',
      text: 'Add the survey plan for your land as a PDF or image.',
    },
    {
      icon: 'map-pin',
      title: 'Confirm your land',
      text: 'Review the extracted boundary, measurements and coordinate system, and correct anything uncertain.',
    },
    {
      icon: 'ruler',
      title: 'Describe your home',
      text: 'Choose rooms, sizes and how spaces should relate to each other.',
    },
    {
      icon: 'shield',
      title: 'Check the rules',
      text: 'See the planning evidence that applies to your site, with sources and review status.',
    },
    {
      icon: 'sparkles',
      title: 'Generate 2D layouts',
      text: 'Compare alternative layouts produced for your land and requirements, then choose one.',
    },
    {
      icon: 'edit',
      title: 'Edit, confirm and share',
      text: 'Refine the plan yourself or with AI suggestions you approve, then download a preliminary report.',
    },
  ];
}

/** 4 — AI survey extraction, 5 — land boundary and CRS. */
@Component({
  selector: 'bm-land-showcases',
  imports: [SectionHeading, IllustrativeTag],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './workflow-sections.land-showcases.html',
  styleUrl: './workflow-sections.land-showcases.css',
})
export class LandShowcases {
  protected readonly surveyZoom = signal(1);
  protected readonly selectedField = signal(0);
  protected readonly selectedFieldLabel = () => this.fields[this.selectedField()]?.label ?? 'None';
  protected surveyZoomIn(): void {
    this.surveyZoom.update((value) => Math.min(1.3, value + 0.1));
  }
  protected surveyZoomOut(): void {
    this.surveyZoom.update((value) => Math.max(0.9, value - 0.1));
  }
  protected readonly fields = [
    { label: 'Lot', value: 'Lot 7 (example)', review: false },
    { label: 'Reported extent', value: '25.6 perches (example)', review: false },
    { label: 'Boundary length P2–P3', value: '14.8 m (example)', review: true },
    { label: 'Coordinate system', value: 'To be confirmed', review: true },
  ];
  protected readonly grid = [-16, -12, -8, -4, 0, 4, 8, 12, 16];
  protected readonly parcel = PARCEL;
  protected readonly points = PARCEL.map(([x, z]) => `${x},${z}`).join(' ');
  protected readonly edges = PARCEL.map((a, i) => {
    const b = PARCEL[(i + 1) % PARCEL.length]!;
    return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 + 0.4, len: edgeLength(a, b).toFixed(1) };
  });
  protected readonly area = polygonArea(PARCEL).toFixed(0);
  protected readonly perches = m2ToPerches(polygonArea(PARCEL)).toFixed(1);
}
