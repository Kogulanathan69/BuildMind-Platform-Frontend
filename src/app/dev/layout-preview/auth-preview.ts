import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';

/** DEV ONLY — placeholder for the auth card. The real C02–C05 forms arrive in step 9. */
@Component({
  selector: 'bm-auth-preview',
  imports: [Skeleton, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './auth-preview.html',
  styleUrl: './auth-preview.css',
})
export class AuthPreview {}
