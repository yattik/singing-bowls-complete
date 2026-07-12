/**
 * Canonical, versioned wording for the *mandatory* Terms & Conditions (CGV) +
 * Privacy Policy acceptance shown at account sign-up.
 *
 * French law / GDPR (RGPD) note: acceptance must be an explicit, affirmative act
 * (an unticked checkbox the user actively ticks — never pre-checked), and we must
 * be able to prove *what* was accepted and *when*. We therefore persist the
 * timestamp (`termsAcceptedAt`) and this version string (`termsVersion`) on the
 * User. Bump the version whenever the wording or the linked documents change so
 * historical consent records stay accurate.
 *
 * The frontend renders the same statement (i18n key `AUTH.ACCEPT_TERMS_HTML`);
 * keep the two in sync when the wording changes.
 */
export const TERMS_CONSENT_VERSION = '2026-07';

export const TERMS_CONSENT_STATEMENTS: Record<string, string> = {
  en:
    'I have read and accept the Terms & Conditions of Sale and the Privacy Policy, ' +
    'and I agree to be contacted by email about my orders (confirmation, shipping, support).',
  fr:
    "J'ai lu et j'accepte les Conditions Générales de Vente et la Politique de confidentialité, " +
    "et j'accepte d'être contacté(e) par email au sujet de mes commandes (confirmation, expédition, assistance).",
};

/** Normalize an arbitrary language input to a supported consent language. */
export function normalizeConsentLanguage(language?: string): 'en' | 'fr' {
  return language === 'fr' ? 'fr' : 'en';
}
