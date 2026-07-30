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
      title: 'Secure Payment',
      content: `
        <h2>3D Secure – Protecting your online purchases</h2>
        <h3>Stronger authentication for your security</h3>
        <p>Visa and MasterCard have implemented the "3D Secure" (3DS) program to combat online fraud. During a transaction, the cardholder is redirected to their bank's payment page where they must verify their identity.</p>
        <p>This security is indicated by the Visa Secure or Mastercard Identity Check logos.</p>
        <h3>Other payment methods</h3>
        <ul>
          <li><strong>Credit/Debit Cards</strong> (via Stripe – secure and encrypted)</li>
          <li><strong>Bank Transfer</strong> (contact us to arrange)</li>
          <li><strong>PayPal</strong></li>
        </ul>
        <p>For more information, please see our <a href="/info/terms">Terms & Conditions</a>.</p>
      `
    },
    shipping: {
      title: 'Shipping & Returns',
      content: `
        <h3>Shipping your parcel</h3>
        <p>Shipping costs are calculated automatically based on your delivery address and the weight of the selected items. <strong>Free shipping on orders over €200</strong> (mainland France only) – deducted automatically.</p>
        <p>Parcels are generally dispatched within 24–48 hours after payment confirmation.</p>
        <h3>Delivery method</h3>
        <ul>
          <li>Home delivery via Colissimo for mainland France, Corsica, DOM-TOM and international destinations.</li>
          <li><strong>Free in-store pickup</strong> at our Cucq studio (800 Avenue de la Libération, 62780 Cucq) — by appointment (RDV) only. Choose "Store Pickup" at checkout and no postage is charged.</li>
        </ul>
        <p>A tracking link will be provided as soon as possible so you can follow your delivery online.</p>
        <p>Shipping fees include packaging, handling and postal charges. They may include a fixed portion and a variable portion based on weight or total price. We recommend grouping purchases into a single order as we cannot combine two separate orders.</p>
        <p>Special care is taken with fragile items – parcels are oversized and well-protected.</p>
        <h3>Return procedure</h3>
        <p>To return one or more products, please contact us first: <strong>07 55 62 68 64</strong> or <strong>info@aumvibrations.com</strong>.</p>
        <p>If your product is damaged or defective, send us a photo of the defect by email and we will propose a solution (exchange, store credit, refund).</p>
        <p>If you simply regret your purchase, return shipping is at your expense and you must notify us within 14 days of receiving the product (legal withdrawal period). Return address:</p>
        <p><strong>AumVibrations – Catharina PAWELA MITTAL<br>800 avenue de la libération<br>62780 Cucq</strong></p>
        <h3>Unlimited Exchange Guarantee</h3>
        <p>At AumVibrations, we are so confident in the quality of our instruments that we offer you absolute security for your choice. Want to upgrade, change note, or evolve to another bowl? We will take back your 7-metal singing bowl at the exact price you paid. See our <a href="/info/guarantee">Unlimited Exchange Guarantee</a> page for details.</p>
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
          <li>Contact us at info@aumvibrations.com</li>
          <li>We'll provide you with a return authorization</li>
          <li>Ship the item back in its original packaging</li>
          <li>Refund will be processed within 5-7 business days</li>
        </ol>
        <h3>Damaged Items</h3>
        <p>If your item arrives damaged, please contact us within 48 hours with photos and we will arrange an immediate replacement.</p>
      `
    },
    terms: {
      title: 'Terms & Conditions of Sale',
      content: `
        <h3>General provisions</h3>
        <p>The website www.aumvibrations.com was created by Mrs Catharina PAWELA MITTAL, sole proprietor (SIRET: 949674329). All rights are reserved. No copying or downloading of the site or its content is permitted without prior authorisation.</p>
        <h3>Article 1 – General terms of sale</h3>
        <p>These terms apply exclusively between Mrs Catharina PAWELA MITTAL, residing at 800 Avenue de la Libération, 62780 Cucq – France, and any person visiting or making a purchase on www.aumvibrations.com. Placing an order implies acceptance of these terms.</p>
        <h3>Article 5 – Shipping & Delivery</h3>
        <p>Products are delivered to the address provided. Please verify your address before confirming. No modifications can be made after order validation. Shipments are made via La Poste (Colissimo with tracking). Dispatch within 2 business days of payment confirmation. Shipping is free for orders over €200 (mainland France).</p>
        <h3>Article 10 – Payment methods</h3>
        <p>Payments accepted: Credit card (via Stripe – no card data stored on our servers), PayPal, and bank transfer (on request).</p>
        <h3>Article 12 – Prices & Taxes</h3>
        <p>Prices are in Euros, excluding shipping. VAT is not applicable (micro-entrepreneur status, art. 293 B du CGI).</p>
        <h3>Article 13 – Complaints & Returns</h3>
        <p>Open parcels in the presence of the delivery person. Report any damage immediately. Delivery errors must be reported by email on the day of delivery or the next business day.</p>
        <h3>Article 15 – Right of withdrawal</h3>
        <p>You have 14 calendar days from receipt to return a product at your expense. Items must be returned complete with accessories, in original packaging, in perfect resale condition. Refund within 14 days after receipt and inspection.</p>
        <h3>Article 17 – Disputes</h3>
        <p>These terms are governed by French law. In case of dispute, please contact us first. Failing agreement, the competent court is Boulogne-sur-Mer.</p>
      `
    },
    privacy: {
      title: 'Privacy Policy',
      content: `
        <p><em>Last updated: June 2026</em></p>

        <h3>1. Who we are (Data Controller)</h3>
        <p>This website www.aumvibrations.com is operated by Mrs Catharina PAWELA MITTAL (AumVibrations), micro-entrepreneur, 800 Avenue de la Libération, 62780 Cucq, France (SIRET: 949674329). For any privacy request, contact us at <strong>info@aumvibrations.com</strong>.</p>

        <h3>2. Data we collect</h3>
        <ul>
          <li>Identity and contact details (name, email, postal address, phone) when you create an account, place an order, subscribe to our newsletter or contact us;</li>
          <li>Order and transaction details (items purchased, amounts, shipping address);</li>
          <li>Payment information — processed securely by our payment providers (Stripe, PayPal). We never store your full card details on our servers;</li>
          <li>Technical and usage data (IP address, browser, pages visited) via cookies.</li>
        </ul>

        <h3>3. How and why we use your data (legal bases)</h3>
        <ul>
          <li>To process, deliver and manage your orders and provide customer support — performance of a contract;</li>
          <li>To send transactional emails (account verification, password reset, order confirmations, shipping updates) — performance of a contract;</li>
          <li>To send newsletters and marketing communications — only with your prior consent, which you can withdraw at any time;</li>
          <li>To operate, secure and improve our website — our legitimate interest;</li>
          <li>To comply with legal and accounting obligations — legal obligation.</li>
        </ul>

        <h3>4. Marketing emails & consent</h3>
        <p>We only send marketing or newsletter emails to people who have explicitly opted in. Every marketing email includes an unsubscribe link, and you can opt out at any time — either via that link or by emailing us. Transactional emails related to your account or orders are part of our service and are not marketing.</p>

        <h3>5. Service providers</h3>
        <p>We share data only with providers who help us run the service, under appropriate safeguards: Stripe and PayPal (payment processing), our email delivery provider (transactional and newsletter emails), and our cloud hosting provider. They process data on our behalf and are not permitted to use it for their own purposes.</p>

        <h3>6. Data retention</h3>
        <p>We keep your data only as long as necessary for the purposes above: account and order data for the duration of the business relationship and the applicable legal retention periods (e.g. accounting records), and newsletter data until you unsubscribe.</p>

        <h3>7. Your rights</h3>
        <p>Under the GDPR you have the right to access, rectify, erase, restrict or object to the processing of your personal data, the right to data portability, and the right to withdraw consent at any time. To exercise these rights, contact <strong>info@aumvibrations.com</strong>. You also have the right to lodge a complaint with the French supervisory authority (CNIL).</p>

        <h3>8. Cookies</h3>
        <p>We use essential cookies required for the website and cart to function, and, subject to your choices, analytics cookies to understand how visitors use our site. You can manage or disable cookies at any time through your browser settings.</p>
      `
    },
    'legal-notice': {
      title: 'Legal Notice',
      content: `
        <h2>Site Publisher & Intellectual Property</h2>
        <p>This website is the exclusive property of Mrs Catharina PAWELA MITTAL, micro-entrepreneur, residing at 800 Avenue de la Libération, 62780 Cucq – France (SIRET: 949674329).</p>
        <p>All rights relating to the site, concept and services of www.aumvibrations.com, including texts, logos, graphics, photographs, sound elements, code and design belong exclusively to Mrs Catharina PAWELA MITTAL.</p>
        <h3>Personal Data Protection (GDPR)</h3>
        <p>In accordance with GDPR, users of www.aumvibrations.com have the following rights regarding their personal data:</p>
        <ul>
          <li><strong>Right of access:</strong> Contact us by email with proof of identity.</li>
          <li><strong>Right of rectification:</strong> Request updates if your data is inaccurate.</li>
          <li><strong>Right of deletion & limitation:</strong> Request deletion or restriction of processing.</li>
          <li><strong>Right of opposition:</strong> Object to data processing as per regulations.</li>
        </ul>
        <p>Contact: <strong>info@aumvibrations.com</strong></p>
        <h3>Cookie Management</h3>
        <p>The site uses cookies to facilitate navigation, remember login credentials and save your shopping cart. You can disable cookies at any time via your browser settings.</p>
      `
    },
    guarantee: {
      title: 'Unlimited Exchange Guarantee',
      content: `
        <p class="lead">Want to upgrade, change your note, or simply have a doubt about your first choice? <strong>AumVibrations</strong> offers you the total security of exchanging your 7-metal singing bowl at any time. We take back your bowl at the exact price you paid.</p>
        <p>This is the strong commitment we make to you in order to build a lasting relationship of trust and loyalty.</p>

        <h3>How does it work?</h3>
        <ol class="steps">
          <li><strong>Contact us</strong><br>Send us a message via the site's <a href="/contact">contact form</a> to let us know you'd like to make an exchange.</li>
          <li><strong>Prepare your parcel</strong><br>The bowl must be perfectly protected (ideally in bubble wrap) to avoid any damage during transport. The singing bowl must be accompanied by its cushion, its original stick/mallet, and its <strong>purchase invoice</strong>. <em>(We reserve the right to refuse the exchange if the bowl arrives damaged.)</em></li>
          <li><strong>Secure shipping</strong><br>Go to the La Poste website to print your shipping label. <strong>The parcel must be sent by recorded delivery with the "hand delivery with signature" option</strong> to the following address:
            <address class="address-card">
              <span class="address-name">Catharina PAWELA</span>
              AUM VIBRATIONS<br>
              800 avenue de la Libération<br>
              62780 CUCQ — FRANCE<br>
              <a href="tel:+330755626684">07 55 62 66 84</a>
            </address>
          </li>
        </ol>

        <h3>Validation of your exchange</h3>
        <p>Upon reception and verification of your parcel, we will contact you:</p>
        <ul class="outcomes">
          <li class="outcome-ok"><strong>If the bowl is in perfect condition:</strong> We will immediately send you an electronic store credit for the original value of your bowl. You can use it across the entire site to choose your new sound companion or any other product.</li>
          <li class="outcome-no"><strong>If the bowl is damaged:</strong> In case of chipping, significant scratching, or <em>crackling</em> (altered sound revealing a micro-fracture), the bowl will be returned to you at your expense and the exchange cannot be validated.</li>
        </ul>

        <h3>Conditions reminder</h3>
        <ul class="checks">
          <li>The guarantee is valid <strong>for life</strong> on all our ranges of 7-metal Tibetan singing bowls.</li>
          <li>The bowl must have been purchased on our site and returned in its original condition.</li>
          <li>The return must include: the bowl, the invoice, the cushion, and the stick/mallet.</li>
          <li>Your store credit is <strong>valid for 6 months</strong> on the entire shop.</li>
        </ul>
      `
    },
    'nos-conseils': {
      title: 'Our Buying Guide — Advice, FAQ & Blog',
      content: `
        <p>Welcome to our knowledge base. Here you'll find answers to guide you in using, choosing and understanding your Tibetan singing bowls.</p>
        <h3>1. Are the bowls made of 7 metals and what are they?</h3>
        <p>Yes, our premium bowls are traditionally hammered respecting the ancestral alloy of 7 planetary metals: gold (Sun), silver (Moon), mercury (Mercury), copper (Venus), iron (Mars), tin (Jupiter) and lead (Saturn).</p>
        <p>We work closely with artisan families in India and Nepal who have transmitted this expertise for several generations.</p>
        <h3>2. How to make a Tibetan singing bowl sing?</h3>
        <p><strong>Posture:</strong> Place the bowl flat on its cushion or in your open palm (don't wrap your fingers around the rim).</p>
        <p><strong>Awakening:</strong> Give a gentle strike on the outer rim with the mallet to release the first vibration.</p>
        <p><strong>The song:</strong> Place the stick against the outer rim at about 45°. Rotate slowly with firm, constant pressure. It's the steady friction, not speed, that builds the sound. If it bounces or squeaks, slow down and increase pressure.</p>
        <h3>3. How to choose the right singing bowl?</h3>
        <p><strong>Weight & size:</strong> Small bowls (200g–500g) produce high-pitched sounds for clarity and focus. Large bowls (1kg+) emit deep vibrations that resonate through the body, ideal for grounding.</p>
        <p><strong>Usage:</strong> For meditation or yoga, a medium bowl is perfect. For therapeutic or professional sound massage, choose a set of hand-hammered 7-metal bowls.</p>
        <p><strong>Feeling:</strong> Listen to the audio recordings on our product pages. Let your intuition guide you.</p>
        <h3>4. The 7 Chakras and their musical notes</h3>
        <ul>
          <li><strong>DO (C):</strong> Root Chakra – Grounding, security</li>
          <li><strong>RÉ (D):</strong> Sacral Chakra – Creativity, emotions</li>
          <li><strong>MI (E):</strong> Solar Plexus – Confidence, inner strength</li>
          <li><strong>FA (F):</strong> Heart Chakra – Love, compassion</li>
          <li><strong>SOL (G):</strong> Throat Chakra – Communication, expression</li>
          <li><strong>LA (A):</strong> Third Eye – Intuition, mental clarity</li>
          <li><strong>SI (B):</strong> Crown Chakra – Spirituality, connection</li>
        </ul>
        <h3>5. How to clean a Tibetan singing bowl?</h3>
        <p>Use warm soapy water, a little white vinegar or lemon juice with a soft non-abrasive cloth. Always rinse thoroughly and dry immediately to prevent oxidation. Never store your bowls in a humid environment.</p>
      `
    },
    'nos-formations': {
      title: 'Training & Workshops',
      content: `
        <p><em>Transmitting the ancestral art of sound and vibration</em></p>
        <p>Beyond our shop, we are passionate about sharing the keys to sound therapy and traditional wellness practices. We offer certified training programs and introductory workshops dedicated to Tibetan singing bowls, sacred sound instruments and the power of mantras.</p>
        <p>Whether you are a wellness professional seeking new skills or simply looking to enrich your personal practice, our programs are designed to transmit authentic, theoretical and practical knowledge.</p>
        <h3>Our learning areas</h3>
        <ul>
          <li><strong>Sound Therapy & Tibetan Bowls:</strong> Learn the art of sound massage, vibrational assessment, use of the 7 metals and energy centre harmonisation.</li>
          <li><strong>Vibratory Instruments:</strong> Explore other sacred tools (gongs, tingsha cymbals, etc.) to create immersive sound journeys.</li>
          <li><strong>Yoga of Sound & Mantras:</strong> Discover the power of the voice, traditional mantra chanting and connection to the primordial vibration.</li>
        </ul>
        <h3>Upcoming sessions & Registration</h3>
        <p>Our training takes place in small groups to ensure high-quality guidance and immersive practice. Places are limited – contact us now for upcoming dates and detailed programme information.</p>
        <p><strong>Phone:</strong> 07 55 62 68 64<br><strong>Email:</strong> info@aumvibrations.com<br>Or via our <a href="/contact">contact form</a>.</p>
        <h3>Professional funding (Qualiopi & OPCO)</h3>
        <p>If you are an employee, freelancer or healthcare professional and wish to have your training funded by your employer or OPCO (via our Qualiopi certification process), please contact us. We will be happy to assist with administrative procedures.</p>
      `
    },
    'qui-nous-sommes': {
      title: 'About Us',
      content: `
        <h2>Who are we?</h2>
        <h3>Welcome to AumVibrations</h3>
        <p>AumVibrations is born from our own life journey, deeply nourished by yoga, Ayurveda and ancestral traditions.</p>
        <p>We are Catharina and Arpit, two people passionate about yoga, meditation and natural wellness. From two rich and complementary cultures – India and France – we have shared the same path for nearly 20 years: harmony, wisdom and care through authentic practices.</p>
        <p>Arpit grew up in India, immersed from a young age in yogic and Ayurvedic culture. Settled in France since 2008, he teaches yoga and passionately transmits his expertise in sound therapy and meditation.</p>
        <p>Catharina has been a yoga teacher for over 10 years. Driven by a love of natural remedies and a lifestyle in harmony with nature, she walks alongside Arpit every day.</p>
        <h3>Why this shop?</h3>
        <p>We often found that our students felt lost when looking for quality Tibetan bowls and yoga accessories at fair prices. With AumVibrations, we aim to offer carefully selected objects to accompany your practice and support you on your path.</p>
        <p>More than a shop, AumVibrations reflects our daily life: simple, conscious living inspired by yogic philosophy. We select each piece directly with passionate artisans in India and Nepal, ensuring total authenticity and quality.</p>
        <h3>Why "AumVibrations"?</h3>
        <p>The sound AUM is the universal symbol of unity, of the primordial sound. Through AumVibrations, our wish is that each object we share becomes an anchor to reconnect with yourself.</p>
        <h3>Our commitments</h3>
        <ul>
          <li><strong>Authenticity:</strong> Only high-quality artisanal products.</li>
          <li><strong>Ethics:</strong> Direct support for local artisans in India and Nepal.</li>
          <li><strong>Sharing:</strong> Sincere and caring guidance on your wellness journey.</li>
        </ul>
        <h3>Unlimited exchange guarantee</h3>
        <p>We are so confident in the quality of our Tibetan singing bowls that we offer an unlimited exchange guarantee over time on all our hand-hammered 7-metal singing bowls. Each bowl comes with an official Certificate of Authenticity.</p>
      `
    },
    'essayer-bols': {
      title: 'Try Our Tibetan Bowls – By Appointment',
      content: `
        <p class="lead">Prefer to hear the song of a bowl and feel its resonance in your hands before making your decision?</p>
        <p>We welcome you with joy at our <strong>AumVibrations</strong> studio for a personalised trial session. To offer you a premium experience, we receive you exclusively by appointment at our Cucq address (62780). Our space is a private and serene reception area (not a traditional shop) — these meetings are entirely dedicated to discovery, listening and selection of your future sacred instruments.</p>

        <h3>A privileged moment, without rush</h3>
        <p>Finding the instrument or object that vibrates in unison with you takes time. When we set a date together, that moment is entirely reserved for you. You enjoy a calm atmosphere, conducive to feeling, while benefiting from our guidance and practitioner advice.</p>

        <h3>How to book your moment?</h3>
        <p>To plan your visit and come choose your pieces, simply contact us by phone or email:</p>
        <div class="contact-cards">
          <a class="contact-card" href="tel:+330755626684">
            <span class="contact-card-label">Phone</span>
            <span class="contact-card-value">07 55 62 66 84</span>
          </a>
          <a class="contact-card" href="mailto:info@aumvibrations.com">
            <span class="contact-card-label">Email</span>
            <span class="contact-card-value">info&#64;aumvibrations.com</span>
          </a>
        </div>
      `
    }
  },
  fr: {
    payments: {
      title: 'Paiement sécurisé',
      content: `
        <h2>Le service 3D Secure – La sécurité de vos achats par internet</h2>
        <h3>Une authentification plus forte pour votre sécurité</h3>
        <p>Visa et MasterCard ont mis en place le programme « 3D Secure » (3DS) pour lutter contre la fraude. Pendant la transaction, le porteur de la carte bancaire est dirigé vers la page de paiement de sa banque où il doit saisir une donnée d'identification.</p>
        <p>Cette sécurisation est matérialisée par la présence des logos Visa Secure ou Mastercard Identity Check.</p>
        <h3>Autres modes de règlement</h3>
        <ul>
          <li><strong>Carte bancaire</strong> (via le module Stripe – sécurisé et crypté)</li>
          <li><strong>Virement bancaire</strong> (nous contacter)</li>
          <li><strong>PayPal</strong></li>
        </ul>
        <p>Pour plus d'informations, consultez les <a href="/info/terms">conditions générales de vente</a>.</p>
      `
    },
    shipping: {
      title: 'Livraisons et retours',
      content: `
        <h3>Le transport de votre colis</h3>
        <p>Les frais de port sont calculés automatiquement en fonction de votre adresse de livraison et du poids des articles sélectionnés. <strong>Les frais de port sont offerts pour les commandes à plus de 200€ d'achats</strong> (France Métropolitaine uniquement).</p>
        <p>Les colis sont généralement expédiés en 24-48h après réception de votre paiement.</p>
        <h3>Mode d'expédition</h3>
        <ul>
          <li>Livraison à domicile en Colissimo en France Métropolitaine, Corse, DOM-TOM et étranger.</li>
          <li><strong>Retrait gratuit en boutique</strong> à notre atelier de Cucq (800 avenue de la Libération, 62780 Cucq) — sur rendez-vous (RDV) uniquement. Choisissez « Retrait en boutique » lors du paiement, aucun frais de port n'est appliqué.</li>
        </ul>
        <p>Nous vous fournirons dès que possible un lien pour suivre en ligne la livraison de votre colis.</p>
        <p>Les frais d'expédition comprennent l'emballage, la manutention et les frais postaux. Nous vous conseillons de regrouper vos achats en une unique commande. Un soin particulier est apporté aux colis contenant des produits fragiles.</p>
        <h3>Procédure de retour</h3>
        <p>Si vous souhaitez effectuer un retour, merci de nous contacter au préalable : <strong>07 55 62 68 64</strong> ou <strong>info@aumvibrations.com</strong>.</p>
        <p>Si votre produit est abîmé ou défectueux, envoyez-nous une photo par email et nous vous proposerons des solutions (échange, avoir, remboursement).</p>
        <p>Si vous regrettez simplement votre achat, les frais de retour seront à votre charge (délai légal de rétractation : 14 jours). Adresse de retour :</p>
        <p><strong>AumVibrations – Catharina PAWELA MITTAL<br>800 avenue de la libération<br>62780 Cucq</strong></p>
        <h3>Garantie Échange Illimité</h3>
        <p>Chez AumVibrations, nous sommes tellement convaincus de la qualité de nos instruments que nous vous offrons une sécurité absolue. Vous souhaitez monter en gamme, changer de note, évoluer vers un autre bol ? Nous reprenons votre bol 7 métaux au prix exact où vous l'avez payé. Voir notre page <a href="/info/guarantee">Garantie Échange Illimité</a>.</p>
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
          <li>Contactez-nous à info@aumvibrations.com</li>
          <li>Nous vous enverrons une autorisation de retour</li>
          <li>Renvoyez l'article dans son emballage d'origine</li>
          <li>Le remboursement sera effectué sous 5 à 7 jours ouvrés</li>
        </ol>
        <h3>Articles endommagés</h3>
        <p>Si votre article arrive endommagé, contactez-nous sous 48 heures avec des photos et nous organiserons un remplacement immédiat.</p>
      `
    },
    terms: {
      title: 'Conditions générales de vente',
      content: `
        <h3>Dispositions générales</h3>
        <p>Le site web www.aumvibrations.com a été conçu par Mme Catharina PAWELA MITTAL, auto-entrepreneur (SIRET : 949674329). Sauf autorisation préalable, il est interdit de copier ou de télécharger tout ou partie du site.</p>
        <h3>Article 1 : Les conditions générales de vente</h3>
        <p>Les présentes conditions s'appliquent entre Mme Catharina PAWELA MITTAL, demeurant au 800 Avenue de la Libération, 62780 Cucq – France, et toute personne effectuant un achat via www.aumvibrations.com. Toute commande implique l'acceptation des présentes conditions.</p>
        <h3>Article 5 : Expéditions et Livraisons</h3>
        <p>Les produits sont livrés à l'adresse indiquée sur le formulaire de commande. Vérifiez l'exactitude avant validation. Envois via La Poste (Colissimo avec suivi). Expédition sous 2 jours ouvrés. Livraison offerte dès 200€ (France Métropolitaine).</p>
        <h3>Article 10 : Modes de Paiement</h3>
        <p>Carte Bancaire (SSL via Stripe), PayPal, virement bancaire (sur demande).</p>
        <h3>Article 12 : Prix et Taxes</h3>
        <p>Prix en euros, hors frais de port. TVA non applicable (art. 293 B du CGI – statut micro-entrepreneur).</p>
        <h3>Article 13 : Réclamations et Retours</h3>
        <p>Ouvrez votre colis en présence du livreur. Signalez toute avarie immédiatement. Les erreurs de livraison doivent être signalées par email le jour même ou le premier jour ouvré suivant.</p>
        <h3>Article 15 : Droit de rétractation</h3>
        <p>Délai de 14 jours calendaires à compter de la réception. Retour à vos frais, dans l'emballage d'origine, en parfait état avec accessoires (maillet, coussin). Remboursement sous 14 jours après réception et contrôle.</p>
        <h3>Article 17 : Litiges</h3>
        <p>Conditions soumises à la loi française. En cas de litige, solution amiable en priorité. À défaut, tribunal compétent : Boulogne-sur-Mer.</p>
      `
    },
    privacy: {
      title: 'Politique de confidentialité',
      content: `
        <p><em>Dernière mise à jour : juin 2026</em></p>

        <h3>1. Qui sommes-nous (Responsable de traitement)</h3>
        <p>Le site www.aumvibrations.com est exploité par Mme Catharina PAWELA MITTAL (AumVibrations), micro-entrepreneur, 800 Avenue de la Libération, 62780 Cucq, France (SIRET : 949674329). Pour toute demande relative à vos données, contactez-nous à <strong>info@aumvibrations.com</strong>.</p>

        <h3>2. Données que nous collectons</h3>
        <ul>
          <li>Identité et coordonnées (nom, email, adresse postale, téléphone) lors de la création de compte, d'une commande, de l'inscription à la newsletter ou d'une prise de contact ;</li>
          <li>Détails de commande et de transaction (articles achetés, montants, adresse de livraison) ;</li>
          <li>Informations de paiement — traitées de manière sécurisée par nos prestataires (Stripe, PayPal). Nous ne stockons jamais vos données bancaires complètes sur nos serveurs ;</li>
          <li>Données techniques et d'usage (adresse IP, navigateur, pages visitées) via les cookies.</li>
        </ul>

        <h3>3. Comment et pourquoi nous utilisons vos données (bases légales)</h3>
        <ul>
          <li>Traiter, livrer et gérer vos commandes et assurer le support client — exécution du contrat ;</li>
          <li>Envoyer les emails transactionnels (vérification de compte, réinitialisation de mot de passe, confirmations de commande, suivi d'expédition) — exécution du contrat ;</li>
          <li>Envoyer des newsletters et communications marketing — uniquement avec votre consentement préalable, révocable à tout moment ;</li>
          <li>Exploiter, sécuriser et améliorer notre site — intérêt légitime ;</li>
          <li>Respecter nos obligations légales et comptables — obligation légale.</li>
        </ul>

        <h3>4. Emails marketing & consentement</h3>
        <p>Nous n'envoyons des emails marketing ou des newsletters qu'aux personnes qui y ont explicitement consenti. Chaque email marketing contient un lien de désinscription, et vous pouvez vous désinscrire à tout moment — via ce lien ou en nous écrivant. Les emails transactionnels liés à votre compte ou vos commandes font partie de notre service et ne sont pas du marketing.</p>

        <h3>5. Prestataires</h3>
        <p>Nous ne partageons vos données qu'avec des prestataires qui nous aident à fournir le service, avec les garanties appropriées : Stripe et PayPal (traitement des paiements), notre prestataire d'envoi d'emails (emails transactionnels et newsletter) et notre hébergeur cloud. Ils traitent les données pour notre compte et ne sont pas autorisés à les utiliser à leurs propres fins.</p>

        <h3>6. Conservation des données</h3>
        <p>Nous conservons vos données uniquement le temps nécessaire aux finalités ci-dessus : les données de compte et de commande pendant la durée de la relation commerciale et les durées légales de conservation applicables (ex. pièces comptables), et les données de newsletter jusqu'à votre désinscription.</p>

        <h3>7. Vos droits</h3>
        <p>Conformément au RGPD, vous disposez des droits d'accès, de rectification, d'effacement, de limitation et d'opposition au traitement de vos données, du droit à la portabilité, et du droit de retirer votre consentement à tout moment. Pour exercer ces droits, contactez <strong>info@aumvibrations.com</strong>. Vous avez également le droit d'introduire une réclamation auprès de la CNIL.</p>

        <h3>8. Cookies</h3>
        <p>Nous utilisons des cookies essentiels nécessaires au fonctionnement du site et du panier, et, selon vos choix, des cookies analytiques pour comprendre l'utilisation du site. Vous pouvez gérer ou désactiver les cookies à tout moment via les paramètres de votre navigateur.</p>
      `
    },
    'legal-notice': {
      title: 'Mentions légales',
      content: `
        <h2>Éditeur du Site et Propriété intellectuelle</h2>
        <p>Ce site internet est la propriété exclusive de Mme Catharina PAWELA MITTAL, micro-entrepreneur, résidant au 800 Avenue de la Libération, 62780 Cucq – France (SIRET : 949674329).</p>
        <p>Tous les droits relatifs au site, au concept et aux services de www.aumvibrations.com, incluant les textes, logos, créations graphiques, photographies, éléments sonores, arborescence, codes et chartes graphiques appartiennent exclusivement à Mme Catharina PAWELA MITTAL.</p>
        <h3>Protection des données personnelles (RGPD)</h3>
        <p>En application du RGPD, les utilisateurs disposent des droits suivants :</p>
        <ul>
          <li><strong>Droit d'accès :</strong> Écrivez-nous par e-mail avec une preuve d'identité.</li>
          <li><strong>Droit de rectification :</strong> Demandez la mise à jour de données inexactes.</li>
          <li><strong>Droit de suppression et de limitation :</strong> Demandez la suppression ou la restriction du traitement.</li>
          <li><strong>Droit d'opposition :</strong> Opposez-vous au traitement dans les cas prévus par la réglementation.</li>
        </ul>
        <p>Contact : <strong>info@aumvibrations.com</strong></p>
        <h3>Gestion des Cookies</h3>
        <p>Le site utilise des cookies pour faciliter la navigation, mémoriser vos identifiants et sauvegarder votre panier. Vous pouvez désactiver les cookies à tout moment via les paramètres de votre navigateur.</p>
      `
    },
    guarantee: {
      title: 'Garantie échange illimité',
      content: `
        <p class="lead">Vous souhaitez monter en gamme, changer de note ou vous avez simplement un doute sur votre premier choix ? <strong>AumVibrations</strong> vous offre la sécurité totale d'échanger votre bol chantant 7 métaux à n'importe quel moment. Nous reprenons votre bol au prix exact où vous l'avez payé.</p>
        <p>C'est l'engagement fort que nous prenons auprès de vous pour bâtir une relation de confiance et de fidélité durable.</p>

        <h3>Comment ça fonctionne ?</h3>
        <ol class="steps">
          <li><strong>Contactez-moi</strong><br>Envoyez-moi un message via le <a href="/contact">formulaire de contact</a> du site pour m'informer de votre souhait d'échange.</li>
          <li><strong>Préparez votre colis</strong><br>Le bol doit être parfaitement protégé (idéalement dans du papier bulle) pour éviter toute avarie durant le transport. Le bol chantant doit obligatoirement être accompagné de son coussin, de son bâton/maillet d'origine, ainsi que de sa <strong>facture d'achat</strong>. <em>(Je me réserve le droit de refuser l'échange si le bol arrive endommagé.)</em></li>
          <li><strong>Expédition sécurisée</strong><br>Rendez-vous sur le site de La Poste pour imprimer votre étiquette de transport. <strong>Le colis doit impérativement être envoyé en recommandé avec option « remis contre signature »</strong> à l'adresse suivante :
            <address class="address-card">
              <span class="address-name">Catharina PAWELA</span>
              AUM VIBRATIONS<br>
              800 avenue de la Libération<br>
              62780 CUCQ — FRANCE<br>
              <a href="tel:+330755626684">07 55 62 66 84</a>
            </address>
          </li>
        </ol>

        <h3>La validation de votre échange</h3>
        <p>Dès réception et vérification de votre colis, je vous contacte :</p>
        <ul class="outcomes">
          <li class="outcome-ok"><strong>Si le bol est en parfait état :</strong> Je vous transmets immédiatement un bon d'achat électronique de la valeur d'origine de votre bol. Vous pourrez l'utiliser sur l'ensemble du site pour choisir votre nouveau compagnon sonore ou tout autre produit.</li>
          <li class="outcome-no"><strong>Si le bol est endommagé :</strong> En cas d'éclat, de rayure importante ou de <em>grésillement</em> (sonorité altérée révélant une micro-fêlure), le bol vous sera réexpédié à votre charge et l'échange ne pourra pas être validé.</li>
        </ul>

        <h3>Rappel des conditions d'application</h3>
        <ul class="checks">
          <li>La garantie est valable <strong>à vie</strong> sur toutes nos gammes de bols tibétains 7 métaux.</li>
          <li>Le bol doit obligatoirement avoir été acheté sur notre site et être restitué dans son état d'origine.</li>
          <li>Le retour doit inclure : le bol, la facture, le coussin et le bâton/maillet.</li>
          <li>Votre bon de réduction est <strong>valable pendant 6 mois</strong> sur l'ensemble de la boutique.</li>
        </ul>
      `
    },
    'nos-conseils': {
      title: 'Notre Guide d\'Achat — Conseils, FAQ & Blog',
      content: `
        <p>Bienvenue dans notre espace de partage. Vous trouverez ici toutes les réponses pour vous guider dans l'utilisation, le choix et la compréhension de vos bols tibétains.</p>
        <h3>1. Les bols sont-ils en 7 métaux et quels sont ces métaux ?</h3>
        <p>Oui, nos bols de qualité supérieure sont martelés de façon traditionnelle en respectant l'alliage ancestral des 7 métaux planétaires : l'or (Soleil), l'argent (Lune), le mercure (Mercure), le cuivre (Vénus), le fer (Mars), l'étain (Jupiter) et le plomb (Saturne).</p>
        <p>Nous travaillons étroitement avec des familles d'artisans en Inde et au Népal qui transmettent ce savoir-faire depuis plusieurs générations.</p>
        <h3>2. Comment faire chanter un bol tibétain ?</h3>
        <p><strong>La posture :</strong> Posez le bol bien à plat sur son coussin support ou dans la paume de votre main ouverte (ne pas entourer les parois avec vos doigts).</p>
        <p><strong>L'éveil :</strong> Donnez un léger coup feutré sur le bord extérieur avec le maillet.</p>
        <p><strong>Le chant :</strong> Placez le bâton contre le bord extérieur (incliné à ~45°). Tournez lentement avec une pression ferme et constante. C'est la friction régulière, et non la vitesse, qui fait monter le chant. Si le bâton sautille ou grince, ralentissez et augmentez la pression.</p>
        <h3>3. Comment bien choisir son bol tibétain ?</h3>
        <p><strong>Le poids et la taille :</strong> Petits bols (200g–500g) = sons aigus pour la concentration. Grands bols (1kg+) = vibrations graves et profondes pour l'ancrage.</p>
        <p><strong>L'usage :</strong> Méditation/yoga = bol moyen. Pratique thérapeutique = set de bols 7 métaux martelés.</p>
        <p><strong>Le ressenti :</strong> Écoutez les enregistrements sur nos fiches produits. Laissez-vous guider par votre intuition.</p>
        <h3>4. La correspondance des 7 Chakras avec les 7 notes</h3>
        <ul>
          <li><strong>DO :</strong> Chakra Racine (Muladhara) – Ancrage, sécurité</li>
          <li><strong>RÉ :</strong> Chakra Sacré (Svadhisthana) – Créativité, émotions</li>
          <li><strong>MI :</strong> Plexus Solaire (Manipura) – Confiance, force intérieure</li>
          <li><strong>FA :</strong> Chakra du Cœur (Anahata) – Amour, compassion</li>
          <li><strong>SOL :</strong> Chakra de la Gorge (Vishuddha) – Communication, expression</li>
          <li><strong>LA :</strong> Troisième Œil (Ajna) – Intuition, clarté mentale</li>
          <li><strong>SI :</strong> Chakra Couronne (Sahasrara) – Spiritualité, connexion</li>
        </ul>
        <h3>5. Comment nettoyer un bol chantant tibétain ?</h3>
        <p>Utilisez de l'eau tiède savonneuse, un peu de vinaigre blanc ou du jus de citron avec un chiffon doux non abrasif. Rincez abondamment et séchez immédiatement pour éviter l'oxydation. Ne stockez jamais vos bols dans un environnement humide.</p>
      `
    },
    'nos-formations': {
      title: 'Nos Formations & Ateliers',
      content: `
        <p><em>Transmettre l'art ancestral du son et de la vibration</em></p>
        <p>Au-delà de notre boutique, nous avons à cœur de partager avec vous les clés de la sonothérapie et des pratiques traditionnelles de bien-être. Nous proposons des formations certifiantes ainsi que des ateliers d'initiation dédiés aux bols tibétains, aux instruments sonores sacrés et à la puissance des mantras.</p>
        <p>Que vous soyez professionnel du bien-être en quête de reconversion ou simplement désireux d'enrichir votre pratique personnelle, nos programmes sont conçus pour vous transmettre un savoir-faire authentique.</p>
        <h3>🌸 Nos univers d'apprentissage</h3>
        <ul>
          <li><strong>La Sonothérapie & les Bols Tibétains :</strong> Apprenez l'art du massage sonore, l'évaluation vibratoire, l'utilisation des 7 métaux et l'harmonisation des centres énergétiques.</li>
          <li><strong>Les Instruments Vibratoires :</strong> Explorez le maniement d'autres outils sacrés (gongs, cymbales tingsha, etc.) pour créer des voyages sonores immersifs.</li>
          <li><strong>Le Yoga du Son & les Mantras :</strong> Découvrez la puissance de la voix, le chant des mantras traditionnels et la connexion à la vibration primordiale.</li>
        </ul>
        <h3>📅 Prochaines sessions & Inscriptions</h3>
        <p>Nos formations se déroulent en petits groupes pour un accompagnement de haute qualité. Les places étant limitées, contactez-nous dès maintenant :</p>
        <p><strong>Téléphone :</strong> 07 55 62 68 64<br><strong>E-mail :</strong> info@aumvibrations.com<br>Ou via notre <a href="/contact">formulaire de contact</a>.</p>
        <h3>💡 Financement professionnel (Qualiopi & OPCO)</h3>
        <p>Si vous êtes salarié, indépendant ou professionnel libéral et que vous souhaitez faire financer votre formation par votre employeur ou par votre OPCO (grâce à notre démarche de certification Qualiopi), contactez-nous. Nous vous accompagnerons avec plaisir dans vos démarches administratives.</p>
      `
    },
    'qui-nous-sommes': {
      title: 'Qui sommes-nous ?',
      content: `
        <h3>Bienvenue chez AumVibrations</h3>
        <p>AumVibrations est le fruit de notre propre parcours de vie, profondément nourri par le yoga, l'Ayurveda et les traditions ancestrales.</p>
        <p>Nous sommes Catharina et Arpit, deux passionnés de yoga, de méditation et de bien-être naturel. Issus de deux cultures riches et complémentaires – l'Inde et la France –, nous partageons depuis près de 20 ans la même voie : celle de l'harmonie, de la sagesse et du soin à travers des pratiques authentiques.</p>
        <p>Arpit a grandi en Inde, plongé dès son plus jeune âge au cœur de la culture yogique et ayurvédique. Installé en France depuis 2008, il enseigne le yoga et transmet avec passion son expertise en sonothérapie et en méditation.</p>
        <p>Catharina, quant à elle, est professeur de yoga depuis plus de 10 ans. Animée par l'amour des soins naturels, des remèdes traditionnels et d'un mode de vie en harmonie avec la nature.</p>
        <h3>Pourquoi cette boutique ?</h3>
        <p>Nous avons souvent constaté que nos élèves se sentaient perdus lorsqu'ils cherchaient des bols tibétains et des accessoires de yoga de qualité à des prix justes. Avec AumVibrations, nous avons à cœur de vous proposer des objets rigoureusement sélectionnés pour accompagner votre pratique.</p>
        <p>Plus qu'une simple boutique, AumVibrations est le reflet de notre quotidien : un mode de vie simple, conscient et inspiré par les philosophies yogiques. Nous sélectionnons chaque pièce en lien direct avec des artisans passionnés en Inde et au Népal.</p>
        <h3>Pourquoi "AumVibrations" ?</h3>
        <p>Le son AUM est le symbole universel de l'unité, du son primordial. À travers AumVibrations, notre souhait est que chaque objet que nous vous transmettons devienne un ancrage pour vous reconnecter à vous-même.</p>
        <h3>Nos Engagements</h3>
        <ul>
          <li><strong>Authenticité :</strong> Vous offrir uniquement des produits artisanaux de haute qualité.</li>
          <li><strong>Éthique :</strong> Valoriser et soutenir directement le savoir-faire des artisans locaux en Inde et au Népal.</li>
          <li><strong>Partage :</strong> Vous accompagner avec sincérité et bienveillance dans votre quête de bien-être naturel.</li>
        </ul>
        <h3>Garantie unique : L'échange illimité dans le temps</h3>
        <p>Nous sommes tellement confiants dans la qualité de nos bols tibétains que nous vous proposons une garantie d'échange illimitée dans le temps sur tous nos bols chantants 7 métaux martelés. Chaque bol est accompagné de son Certificat d'Authenticité officiel.</p>
      `
    },
    'essayer-bols': {
      title: 'Venez essayer nos Bols Tibétains sur Rendez-vous',
      content: `
        <p class="lead">Vous préférez écouter le chant d'un bol et ressentir sa résonance dans vos mains avant de vous décider ?</p>
        <p>Nous vous accueillons avec joie au sein de notre studio <strong>AumVibrations</strong> pour une séance d'essai personnalisée. Afin de vous offrir une expérience privilégiée, nous vous recevons exclusivement sur rendez-vous à notre adresse de Cucq (62780). Notre espace étant un lieu d'accueil privé et serein (et non un magasin traditionnel), ces rencontres sont entièrement dédiées à la découverte, à l'écoute et à la sélection de vos futurs instruments sacrés.</p>

        <h3>Un moment privilégié, sans précipitation</h3>
        <p>Trouver l'instrument ou l'objet qui vibre à l'unisson avec vous demande du temps. Lorsque nous fixons une date ensemble, ce moment vous est entièrement réservé. Vous profitez ainsi d'une atmosphère calme, propice au ressenti, tout en bénéficiant de notre accompagnement et de nos conseils de praticiens.</p>

        <h3>Comment réserver votre moment ?</h3>
        <p>Pour planifier votre visite et venir choisir vos pièces, contactez-nous simplement par téléphone ou par e-mail :</p>
        <div class="contact-cards">
          <a class="contact-card" href="tel:+330755626684">
            <span class="contact-card-label">Téléphone</span>
            <span class="contact-card-value">07 55 62 66 84</span>
          </a>
          <a class="contact-card" href="mailto:info@aumvibrations.com">
            <span class="contact-card-label">E-mail</span>
            <span class="contact-card-value">info&#64;aumvibrations.com</span>
          </a>
        </div>
      `
    }
  }
};

@Component({
  selector: 'app-info',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  template: `
    <div class="info-page">
      <header class="info-hero">
        <div class="info-hero-inner">
          <span class="info-hero-eyebrow">AumVibrations</span>
          <h1>{{ pageContent?.title }}</h1>
        </div>
      </header>
      <section class="info-wrapper">
        <div class="info-content" [innerHTML]="pageContent?.content"></div>
      </section>
    </div>
  `,
  styles: [`
    .info-page {
      padding-bottom: 3rem;
    }

    /* ---------- Hero ---------- */
    .info-hero {
      background: linear-gradient(135deg, var(--sage) 0%, #3d5949 100%);
      padding: 3.25rem 1.5rem 4.75rem;
      text-align: center;
    }
    .info-hero-inner {
      max-width: 780px;
      margin: 0 auto;
    }
    .info-hero-eyebrow {
      display: inline-block;
      font-size: 0.72rem;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: var(--sand);
      margin-bottom: 0.75rem;
    }
    .info-hero h1 {
      margin: 0;
      color: #fff;
      font-size: clamp(1.6rem, 4vw, 2.4rem);
      line-height: 1.2;
      font-weight: 600;
      letter-spacing: -0.01em;
    }

    /* ---------- Card ---------- */
    .info-wrapper {
      max-width: 820px;
      margin: -3rem auto 0;
      padding: 2.75rem 3rem;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      box-shadow: 0 10px 40px rgba(27, 20, 17, 0.08);
    }
    .info-content {
      line-height: 1.75;
      color: var(--deep);
      font-size: 1rem;
    }
    .info-content > *:first-child { margin-top: 0; }
    .info-content > *:last-child { margin-bottom: 0; }
    .info-content p { margin: 0 0 1.15rem; }

    /* ---------- Typography ---------- */
    .info-content .lead {
      font-size: 1.12rem;
      line-height: 1.65;
      color: var(--earth);
      padding-bottom: 1.25rem;
      margin-bottom: 1.5rem;
      border-bottom: 1px solid var(--border);
    }
    .info-content h2 {
      margin: 2.25rem 0 1rem;
      color: var(--sage);
      font-size: 1.45rem;
      line-height: 1.3;
      font-weight: 600;
    }
    .info-content h3 {
      display: flex;
      align-items: baseline;
      gap: 0.6rem;
      margin: 2rem 0 0.9rem;
      color: var(--earth);
      font-size: 1.18rem;
      line-height: 1.35;
      font-weight: 600;
    }
    .info-content h3::before {
      content: '';
      flex: 0 0 auto;
      width: 3px;
      height: 1em;
      border-radius: 2px;
      background: var(--sand);
      transform: translateY(0.1em);
    }
    .info-content em { color: var(--earth); }

    /* ---------- Links ---------- */
    .info-content a {
      color: var(--sage);
      font-weight: 500;
      text-decoration: none;
      border-bottom: 1.5px solid rgba(78, 110, 93, 0.35);
      transition: color 0.18s ease, border-color 0.18s ease;
    }
    .info-content a:hover,
    .info-content a:focus-visible {
      color: var(--accent-dark);
      border-bottom-color: var(--accent);
    }
    .info-content a:focus-visible {
      outline: 2px solid var(--sage);
      outline-offset: 3px;
      border-radius: 2px;
    }

    /* ---------- Generic lists ---------- */
    .info-content ul,
    .info-content ol {
      margin: 1.15rem 0;
      padding-left: 1.35rem;
    }
    .info-content li { margin-bottom: 0.6rem; }
    .info-content li::marker { color: var(--sage); }

    /* ---------- Numbered steps ---------- */
    .info-content ol.steps {
      list-style: none;
      counter-reset: step;
      margin: 1.5rem 0;
      padding: 0;
      display: grid;
      gap: 0.85rem;
    }
    .info-content ol.steps > li {
      counter-increment: step;
      position: relative;
      margin: 0;
      padding: 1.15rem 1.25rem 1.15rem 3.9rem;
      background: var(--mist);
      border: 1px solid var(--border);
      border-radius: 12px;
    }
    .info-content ol.steps > li::before {
      content: counter(step);
      position: absolute;
      top: 1.1rem;
      left: 1.15rem;
      width: 2rem;
      height: 2rem;
      display: grid;
      place-items: center;
      border-radius: 50%;
      background: var(--sage);
      color: #fff;
      font-size: 0.9rem;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .info-content ol.steps > li > strong:first-child {
      color: var(--earth);
      font-size: 1.02rem;
    }

    /* ---------- Checklist ---------- */
    .info-content ul.checks {
      list-style: none;
      padding: 0;
      margin: 1.25rem 0;
      display: grid;
      gap: 0.7rem;
    }
    .info-content ul.checks > li {
      position: relative;
      margin: 0;
      padding-left: 1.9rem;
    }
    .info-content ul.checks > li::before {
      content: '\\2713';
      position: absolute;
      left: 0;
      top: 0.08em;
      width: 1.25rem;
      height: 1.25rem;
      display: grid;
      place-items: center;
      border-radius: 50%;
      background: rgba(78, 110, 93, 0.12);
      color: var(--sage);
      font-size: 0.72rem;
      font-weight: 700;
    }

    /* ---------- Outcome callouts ---------- */
    .info-content ul.outcomes {
      list-style: none;
      padding: 0;
      margin: 1.25rem 0;
      display: grid;
      gap: 0.85rem;
    }
    .info-content ul.outcomes > li {
      margin: 0;
      padding: 1.05rem 1.25rem;
      border-radius: 12px;
      border: 1px solid var(--border);
      border-left-width: 4px;
      background: var(--mist);
    }
    .info-content ul.outcomes > li.outcome-ok {
      border-left-color: var(--sage);
    }
    .info-content ul.outcomes > li.outcome-no {
      border-left-color: var(--danger);
    }

    /* ---------- Address block ---------- */
    .info-content .address-card {
      display: block;
      margin: 1rem 0 0.25rem;
      padding: 1rem 1.15rem;
      background: var(--surface);
      border: 1px dashed var(--border);
      border-radius: 10px;
      font-style: normal;
      line-height: 1.6;
    }
    .info-content .address-card .address-name {
      display: block;
      font-weight: 700;
      color: var(--earth);
      letter-spacing: 0.01em;
    }

    /* ---------- Contact cards ---------- */
    .info-content .contact-cards {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 0.9rem;
      margin: 1.5rem 0 0.5rem;
    }
    .info-content .contact-card {
      display: flex;
      flex-direction: column;
      gap: 0.3rem;
      padding: 1.15rem 1.25rem;
      background: var(--mist);
      border: 1px solid var(--border);
      border-bottom: 1px solid var(--border);
      border-radius: 12px;
      text-decoration: none;
      transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
    }
    .info-content .contact-card:hover,
    .info-content .contact-card:focus-visible {
      transform: translateY(-2px);
      border-color: var(--sage);
      box-shadow: 0 8px 22px rgba(27, 20, 17, 0.09);
    }
    .info-content .contact-card-label {
      font-size: 0.72rem;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: var(--sage);
      font-weight: 600;
    }
    .info-content .contact-card-value {
      font-size: 1.05rem;
      font-weight: 600;
      color: var(--earth);
      overflow-wrap: anywhere;
    }

    /* ---------- Tables ---------- */
    .info-content table {
      width: 100%;
      border-collapse: collapse;
      margin: 1.25rem 0;
      font-size: 0.95rem;
    }
    .info-content th,
    .info-content td {
      border: 1px solid var(--border);
      padding: 0.7rem 0.85rem;
      text-align: left;
    }
    .info-content th {
      background: var(--mist);
      color: var(--earth);
      font-weight: 600;
    }

    /* ---------- Responsive ---------- */
    @media (max-width: 720px) {
      .info-wrapper {
        padding: 2rem 1.5rem;
        margin-left: 1rem;
        margin-right: 1rem;
      }
    }
    @media (max-width: 600px) {
      .info-hero {
        padding: 2.25rem 1.25rem 3.75rem;
      }
      .info-wrapper {
        margin: -2.5rem 0.75rem 0;
        padding: 1.6rem 1.15rem;
        border-radius: 14px;
      }
      .info-content {
        line-height: 1.7;
        overflow-wrap: anywhere;
      }
      .info-content .lead { font-size: 1.05rem; }
      .info-content h2 { font-size: 1.25rem; }
      .info-content h3 { font-size: 1.08rem; }
      .info-content ol.steps > li {
        padding: 1rem 1rem 1rem 1rem;
      }
      .info-content ol.steps > li::before {
        position: static;
        margin-bottom: 0.6rem;
      }
      .info-content ul,
      .info-content ol { padding-left: 1.2rem; }
      .info-content table {
        display: block;
        max-width: 100%;
        overflow-x: auto;
        -webkit-overflow-scrolling: touch;
      }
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
