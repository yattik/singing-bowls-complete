import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';

interface TrustBadge {
  /** Font Awesome icon class (e.g. 'fa-shield-halved'), rendered with the solid style. */
  icon: string;
  titleKey: string;
  textKey: string;
}

/**
 * Presentational reassurance/trust badges (secure payment, fast shipping, easy returns).
 * Copy lives in i18n under `TRUST.*` so it can be edited per language without code changes.
 */
@Component({
  selector: 'app-trust-badges',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  templateUrl: './trust-badges.html',
  styleUrl: './trust-badges.css'
})
export class TrustBadgesComponent {
  readonly badges: TrustBadge[] = [
    {
      icon: 'fa-shield-halved',
      titleKey: 'TRUST.SECURE_PAYMENT_TITLE',
      textKey: 'TRUST.SECURE_PAYMENT_TEXT'
    },
    {
      icon: 'fa-truck-fast',
      titleKey: 'TRUST.FAST_SHIPPING_TITLE',
      textKey: 'TRUST.FAST_SHIPPING_TEXT'
    },
    {
      icon: 'fa-box-open',
      titleKey: 'TRUST.EASY_RETURNS_TITLE',
      textKey: 'TRUST.EASY_RETURNS_TEXT'
    }
  ];
}
