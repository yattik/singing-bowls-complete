import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';

interface InfoContent {
  title: string;
  content: string;
}

type SupportedLanguage = 'en' | 'fr';

const INFO_PAGES: Record<SupportedLanguage, Record<string, InfoContent>> = {
  en: {
    payments: {
      title: 'Payment Methods',
      content: `
        <h2>Accepted Payment Methods</h2>
        <p>We accept the following payment methods for your convenience:</p>
        <ul>
          <li><strong>Credit/Debit Cards:</strong> Visa, Mastercard, American Express</li>
          <li><strong>PayPal:</strong> Fast and secure payment</li>
          <li><strong>Bank Transfer:</strong> For larger orders</li>
        </ul>
        <h3>Security</h3>
        <p>All transactions are secured with SSL encryption. Your payment information is never stored on our servers. We use Stripe for payment processing, ensuring the highest level of security.</p>
        <h3>Currency</h3>
        <p>All prices are displayed in Euros (€). If you're paying from outside the Eurozone, your bank may apply currency conversion fees.</p>
      `
    },
    shipping: {
      title: 'Shipping Information',
      content: `
        <h2>Delivery Information</h2>
        <h3>Free Shipping</h3>
        <p>We offer <strong>free shipping on all orders over €200</strong> within the European Union.</p>
        <h3>Shipping Rates</h3>
        <table>
          <tr><th>Weight</th><th>Price</th></tr>
          <tr><td>Under 1 kg</td><td>€7</td></tr>
          <tr><td>1 - 3 kg</td><td>€12</td></tr>
          <tr><td>3 - 5 kg</td><td>€15</td></tr>
          <tr><td>Over 5 kg</td><td>€25</td></tr>
        </table>
        <h3>Delivery Times</h3>
        <ul>
          <li><strong>France:</strong> 2-4 business days</li>
          <li><strong>EU Countries:</strong> 5-7 business days</li>
          <li><strong>International:</strong> 7-14 business days</li>
        </ul>
        <h3>Tracking</h3>
        <p>Once your order is shipped, you will receive a tracking number by email to follow your package.</p>
        <h3>Careful Packaging</h3>
        <p>Each singing bowl is carefully wrapped with protective materials to ensure it arrives safely at your door.</p>
      `
    },
    returns: {
      title: 'Returns & Refunds',
      content: `
        <h2>Return Policy</h2>
        <h3>Unlimited Exchange Guarantee</h3>
        <p>All our Tibetan singing bowls come with an <strong>unlimited exchange guarantee</strong>. If you're not satisfied with the sound of your bowl, we'll exchange it for another one.</p>
        <h3>14-Day Return Period</h3>
        <p>You have 14 days from receipt of your order to return any item for a full refund. Items must be returned in their original condition.</p>
        <h3>How to Return</h3>
        <ol>
          <li>Contact us at contact@aumvibrations.com</li>
          <li>We'll provide you with a return authorization</li>
          <li>Ship the item back in its original packaging</li>
          <li>Refund will be processed within 5-7 business days</li>
        </ol>
        <h3>Damaged Items</h3>
        <p>If your item arrives damaged, please contact us within 48 hours with photos and we will arrange an immediate replacement.</p>
      `
    },
    terms: {
      title: 'Terms & Conditions',
      content: `
        <h2>Terms of Service</h2>
        <p>Last updated: March 2026</p>
        <h3>1. General</h3>
        <p>By using this website, you agree to these terms and conditions. AUM VIBRATIONS reserves the right to modify these terms at any time.</p>
        <h3>2. Products</h3>
        <p>All products are handcrafted, and slight variations in appearance and sound are normal and part of their unique character. Product images are representative and may differ slightly from the actual item.</p>
        <h3>3. Pricing</h3>
        <p>Prices are in Euros and include VAT where applicable. We reserve the right to change prices without prior notice.</p>
        <h3>4. Orders</h3>
        <p>An order is confirmed once payment has been received. We reserve the right to refuse orders for any legitimate reason.</p>
        <h3>5. Intellectual Property</h3>
        <p>All content on this site (images, text, logos) is the property of AUM VIBRATIONS and may not be used without permission.</p>
      `
    },
    privacy: {
      title: 'Privacy Policy',
      content: `
        <h2>Privacy Policy</h2>
        <p>Last updated: March 2026</p>
        <h3>Data We Collect</h3>
        <ul>
          <li>Personal information (name, email, address) when you create an account or place an order</li>
          <li>Payment information (processed securely by Stripe)</li>
          <li>Usage data (pages visited, time spent)</li>
        </ul>
        <h3>How We Use Your Data</h3>
        <ul>
          <li>To process and deliver your orders</li>
          <li>To send order confirmations and shipping updates</li>
          <li>To improve our website and services</li>
          <li>To send marketing communications (only with your consent)</li>
        </ul>
        <h3>Your Rights</h3>
        <p>Under GDPR, you have the right to access, correct, delete, or export your personal data. Contact us at contact@aumvibrations.com for any requests.</p>
        <h3>Cookies</h3>
        <p>We use essential cookies for website functionality and analytics cookies to understand how visitors use our site.</p>
      `
    },
    'legal-notice': {
      title: 'Legal Notice',
      content: `
        <h2>Legal Notice</h2>
        <h3>Company Information</h3>
        <p><strong>AUM VIBRATIONS</strong></p>
        <p>Address: [Company Address]</p>
        <p>SIRET: [SIRET Number]</p>
        <p>VAT Number: [VAT Number]</p>
        <h3>Contact</h3>
        <p>Email: contact@aumvibrations.com</p>
        <p>Phone: +33 1 23 45 67 89</p>
        <h3>Hosting</h3>
        <p>This website is hosted by [Hosting Provider]</p>
        <h3>Director of Publication</h3>
        <p>[Director Name]</p>
      `
    }
  },
  fr: {
    payments: {
      title: 'Moyens de paiement',
      content: `
        <h2>Moyens de paiement acceptés</h2>
        <p>Nous acceptons les modes de paiement suivants pour faciliter votre commande :</p>
        <ul>
          <li><strong>Cartes bancaires :</strong> Visa, Mastercard, American Express</li>
          <li><strong>PayPal :</strong> Paiement rapide et sécurisé</li>
          <li><strong>Virement bancaire :</strong> Pour les commandes importantes</li>
        </ul>
        <h3>Sécurité</h3>
        <p>Toutes les transactions sont sécurisées par chiffrement SSL. Vos informations de paiement ne sont jamais stockées sur nos serveurs. Nous utilisons Stripe pour garantir un niveau de sécurité élevé.</p>
        <h3>Devise</h3>
        <p>Tous les prix sont affichés en euros (€). Si vous payez hors zone euro, des frais de conversion peuvent être appliqués par votre banque.</p>
      `
    },
    shipping: {
      title: 'Informations de livraison',
      content: `
        <h2>Informations de livraison</h2>
        <h3>Livraison offerte</h3>
        <p>Nous offrons la <strong>livraison gratuite pour toute commande supérieure à 200€</strong> au sein de l'Union européenne.</p>
        <h3>Tarifs d'expédition</h3>
        <table>
          <tr><th>Poids</th><th>Prix</th></tr>
          <tr><td>Moins de 1 kg</td><td>7€</td></tr>
          <tr><td>1 - 3 kg</td><td>12€</td></tr>
          <tr><td>3 - 5 kg</td><td>15€</td></tr>
          <tr><td>Plus de 5 kg</td><td>25€</td></tr>
        </table>
        <h3>Délais de livraison</h3>
        <ul>
          <li><strong>France :</strong> 2 à 4 jours ouvrés</li>
          <li><strong>Pays de l'UE :</strong> 5 à 7 jours ouvrés</li>
          <li><strong>International :</strong> 7 à 14 jours ouvrés</li>
        </ul>
        <h3>Suivi</h3>
        <p>Dès l'expédition de votre commande, vous recevez un numéro de suivi par email.</p>
        <h3>Emballage soigné</h3>
        <p>Chaque bol chantant est protégé avec soin pour garantir une réception en parfait état.</p>
      `
    },
    returns: {
      title: 'Retours et remboursements',
      content: `
        <h2>Politique de retour</h2>
        <h3>Garantie d'échange illimitée</h3>
        <p>Tous nos bols chantants tibétains bénéficient d'une <strong>garantie d'échange illimitée</strong>. Si le son ne vous convient pas, nous l'échangeons.</p>
        <h3>Délai de retour de 14 jours</h3>
        <p>Vous disposez de 14 jours après réception pour retourner un article et obtenir un remboursement complet. Les articles doivent être renvoyés dans leur état d'origine.</p>
        <h3>Comment retourner un article</h3>
        <ol>
          <li>Contactez-nous à contact@aumvibrations.com</li>
          <li>Nous vous enverrons une autorisation de retour</li>
          <li>Renvoyez l'article dans son emballage d'origine</li>
          <li>Le remboursement sera effectué sous 5 à 7 jours ouvrés</li>
        </ol>
        <h3>Articles endommagés</h3>
        <p>Si votre article arrive endommagé, contactez-nous sous 48 heures avec des photos et nous organiserons un remplacement immédiat.</p>
      `
    },
    terms: {
      title: 'Conditions générales',
      content: `
        <h2>Conditions d'utilisation</h2>
        <p>Dernière mise à jour : mars 2026</p>
        <h3>1. Généralités</h3>
        <p>En utilisant ce site, vous acceptez les présentes conditions générales. AUM VIBRATIONS se réserve le droit de les modifier à tout moment.</p>
        <h3>2. Produits</h3>
        <p>Nos produits sont artisanaux : de légères variations d'apparence et de sonorité sont normales et font partie de leur caractère unique. Les photos sont non contractuelles.</p>
        <h3>3. Prix</h3>
        <p>Les prix sont indiqués en euros et incluent la TVA lorsque applicable. Nous nous réservons le droit de modifier les prix sans préavis.</p>
        <h3>4. Commandes</h3>
        <p>Une commande est confirmée après réception du paiement. Nous nous réservons le droit de refuser une commande pour un motif légitime.</p>
        <h3>5. Propriété intellectuelle</h3>
        <p>Tous les contenus du site (images, textes, logos) sont la propriété d'AUM VIBRATIONS et ne peuvent être utilisés sans autorisation.</p>
      `
    },
    privacy: {
      title: 'Politique de confidentialité',
      content: `
        <h2>Politique de confidentialité</h2>
        <p>Dernière mise à jour : mars 2026</p>
        <h3>Données collectées</h3>
        <ul>
          <li>Données personnelles (nom, email, adresse) lors de la création de compte ou de commande</li>
          <li>Données de paiement (traitées de manière sécurisée par Stripe)</li>
          <li>Données d'usage (pages visitées, temps passé)</li>
        </ul>
        <h3>Utilisation de vos données</h3>
        <ul>
          <li>Traiter et livrer vos commandes</li>
          <li>Envoyer les confirmations de commande et les mises à jour de livraison</li>
          <li>Améliorer notre site et nos services</li>
          <li>Envoyer des communications marketing (uniquement avec votre consentement)</li>
        </ul>
        <h3>Vos droits</h3>
        <p>Conformément au RGPD, vous disposez d'un droit d'accès, de rectification, de suppression et d'export de vos données personnelles. Contactez-nous à contact@aumvibrations.com.</p>
        <h3>Cookies</h3>
        <p>Nous utilisons des cookies essentiels pour le fonctionnement du site et des cookies analytiques pour comprendre l'utilisation du site.</p>
      `
    },
    'legal-notice': {
      title: 'Mentions légales',
      content: `
        <h2>Mentions légales</h2>
        <h3>Informations sur l'entreprise</h3>
        <p><strong>AUM VIBRATIONS</strong></p>
        <p>Adresse : [Adresse de l'entreprise]</p>
        <p>SIRET : [Numéro SIRET]</p>
        <p>Numéro de TVA : [Numéro de TVA]</p>
        <h3>Contact</h3>
        <p>Email : contact@aumvibrations.com</p>
        <p>Téléphone : +33 1 23 45 67 89</p>
        <h3>Hébergement</h3>
        <p>Ce site est hébergé par [Hébergeur]</p>
        <h3>Directeur de la publication</h3>
        <p>[Nom du directeur de la publication]</p>
      `
    }
  }
};

@Component({
  selector: 'app-info',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  template: `
    <section class="info-wrapper">
      <h1>{{ pageContent?.title }}</h1>
      <div class="info-content" [innerHTML]="pageContent?.content"></div>
    </section>
  `,
  styles: [`
    .info-wrapper {
      max-width: 800px;
      margin: 2rem auto;
      padding: 2rem;
      background: var(--surface);
      border-radius: 12px;
      box-shadow: 0 6px 20px rgba(0,0,0,.06);
    }
    .info-wrapper h1 {
      margin-bottom: 1.5rem;
      color: var(--sage);
    }
    .info-content {
      line-height: 1.7;
    }
    .info-content h2 {
      margin-top: 1.5rem;
      margin-bottom: 1rem;
      color: var(--sage);
    }
    .info-content h3 {
      margin-top: 1.25rem;
      margin-bottom: 0.75rem;
      color: var(--obsidian);
    }
    .info-content ul, .info-content ol {
      margin: 1rem 0;
      padding-left: 1.5rem;
    }
    .info-content li {
      margin-bottom: 0.5rem;
    }
    .info-content table {
      width: 100%;
      border-collapse: collapse;
      margin: 1rem 0;
    }
    .info-content th, .info-content td {
      border: 1px solid var(--border);
      padding: 0.75rem;
      text-align: left;
    }
    .info-content th {
      background: var(--mist);
    }
    .info-content p {
      margin-bottom: 1rem;
    }
  `]
})
export class InfoComponent implements OnInit, OnDestroy {
  pageContent: InfoContent | null = null;
  private currentPage = 'payments';
  private readonly subscriptions: Subscription[] = [];

  constructor(
    private route: ActivatedRoute,
    private translate: TranslateService
  ) {}

  ngOnInit(): void {
    this.subscriptions.push(
      this.route.params.subscribe(params => {
        this.currentPage = params['page'];
        this.updatePageContent();
      })
    );

    this.subscriptions.push(
      this.translate.onLangChange.subscribe(() => {
        this.updatePageContent();
      })
    );

    this.updatePageContent();
  }

  ngOnDestroy(): void {
    for (const subscription of this.subscriptions) {
      subscription.unsubscribe();
    }
  }

  private getCurrentLanguage(): SupportedLanguage {
    const lang = this.translate.currentLang || this.translate.getDefaultLang() || 'en';
    return lang.toLowerCase().startsWith('fr') ? 'fr' : 'en';
  }

  private updatePageContent(): void {
    const lang = this.getCurrentLanguage();
    const pageData = INFO_PAGES[lang][this.currentPage];

    if (pageData) {
      this.pageContent = pageData;
      return;
    }

    this.pageContent = lang === 'fr'
      ? {
          title: 'Page introuvable',
          content: '<p>La page demandée est introuvable.</p>'
        }
      : {
          title: 'Page Not Found',
          content: '<p>The requested page could not be found.</p>'
        };
  }
}
