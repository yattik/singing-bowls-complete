import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';

interface TrustBadge {
  /** Font Awesome icon class (e.g. 'fa-shield-halved'), rendered with the solid style. */
  icon: string;
  titleKey: string;
  textKey: string;
  /** Router path the whole badge links to (an `/info/*` page). */
  link: string[];
  /** When true, the badge is shown only for Tibetan bowls (gated by `isBowl`). */
  bowlOnly?: boolean;
}

/**
 * Presentational reassurance/trust badges shown under the PDP add-to-cart CTA:
 * secure payment, free delivery, returns policy, and (bowls only) the unlimited
 * exchange guarantee. Each badge links to its `/info/*` page. Copy lives in i18n
 * under `TRUST.*` so it can be edited per language without code changes.
 */
@Component({
  selector: 'app-trust-badges',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule],
  templateUrl: './trust-badges.html',
  styleUrl: './trust-badges.css'
})
export class TrustBadgesComponent {
  /** Whether the current product is a Tibetan bowl — gates the bowl-only badge(s). */
  @Input() isBowl = false;

  private readonly badges: TrustBadge[] = [
    {
      icon: 'fa-shield-halved',
      titleKey: 'TRUST.SECURE_PAYMENT_TITLE',
      textKey: 'TRUST.SECURE_PAYMENT_TEXT',
      link: ['/info', 'payments']
    },
    {
      icon: 'fa-truck-fast',
      titleKey: 'TRUST.FREE_SHIPPING_TITLE',
      textKey: 'TRUST.FREE_SHIPPING_TEXT',
      link: ['/info', 'shipping']
    },
    {
      icon: 'fa-box-open',
      titleKey: 'TRUST.RETURNS_TITLE',
      textKey: 'TRUST.RETURNS_TEXT',
      link: ['/info', 'returns']
    },
    {
      // Unlimited exchange guarantee — bowls only (per client: valid for bowls, not
      // malas/statues/etc.). Circular-arrows icon reflects the "échange" (exchange).
      icon: 'fa-arrows-rotate',
      titleKey: 'TRUST.GUARANTEE_TITLE',
      textKey: 'TRUST.GUARANTEE_TEXT',
      link: ['/info', 'guarantee'],
      bowlOnly: true
    }
  ];

  /** Badges to render — bowl-only badges are hidden for non-bowl products. */
  get visibleBadges(): TrustBadge[] {
    return this.badges.filter(badge => !badge.bowlOnly || this.isBowl);
  }
}
