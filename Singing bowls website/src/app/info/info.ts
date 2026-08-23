import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { environment } from '../../environments/environment';

interface InfoContent {
  title: string;
  content: string;
}

type SupportedLanguage = 'en' | 'fr';

/**
 * Video shown at the bottom of the buying-guide page.
 *
 * Self-hosted on our own S3 media bucket rather than embedded from Google Drive or
 * YouTube: a plain <video> element sets no third-party cookies, so the page needs no
 * extra consent banner. To swap the clip, overwrite the same two keys under `site/` in
 * the media bucket (objects are cached for 24h) and update `orientation` if the new file
 * is landscape.
 */
const GUIDE_VIDEO_SRC = `${environment.mediaBaseUrl}/site/nos-conseils-faire-chanter-un-bol.mp4`;
const GUIDE_VIDEO_POSTER = `${environment.mediaBaseUrl}/site/nos-conseils-faire-chanter-un-bol.jpg`;
/** Current clip is vertical (716x1274), so the frame is constrained rather than 16:9. */
const GUIDE_VIDEO_ORIENTATION: 'portrait' | 'landscape' = 'portrait';

const GUIDE_VIDEO_CAPTION: Record<SupportedLanguage, string> = {
  en: 'Demonstration: how to make a Tibetan singing bowl sing',
  fr: 'Démonstration : comment faire chanter un bol chantant tibétain'
};

const INFO_PAGES: Record<SupportedLanguage, Record<string, InfoContent>> = {
  en: {
    payments: {
      title: 'Secure Payment',
      content: `
        <p class="lead">At AumVibrations, the security of your transactions is our absolute priority. Shop with complete peace of mind thanks to our encrypted and certified payment solutions.</p>

        <h3>🛡️ 3D Secure — the security of your online purchases</h3>
        <p>To fight card fraud and misuse effectively, we apply the 3D Secure (3DS) protocol deployed by Visa and MasterCard.</p>
        <p><strong>How does it work?</strong> When you place your order, you are automatically redirected to your bank's secure interface to confirm your identity (via your banking app, a one-time SMS code or biometric validation).</p>
        <p class="note"><strong>✅ Security guarantee:</strong> this reinforced protection is certified by the official Visa Secure and Mastercard Identity Check badges.</p>

        <h3>💳 Our available payment methods</h3>
        <p>We offer several simple and secure ways to pay for your order:</p>
        <ul>
          <li><strong>💳 Credit / debit card (Stripe):</strong> Visa, MasterCard and American Express. Immediate processing through a highly secure SSL encryption protocol.</li>
          <li><strong>🅿️ PayPal:</strong> pay quickly and securely with your PayPal account, or in 4 interest-free instalments subject to eligibility.</li>
          <li><strong>🏦 Bank transfer:</strong> available for specific orders. Contact us by email to obtain our bank details (IBAN/RIB).</li>
        </ul>

        <p>📄 For any further question about invoicing or our terms, please see our <a href="/info/terms">Terms & Conditions of Sale</a>.</p>
      `
    },
    shipping: {
      title: 'Shipping & Returns',
      content: `
        <h3>🚚 Shipping your parcel</h3>
        <p>Shipping costs are calculated automatically at checkout, based on your delivery address and the weight of your items.</p>
        <ul class="highlights">
          <li>🎁 <strong>Free delivery on every order over €200</strong> (mainland France only).</li>
          <li>⚡ <strong>Fast dispatch:</strong> your parcels are prepared and shipped within 24 to 48 hours of receiving your payment.</li>
        </ul>

        <h3>📦 Delivery methods</h3>
        <ul>
          <li><strong>Home delivery (Colissimo):</strong> available in mainland France, Corsica, DOM-TOM and internationally.</li>
          <li><strong>📍 Free pickup at our Cucq studio:</strong>
            <ul>
              <li>Address: 800 avenue de la Libération, 62780 Cucq</li>
              <li>🗓️ By appointment only.</li>
              <li>How does it work? Choose the "Store pickup" option at checkout to benefit from free shipping.</li>
            </ul>
          </li>
        </ul>
        <p>A tracking link will be sent to you as soon as your order ships, so you can follow your parcel online.</p>
        <p class="note"><strong>🛡️ Care & packaging:</strong> shipping fees cover preparation, handling and postal costs. We take particular care packaging our fragile instruments (singing bowls, spiritual objects). We recommend grouping all your items into a single order.</p>

        <h3>🔄 Return procedure</h3>
        <p>If you wish to return an item, please contact us first:</p>
        <div class="contact-cards">
          <a class="contact-card" href="tel:+33755626864">
            <span class="contact-card-label">📞 Phone</span>
            <span class="contact-card-value">07 55 62 68 64</span>
          </a>
          <a class="contact-card" href="mailto:info@aumvibrations.com">
            <span class="contact-card-label">✉️ Email</span>
            <span class="contact-card-value">info&#64;aumvibrations.com</span>
          </a>
        </div>
        <p><strong>Return cases:</strong></p>
        <ol>
          <li><strong>Damaged or defective product:</strong> simply email us a photo on receipt. We will immediately offer you a suitable solution (exchange, store credit or refund).</li>
          <li><strong>Right of withdrawal (14 days):</strong> if you change your mind, you have a legal period of 14 days to return the item. Return shipping remains at your expense.</li>
        </ol>
        <p>Address for your returns:</p>
        <address class="address-card">
          <span class="address-name">AumVibrations – Catharina PAWELA MITTAL</span>
          800 avenue de la Libération<br>
          62780 Cucq, France
        </address>

        <h3>🧘 Unlimited Exchange Guarantee</h3>
        <p>At AumVibrations, we are convinced of the quality of our instruments and want to offer you absolute peace of mind in your practice.</p>
        <p>Would you like to progress, change note or upgrade? We take back your 7-metal bowl at the exact price you paid for it.</p>
        <p>👉 Find all the details on our dedicated <a href="/info/guarantee">Unlimited Exchange Guarantee</a> page.</p>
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
        <p>The website www.aumvibrations.com was created by Mrs Catharina PAWELA MITTAL, sole trader (SIRET: 949674329), who owns and holds all related rights. Unless prior express authorisation is granted by Mrs Catharina PAWELA MITTAL, copying or downloading all or part of the site or its content is prohibited. Mrs Catharina PAWELA MITTAL does, however, allow hypertext links to her site.</p>

        <h3>Article 1 – General terms of sale</h3>
        <p>These general terms of sale apply exclusively between Mrs Catharina PAWELA MITTAL, residing at 800 Avenue de la Libération, 62780 Cucq – France (hereinafter "we") and any person (hereinafter "you") visiting or making a purchase through the website www.aumvibrations.com (hereinafter the "site"). Consequently, placing an order for any product listed on www.aumvibrations.com implies acceptance of these general terms of sale.</p>
        <p>The customer acknowledges being fully aware that their agreement to the content of these general terms does not require a handwritten signature of this document, insofar as the customer wishes to order the products presented in the website's shop online. The customer may save or print these general terms, which may be subject to change. In that case, the applicable terms are those in force on the site on the date of the order.</p>

        <h3>Article 2 – Entirety</h3>
        <p>These general terms express the entirety of the parties' obligations. Accordingly, the customer is deemed to accept without reservation all of the provisions set out in these general terms of sale. For her part, Mrs Catharina PAWELA MITTAL undertakes to fulfil her role as seller within the framework of these terms.</p>

        <h3>Article 3 – Purpose</h3>
        <p>The purpose of these general terms is to define the rights and obligations of the parties in connection with the online sale of goods and services offered by Mrs Catharina PAWELA MITTAL to the customer.</p>

        <h3>Article 4 – Browsing</h3>
        <p>The website www.aumvibrations.com is configured to work optimally with French-language versions of internet browsers. Other language versions do not guarantee an accurate display of the product descriptions.</p>

        <h3>Article 5 – Shipping & Delivery</h3>
        <p>Products are delivered to the address indicated by the consumer on the order form. The customer must check that the desired address is correct before validating the order. No address change can be made after the order has been validated.</p>
        <p>We work mainly with La Poste and all our shipments are tracked (Colissimo). We ship once your payment has been received and validated. As soon as the parcel is dispatched, you are immediately informed by email with your tracking number attached.</p>
        <p><strong>5-1 – Dispatch times</strong><br>www.aumvibrations.com accepts orders subject to available stock. The order will be prepared and dispatched within a maximum of 2 business days from final payment validation. Postal transport times are given for information only and cannot be contractually guaranteed. Shipments take place Monday to Saturday inclusive (excluding public holidays).</p>
        <p><strong>5-2 – Rates</strong><br>We apply the official Colissimo rates, to which a fixed contribution towards handling and secure packaging is added. The exact shipping cost depends on the delivery location and the total weight of the parcel; it is calculated automatically and shown transparently before the final validation of your order. Standard delivery is free for any order equal to or above €200 (valid for mainland France only).</p>
        <p><strong>5-3 – Receiving the goods</strong><br>Goods travel at the recipient's risk. If damage to the parcel is observed, the usual reservations must be made immediately with the carrier responsible for transporting it.</p>
        <p>The customer is solely responsible for the details relating to the recipient's name and address (additional address details, door code, floor, phone number). www.aumvibrations.com cannot be held liable for a returned delivery caused by an error or missing information. If reshipment is required because of an incorrect or incomplete address, the new shipping costs will be invoiced in full to the customer. Orders giving a PO box address cannot be accepted.</p>

        <h3>Article 6 – Contractual documents</h3>
        <p>This contract is formed, in descending order of precedence, by: these general terms, the order form, and the invoice.</p>

        <h3>Article 7 – Entry into force – Duration</h3>
        <p>These general terms come into force on the date the online order is validated. They are concluded for the time necessary to supply the goods and services purchased, until the guarantees expire.</p>

        <h3>Article 8 – Conditions for placing an order</h3>
        <p>The customer declares that they are at least 18 years old and have the legal capacity (or hold parental authorisation) allowing them to place an order on the site. Products purchased on the site are reserved for personal use, with no direct connection to a professional resale activity.</p>

        <h3>Article 9 – Electronic signature and order validation</h3>
        <p>The "double click" combined with the authentication and order validation procedure constitutes an electronic signature. Between the parties, this electronic signature has the same legal value as a handwritten signature.</p>

        <h3>Article 10 – Payment methods</h3>
        <p>To be validated and dispatched, every order must be paid in full (100% of the displayed amount). Payments can be made by:</p>
        <ul>
          <li><strong>Credit / debit card:</strong> through the secure, encrypted (SSL) system provided by our provider Stripe. No card number passes through or is stored on our servers.</li>
          <li><strong>PayPal account:</strong> through PayPal's secure interface.</li>
          <li><strong>Bank transfer:</strong> on express request, by contacting us beforehand.</li>
        </ul>
        <p>Mrs Catharina PAWELA MITTAL reserves the right to suspend or cancel any order processing and any delivery in the event of non-payment, a payment incident, or a pre-existing dispute with a customer.</p>

        <h3>Article 11 – Proof of the transaction</h3>
        <p>The computerised records kept in the systems of www.aumvibrations.com under reasonable security conditions will be considered as proof of the communications, orders and payments made between the parties.</p>

        <h3>Article 12 – Prices & Taxes</h3>
        <p>Prices are displayed on the site in euros, excluding the contribution to shipping costs. VAT is not applicable to the products sold on the site, in accordance with Mrs Catharina PAWELA MITTAL's micro-entrepreneur status: "TVA non applicable, art. 293 B du CGI". Invoices are therefore issued exclusive of tax.</p>

        <h3>Article 13 – Complaints & Returns</h3>
        <p><strong>a –</strong> When you receive your parcel, you must open it in the presence of the delivery person or the post office employee. If items are broken or damaged, you must refuse the parcel and write precise reservations on the delivery slip (the wording "subject to unpacking" has no legal value). Go immediately to your post office to have a damage or loss report drawn up, and send us a copy of this document by email.</p>
        <p><strong>b –</strong> Any delivery error or non-conformity of the products compared with the order form must be reported to us by email on the day of delivery or, at the latest, on the first business day following delivery. Any claim made after this deadline will be rejected.</p>
        <p><strong>c –</strong> In the event of an error on our part or a product received broken (and reported in line with the procedure in article 13-a), the return costs will be fully covered or reimbursed by Mrs Catharina PAWELA MITTAL.</p>
        <p><strong>d –</strong> Any product to be exchanged or refunded must be returned to us within 8 business days of our agreement, complete, with its accessories, and in its original packaging in perfect condition, by tracked shipping.</p>

        <h3>Article 14 – Retention of title</h3>
        <p>The goods delivered remain the exclusive property of Mrs Catharina PAWELA MITTAL until the order price has been paid in full.</p>

        <h3>Article 15 – Right of withdrawal</h3>
        <p>In accordance with the law, the customer has a withdrawal period of 14 calendar days from the day the order is received to return, at their own expense, a product that does not suit them. Only products returned complete (including accessories such as the mallet and the cushion), in their intact original packaging and in perfect resale condition will be accepted. Any damaged or incomplete product will be neither refunded nor exchanged.</p>
        <p>Mrs Catharina PAWELA MITTAL will refund the amounts paid within 14 days of receiving and inspecting the returned product. The refund will be made using the same payment method as the one used for the order (Stripe or PayPal re-credit, or bank transfer). For customers outside France, the refund will be made exclusively via PayPal (or by bank transfer, less a €25 deduction for international transfer fees).</p>
        <p><strong>Model withdrawal form</strong> (to be sent by email to info@aumvibrations.com):</p>
        <div class="note">
          <p>For the attention of: Mrs Catharina PAWELA MITTAL — 800 Avenue de la Libération, 62780 Cucq</p>
          <p>I/We (*) hereby notify you (*) of my/our (*) withdrawal from the contract for the sale of the item below:</p>
          <ul>
            <li>Ordered on (*) / Received on (*): ...........................................</li>
            <li>Order number: ...........................................</li>
            <li>Consumer name(s): ...........................................</li>
            <li>Consumer address(es): ...........................................</li>
          </ul>
          <p><em>(*) Delete as appropriate.</em></p>
        </div>

        <h3>Article 16 – Liability and force majeure</h3>
        <p>Mrs Catharina PAWELA MITTAL cannot be held liable for non-performance of the contract in the event of force majeure (total or partial strikes of the postal services, transport blockages, natural disasters, fires, storms, floods, or failures of external telecommunication networks). The shop's liability also cannot be engaged in the event of slight, non-substantial artisanal variations between the photographs of the items (unique handmade pieces) and the products delivered.</p>

        <h3>Article 17 – Disputes and applicable law</h3>
        <p>These terms and conditions are governed by French law. In the event of a dispute, the customer will first contact Mrs Catharina PAWELA MITTAL at <strong>info@aumvibrations.com</strong> to find an amicable solution. Failing an amicable agreement, disputes fall within the jurisdiction of the French courts in accordance with the rules of the French Consumer Code and the Code of Civil Procedure.</p>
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
        <h3>1. Site publisher & intellectual property</h3>
        <p>This website www.aumvibrations.com is the exclusive property of Mrs Catharina PAWELA MITTAL, trading as a sole trader (entrepreneur individuel).</p>
        <ul>
          <li><strong>Registered office / address:</strong> 800 Avenue de la Libération, 62780 Cucq – France</li>
          <li><strong>SIRET number:</strong> 949 674 329 00012</li>
          <li><strong>Email:</strong> info@aumvibrations.com</li>
          <li><strong>Phone:</strong> 07 55 62 66 84</li>
        </ul>
        <p><strong>Copyright & intellectual property:</strong> all content on this site (texts, logos, visuals, photographs, sound samples, site structure, graphic design and code) is protected by the French Intellectual Property Code. Any reproduction, representation, modification or adaptation, in whole or in part, without the prior written consent of Mrs Catharina PAWELA MITTAL is strictly prohibited.</p>

        <h3>2. Personal data protection (GDPR)</h3>
        <p>In accordance with the General Data Protection Regulation (GDPR) and the French Data Protection Act, we are committed to preserving the confidentiality of your personal information.</p>
        <p><strong>Your rights regarding your data:</strong></p>
        <ul>
          <li><strong>Right of access:</strong> you may obtain a copy of the data concerning you on simple request accompanied by proof of identity.</li>
          <li><strong>Right of rectification:</strong> you may request that inaccurate data be updated or corrected.</li>
          <li><strong>Right of erasure & restriction:</strong> you may request the deletion of your data or restrict its processing within the limits provided by law.</li>
          <li><strong>Right to object:</strong> you may object at any time to the processing of your data for direct marketing purposes.</li>
        </ul>
        <p class="note">📩 <strong>Exercising your rights:</strong> for any request, contact us by email at <strong>info@aumvibrations.com</strong>.</p>

        <h3>3. Cookie management</h3>
        <p>To offer you the best possible browsing experience, our site uses cookies.</p>
        <p><strong>What are our cookies used for?</strong></p>
        <ul>
          <li>Making navigation easier and remembering your preferences.</li>
          <li>Managing and saving your shopping cart.</li>
          <li>Anonymous analysis of site traffic to improve our services.</li>
        </ul>
        <p><strong>Managing your preferences:</strong> you can accept, refuse or customise the use of cookies at any time, either directly via the site's consent banner or by changing your browser settings.</p>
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
        <p class="lead">Welcome to our space for sharing. Here you'll find all the keys to guide you in choosing, understanding and using your Tibetan bowls.</p>

        <h3>1. Are the bowls made of 7 metals, and which metals are they?</h3>
        <p>Yes, absolutely. Our premium bowls are hand-hammered following the ancestral tradition, respecting the symbolic alloy of the 7 planetary metals:</p>
        <ul>
          <li>☀️ Gold — Sun</li>
          <li>🌙 Silver — Moon</li>
          <li>☿ Mercury — Mercury</li>
          <li>♀ Copper — Venus</li>
          <li>♂ Iron — Mars</li>
          <li>♃ Tin — Jupiter</li>
          <li>♄ Lead — Saturn</li>
        </ul>
        <p class="note"><strong>🤝 Artisan craftsmanship:</strong> we work directly with families of artisans in India and Nepal who have been perpetuating this unique expertise for several generations.</p>

        <h3>2. How do you make a Tibetan bowl sing?</h3>
        <p>Making a bowl sing calls for a gentle, steady gesture. Here are the 3 essential steps:</p>
        <ol class="steps">
          <li><strong>🖐️ The posture</strong><br>Place the bowl completely flat on its cushion or in the palm of your open hand (be careful not to block the walls with your fingers).</li>
          <li><strong>🔔 The awakening</strong><br>Give a light, felted strike on the outer rim with the mallet to initiate the vibration.</li>
          <li><strong>🌀 The song</strong><br>Tilt the stick to about 45° against the outer rim. Turn slowly with firm, constant pressure.<br><em>Tip: it is the steady friction, not the speed, that builds the song. If the stick bounces or squeaks, slow down and press a little harder.</em></li>
        </ol>

        <h3>3. How do you choose the right Tibetan bowl?</h3>
        <ul>
          <li><strong>⚖️ By weight and size:</strong>
            <ul>
              <li>Small bowls (200 g – 600 g): often higher-pitched sounds, good for focus and awakening.</li>
              <li>Medium to large bowls (1 kg and above): deeper, more profound vibrations, perfect for concentration, grounding and relaxation.</li>
            </ul>
          </li>
          <li><strong>🧘 By your intended use:</strong>
            <ul>
              <li>Meditation & yoga: a versatile medium bowl (600 g – 1200 g) is ideal.</li>
              <li>Treatments & sound therapy: choose your bowls according to the frequencies you are looking for.</li>
            </ul>
          </li>
          <li><strong>🎧 By your feeling:</strong> listen to the audio samples available on each product page and let your intuition guide you.</li>
        </ul>

        <h3>4. The 7 Chakras and their 7 matching notes</h3>
        <p>Each musical note resonates with a specific energy centre:</p>
        <ul>
          <li>🔴 <strong>DO (C) — Root Chakra (Muladhara):</strong> grounding, security & stability</li>
          <li>🟠 <strong>RÉ (D) — Sacral Chakra (Svadhisthana):</strong> creativity, emotions & vitality</li>
          <li>🟡 <strong>MI (E) — Solar Plexus (Manipura):</strong> self-confidence & inner strength</li>
          <li>🟢 <strong>FA (F) — Heart Chakra (Anahata):</strong> love, compassion & harmony</li>
          <li>🔵 <strong>SOL (G) — Throat Chakra (Vishuddha):</strong> communication & self-expression</li>
          <li>🟣 <strong>LA (A) — Third Eye (Ajna):</strong> intuition, mental clarity & vision</li>
          <li>⚪ <strong>SI (B) — Crown Chakra (Sahasrara):</strong> spiritual connection & consciousness</li>
        </ul>

        <h3>5. How do you care for and clean your singing bowl?</h3>
        <p>To preserve the shine and the sound of your instrument:</p>
        <ul>
          <li>🧼 <strong>Cleaning:</strong> use warm soapy water with a little lemon juice or white vinegar, rubbing gently with a soft, non-abrasive cloth.</li>
          <li>💧 <strong>Drying:</strong> rinse thoroughly and dry immediately with a clean towel to avoid water marks and oxidation.</li>
          <li>☀️ <strong>Storage:</strong> keep your bowl in a dry place, away from humidity.</li>
        </ul>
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
        <h2>The Spirit of AumVibrations</h2>
        <p class="lead">AumVibrations was born from our passion for yoga, Ayurveda, sound and ancestral traditions.</p>
        <p>We are Catharina and Arpit. Enriched by our two cultures, India and France, we have shared the same quest for harmony and transmission for nearly 20 years. Arpit grew up in India, where he trained to pass on yoga, sound therapy and meditation. Catharina, also a yoga teacher, brings her passion for natural care and holistic approaches.</p>

        <h3>Our mission & our commitments</h3>
        <p>AumVibrations is much more than a shop: it is a space dedicated to sound, vibration, wellbeing and the transmission of ancestral traditions.</p>
        <p>We created this space to offer authentic, high-quality objects — Tibetan bowls, malas, statues and Ayurvedic accessories — but also to pass on the knowledge and practices that give them their full meaning.</p>
        <ul>
          <li><strong>Authentic Tibetan bowls:</strong> selected and tested one by one by us.</li>
          <li><strong>Dedicated accessories:</strong> 108-bead malas, Rudraksha seeds, bracelets, statues and Ayurvedic objects (Neti pots, copper items), and more.</li>
          <li><strong>Training & transmission:</strong> we also offer training around sound therapy and mantra therapy.</li>
          <li><strong>Ethics & closeness:</strong> direct support for artisans, and caring guidance in choosing your objects and instruments.</li>
        </ul>

        <h3>Fair prices & a unique guarantee</h3>
        <ul>
          <li><strong>The right price:</strong> competitive rates for a quality we select with high standards.</li>
          <li><strong>Unlimited exchange:</strong> convinced of the quality of our bowls and aware that your needs may evolve as your practice grows, we offer an exchange guarantee that is unlimited in time on all our traditional bowls.</li>
        </ul>

        <h3>An invitation to listen, practise and pass on</h3>
        <p>Whether you are simply looking for a singing bowl, a mala or a spiritual object, whether you wish to deepen your personal practice or train in sound therapy and sound-related practices, AumVibrations accompanies you on your path.</p>
        <p>👉 <a href="/products?type=bowls">Discover our collection of Tibetan bowls</a></p>
        <p>To feel their vibrations in person, <a href="/info/essayer-bols">book an appointment</a> and come and choose your bowl at our home in Cucq (62780).</p>
      `
    },
    'essayer-bols': {
      title: 'Come and try our Tibetan Bowls by appointment',
      content: `
        <p class="lead">Prefer to hear the sound of a bowl, feel its vibration and hold it in your hands before making your decision?</p>
        <p>We welcome you with joy at our <strong>AumVibrations</strong> studio for a personalised trial session.</p>

        <h3>📍 A private and serene setting</h3>
        <p>To offer you a privileged experience, we receive you exclusively by appointment at our studio in Cucq (62780). As our space is not a traditional shop, these meetings are entirely dedicated to listening, feeling and selecting your future sacred instruments.</p>

        <h3>✨ A privileged moment, without rush</h3>
        <p>Finding the bowl or spiritual object that vibrates in harmony with you takes time and presence. When we set an appointment together:</p>
        <ul class="highlights">
          <li>🤫 <strong>Calm atmosphere:</strong> the time slot is entirely reserved for you, so you can try the instruments in complete tranquillity.</li>
          <li>🤲 <strong>Listening & feeling:</strong> take the time to make each bowl sing and to feel its resonance.</li>
          <li>🌿 <strong>Personalised advice:</strong> benefit from our guidance and our practitioner expertise to help you choose.</li>
        </ul>

        <h3>📞 How to book your visit?</h3>
        <p>To plan your visit and choose your instruments in the best conditions, contact us directly:</p>
        <div class="contact-cards">
          <a class="contact-card" href="tel:+33755626684">
            <span class="contact-card-label">📱 Phone (call or SMS)</span>
            <span class="contact-card-value">07 55 62 66 84</span>
          </a>
          <a class="contact-card" href="mailto:info@aumvibrations.com">
            <span class="contact-card-label">✉️ Email</span>
            <span class="contact-card-value">info&#64;aumvibrations.com</span>
          </a>
        </div>
        <p>📍 <strong>Address:</strong> 800 avenue de la Libération, 62780 Cucq</p>
      `
    }
  },
  fr: {
    payments: {
      title: 'Paiement 100% sécurisé',
      content: `
        <p class="lead">Chez AumVibrations, la sécurité de vos transactions est notre priorité absolue. Effectuez vos achats en toute sérénité grâce à nos solutions de paiement cryptées et certifiées.</p>

        <h3>🛡️ Le service 3D Secure — La sécurité de vos achats en ligne</h3>
        <p>Afin de lutter efficacement contre la fraude et les utilisations abusives de cartes bancaires, nous appliquons le protocole 3D Secure (3DS) déployé par Visa et MasterCard.</p>
        <p><strong>Comment ça marche ?</strong> Lors de votre commande, vous êtes automatiquement dirigé vers l'interface sécurisée de votre banque afin de valider votre identité (via votre application bancaire, un code unique SMS ou une validation biométrique).</p>
        <p class="note"><strong>✅ Garantie de sécurité :</strong> cette protection renforcée est certifiée par la présence des badges officiels Visa Secure et Mastercard Identity Check.</p>

        <h3>💳 Nos modes de règlement disponibles</h3>
        <p>Nous mettons à votre disposition plusieurs moyens de paiement simples et sécurisés pour valider votre commande :</p>
        <ul>
          <li><strong>💳 Carte Bancaire (Stripe) :</strong> cartes Visa, MasterCard et American Express. Traitement immédiat via un protocole de chiffrement SSL hautement sécurisé.</li>
          <li><strong>🅿️ PayPal :</strong> réglez rapidement et en toute sécurité avec votre compte PayPal ou en 4x sans frais selon votre éligibilité.</li>
          <li><strong>🏦 Virement Bancaire :</strong> disponible pour les commandes spécifiques. Contactez-nous par e-mail pour obtenir nos coordonnées bancaires (RIB).</li>
        </ul>

        <p>📄 Pour toute question complémentaire sur la facturation ou nos modalités, vous pouvez consulter nos <a href="/info/terms">Conditions Générales de Vente (CGV)</a>.</p>
      `
    },
    shipping: {
      title: 'Livraisons et retours',
      content: `
        <h3>🚚 Le transport de votre colis</h3>
        <p>Les frais de port sont calculés automatiquement lors de votre commande, en fonction de l'adresse de livraison et du poids de vos articles.</p>
        <ul class="highlights">
          <li>🎁 <strong>Livraison offerte pour toute commande supérieure à 200 € d'achats</strong> (France Métropolitaine uniquement).</li>
          <li>⚡ <strong>Expédition rapide :</strong> vos colis sont préparés et expédiés sous 24 à 48 h après réception de votre paiement.</li>
        </ul>

        <h3>📦 Modes d'expédition</h3>
        <ul>
          <li><strong>Livraison à domicile (Colissimo) :</strong> disponible en France Métropolitaine, Corse, DOM-TOM et à l'international.</li>
          <li><strong>📍 Retrait gratuit à notre atelier de Cucq :</strong>
            <ul>
              <li>Adresse : 800 avenue de la Libération, 62780 Cucq</li>
              <li>🗓️ Sur rendez-vous uniquement.</li>
              <li>Comment faire ? Choisissez l'option « Retrait en boutique » lors du paiement pour bénéficier des frais de port offerts.</li>
            </ul>
          </li>
        </ul>
        <p>Un lien de suivi vous sera transmis dès l'envoi de votre commande pour suivre l'acheminement de votre colis en ligne.</p>
        <p class="note"><strong>🛡️ Soin et emballage :</strong> les frais d'expédition comprennent la préparation, la manutention et les coûts postaux. Nous apportons une attention toute particulière à l'emballage de nos instruments fragiles (bols chantants, objets spirituels). Nous vous conseillons de regrouper tous vos articles dans une seule et même commande.</p>

        <h3>🔄 Procédure de retour</h3>
        <p>Si vous souhaitez effectuer un retour, merci de nous contacter au préalable :</p>
        <div class="contact-cards">
          <a class="contact-card" href="tel:+33755626864">
            <span class="contact-card-label">📞 Téléphone</span>
            <span class="contact-card-value">07 55 62 68 64</span>
          </a>
          <a class="contact-card" href="mailto:info@aumvibrations.com">
            <span class="contact-card-label">✉️ E-mail</span>
            <span class="contact-card-value">info&#64;aumvibrations.com</span>
          </a>
        </div>
        <p><strong>Cas de retour :</strong></p>
        <ol>
          <li><strong>Produit abîmé ou défectueux :</strong> envoyez-nous simplement une photo par e-mail dès réception. Nous vous proposerons immédiatement une solution adaptée (échange, avoir ou remboursement).</li>
          <li><strong>Droit de rétractation (14 jours) :</strong> si vous changez d'avis, vous disposez d'un délai légal de 14 jours pour nous retourner l'article. Les frais de retour restent à votre charge.</li>
        </ol>
        <p>Adresse pour vos retours :</p>
        <address class="address-card">
          <span class="address-name">AumVibrations – Catharina PAWELA MITTAL</span>
          800 avenue de la Libération<br>
          62780 Cucq, France
        </address>

        <h3>🧘 Garantie Échange Illimité</h3>
        <p>Chez AumVibrations, nous sommes convaincus de la qualité de nos instruments et souhaitons vous offrir une sérénité absolue dans votre pratique.</p>
        <p>Vous souhaitez évoluer, changer de note ou monter en gamme ? Nous reprenons votre bol 7 métaux au prix exact auquel vous l'avez acheté.</p>
        <p>👉 Découvrez toutes les modalités sur notre page dédiée à la <a href="/info/guarantee">Garantie Échange Illimité</a>.</p>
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
        <p>Le Site web www.aumvibrations.com a été conçu par Mme Catharina PAWELA MITTAL, auto-entrepreneur (SIRET : 949674329), qui est propriétaire et titulaire de l'ensemble des droits y afférents. Sauf autorisation préalable et expresse de Mme Catharina PAWELA MITTAL, il est interdit de copier ou de télécharger tout ou partie du Site ou de son contenu. Mme Catharina PAWELA MITTAL autorise cependant la création de liens hypertextes vers son site.</p>

        <h3>Article 1 : Les conditions générales de vente</h3>
        <p>Les présentes conditions générales de vente s'appliquent de façon exclusive entre Mme Catharina PAWELA MITTAL, demeurant au 800 Avenue de la Libération, 62780 Cucq - France (dénommée ci-dessous par « nous ») et toute personne (dénommée ci-dessous par « vous ») visitant ou effectuant un achat via le site www.aumvibrations.com (dénommé ci-dessous par le « site »). Par conséquent, toute prise de commande d'un produit figurant sur le site www.aumvibrations.com implique l'acceptation des présentes conditions générales de vente.</p>
        <p>Le client reconnaît être parfaitement informé du fait que son accord concernant le contenu des présentes conditions générales ne nécessite pas la signature manuscrite de ce document, dans la mesure où le client souhaite commander en ligne les produits présentés dans le cadre de la boutique du site web. Le client dispose de la faculté de sauvegarder ou d'éditer les présentes conditions générales, ces dernières pouvant faire l'objet de modifications. Dans ce cas, les conditions applicables seront celles en vigueur sur le site à la date de la commande.</p>

        <h3>Article 2 : Intégralité</h3>
        <p>Les présentes conditions générales expriment l'intégralité des obligations des parties. En ce sens, le client est réputé accepter sans réserve l'intégralité des dispositions prévues dans ces conditions générales de vente. Mme Catharina PAWELA MITTAL s'engage pour sa part à respecter son rôle de vendeur dans le cadre desdites conditions.</p>

        <h3>Article 3 : Objet</h3>
        <p>Les présentes conditions générales ont pour objet de définir les droits et obligations des parties dans le cadre de la vente en ligne de biens et services proposés par Mme Catharina PAWELA MITTAL au client.</p>

        <h3>Article 4 : Navigation</h3>
        <p>Le site www.aumvibrations.com est configuré pour fonctionner de manière optimale avec les navigateurs internet en version française. Les autres versions linguistiques ne garantissent pas un affichage précis du descriptif des produits.</p>

        <h3>Article 5 : Expéditions et Livraisons</h3>
        <p>Les produits sont livrés à l'adresse indiquée par le consommateur sur le formulaire de commande. Il est impératif que le client vérifie l'exactitude de l'adresse souhaitée avant de valider la commande. Aucune modification d'adresse ne pourra être apportée après la validation de la commande.</p>
        <p>Nous travaillons essentiellement avec La Poste et tous nos envois bénéficient d'un suivi (Colissimo). Nos envois se font à réception et validation de votre paiement. Dès l'expédition effectuée, vous serez immédiatement informé par e-mail avec votre numéro de suivi joint.</p>
        <p><strong>5-1 — Les délais d'expédition</strong><br>www.aumvibrations.com accepte les commandes dans la limite des stocks disponibles. La commande sera préparée et expédiée au plus tard dans un délai de 2 jours ouvrés à compter de la validation définitive du paiement. Les délais de transport postaux sont mentionnés à titre indicatif et ne peuvent en aucun cas être contractuellement garantis. Les expéditions se font du lundi au samedi inclus (sauf jours fériés).</p>
        <p><strong>5-2 — Les tarifs</strong><br>Nous appliquons les tarifs officiels de Colissimo, auxquels s'ajoute une participation forfaitaire aux frais de manutention et d'emballage sécurisé. Le montant exact des frais de port dépend du lieu de livraison et du poids total du colis ; il est calculé automatiquement et communiqué de manière transparente avant la validation définitive de votre commande. La livraison standard est offerte pour toute commande supérieure ou égale à 200 euros (valable pour la France Métropolitaine uniquement).</p>
        <p><strong>5-3 — Réception des marchandises</strong><br>Les marchandises voyagent aux risques et périls du destinataire. En cas d'avaries constatées sur le colis, les réserves d'usage doivent être formulées immédiatement auprès du transporteur responsable de leur acheminement.</p>
        <p>Le client est seul responsable des mentions relatives au nom et à l'adresse du destinataire (complément d'adresse, code porte, étage, téléphone). www.aumvibrations.com ne pourra être tenue responsable d'un retour de livraison dû à une erreur ou un manque d'information. En cas de réexpédition nécessaire pour cause d'adresse erronée ou incomplète, les nouveaux frais de port seront intégralement facturés au client. Les commandes indiquant une adresse en boîte postale ne pourront pas être prises en compte.</p>

        <h3>Article 6 : Documents contractuels</h3>
        <p>Le présent contrat est formé, par ordre hiérarchique décroissant, par : les présentes conditions générales, le bon de commande, et la facture.</p>

        <h3>Article 7 : Entrée en vigueur — Durée</h3>
        <p>Les présentes conditions générales entrent en vigueur à la date de validation de la commande en ligne. Elles sont conclues pour la durée nécessaire à la fourniture des biens et services souscrits, jusqu'à l'extinction des garanties.</p>

        <h3>Article 8 : Conditions pour effectuer une commande</h3>
        <p>Le client déclare être âgé d'au moins 18 ans et avoir la capacité juridique (ou être titulaire d'une autorisation parentale) lui permettant d'effectuer une commande sur le site. Les produits acquis sur le site sont réservés à une utilisation personnelle, sans rapport direct avec une activité professionnelle de revente.</p>

        <h3>Article 9 : Signature électronique et validation de commande</h3>
        <p>Le « double clic » associé à la procédure d'authentification et de validation de la commande constitue une signature électronique. Cette signature électronique a, entre les parties, la même valeur juridique qu'une signature manuscrite.</p>

        <h3>Article 10 : Modes de Paiement</h3>
        <p>Pour être validée et expédiée, toute commande doit faire l'objet d'un règlement intégral (100 % du montant affiché). Les règlements s'effectuent au choix par :</p>
        <ul>
          <li><strong>Carte Bancaire :</strong> via le système sécurisé et crypté (SSL) fourni par notre prestataire Stripe. Aucun numéro de carte ne transite ni n'est stocké sur nos serveurs.</li>
          <li><strong>Compte PayPal :</strong> via l'interface sécurisée de PayPal.</li>
          <li><strong>Virement bancaire :</strong> sur demande expresse en nous contactant au préalable.</li>
        </ul>
        <p>Mme Catharina PAWELA MITTAL se réserve le droit de suspendre ou d'annuler toute gestion de commande et toute livraison en cas de non-paiement, d'incident de paiement, ou de litige préexistant avec un client.</p>

        <h3>Article 11 : Preuve de la transaction</h3>
        <p>Les registres informatisés, conservés dans les systèmes de www.aumvibrations.com dans des conditions raisonnables de sécurité, seront considérés comme les preuves des communications, des commandes et des paiements intervenus entre les parties.</p>

        <h3>Article 12 : Prix et Taxes</h3>
        <p>Les prix sont affichés sur le site en euros, hors participation aux frais de port. La T.V.A. n'est pas applicable sur les produits vendus sur le site, conformément au statut de micro-entrepreneur de Mme Catharina PAWELA MITTAL : « TVA non applicable, art. 293 B du CGI ». Les factures sont donc émises hors taxes (HT).</p>

        <h3>Article 13 : Réclamations et Retours</h3>
        <p><strong>a —</strong> Lors de la réception de votre colis, il est impératif de l'ouvrir en présence du livreur ou du préposé de la Poste. Si des articles sont cassés ou endommagés, vous devez impérativement refuser le colis en inscrivant des réserves précises sur le bordereau (la mention « sous réserve de déballage » n'a aucune valeur légale). Rendez-vous immédiatement dans votre bureau de poste pour faire établir un constat de détérioration ou spoliation, et transmettez-nous une copie de ce document par e-mail.</p>
        <p><strong>b —</strong> Toute erreur de livraison ou non-conformité des produits par rapport au bon de commande doit nous être signalée par e-mail le jour même de la livraison ou au plus tard le premier jour ouvré suivant la livraison. Toute réclamation formulée au-delà de ce délai sera rejetée.</p>
        <p><strong>c —</strong> En cas d'erreur de notre part ou de produit reçu cassé (et constaté selon la procédure de l'article 13-a), les frais de retour seront intégralement pris en charge ou remboursés par Mme Catharina PAWELA MITTAL.</p>
        <p><strong>d —</strong> Tout produit à échanger ou à rembourser devra nous être retourné dans les 8 jours ouvrés suivant notre accord, dans son intégralité, avec ses accessoires, et dans son emballage d'origine en parfait état, par envoi suivi.</p>

        <h3>Article 14 : Réserve de propriété</h3>
        <p>Les biens livrés demeurent la propriété exclusive de Mme Catharina PAWELA MITTAL jusqu'au paiement intégral du prix de la commande.</p>

        <h3>Article 15 : Droit de rétractation</h3>
        <p>Conformément à la législation, le client dispose d'un délai de rétractation de 14 jours calendaires à compter du jour de la réception de sa commande pour retourner, à ses frais, un produit qui ne lui conviendrait pas. Seuls seront repris les produits renvoyés dans leur intégralité (incluant les accessoires comme le maillet et le coussin), dans leur emballage d'origine intact, et en parfait état de revente. Tout produit abîmé ou incomplet ne sera ni remboursé ni échangé.</p>
        <p>Mme Catharina PAWELA MITTAL effectuera le remboursement des sommes versées dans un délai de 14 jours après réception et contrôle du produit retourné. Le remboursement s'effectuera par le même moyen de paiement que celui utilisé lors de la commande (re-crédit Stripe ou PayPal, ou virement). Pour les clients hors de France, le remboursement se fera exclusivement par PayPal (ou par virement bancaire moyennant la déduction de 25 euros de frais de virement internationaux).</p>
        <p><strong>Formulaire type de rétractation</strong> (à envoyer par e-mail à info@aumvibrations.com) :</p>
        <div class="note">
          <p>À l'attention de : Mme Catharina PAWELA MITTAL — 800 Avenue de la Libération, 62780 Cucq</p>
          <p>Je/Nous (*) vous notifie/notifions (*) par la présente ma/notre (*) rétractation du contrat portant sur la vente du bien ci-dessous :</p>
          <ul>
            <li>Commandé le (*) / Reçu le (*) : ...........................................</li>
            <li>Numéro de commande : ...........................................</li>
            <li>Nom du/des consommateur(s) : ...........................................</li>
            <li>Adresse du/des consommateur(s) : ...........................................</li>
          </ul>
          <p><em>(*) Rayez la mention inutile.</em></p>
        </div>

        <h3>Article 16 : Responsabilité et Force Majeure</h3>
        <p>Mme Catharina PAWELA MITTAL ne saurait être tenue pour responsable de l'inexécution du contrat en cas de force majeure (grèves totale ou partielle des services postaux, blocages des transports, catastrophes naturelles, incendies, tempêtes, inondations, ou défaillances des réseaux de télécommunication externes). La responsabilité de la boutique ne pourra pas non plus être engagée en cas de légères variations artisanales non substantielles entre les photographies des articles (pièces uniques faites à la main) et les produits livrés.</p>

        <h3>Article 17 : Litiges et Droit applicable</h3>
        <p>Les présentes CGV sont soumises à la loi française. En cas de litige, le client s'adressera en priorité à Mme Catharina PAWELA MITTAL à <strong>info@aumvibrations.com</strong> pour trouver une solution amiable. À défaut d'accord amiable, les litiges relèvent de la compétence des tribunaux français conformément aux règles du Code de la consommation et du Code de procédure civile.</p>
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
        <h3>1. Éditeur du Site & Propriété Intellectuelle</h3>
        <p>Le présent site internet www.aumvibrations.com est la propriété exclusive de Mme Catharina PAWELA MITTAL, exerçant sous le statut d'entrepreneur individuel.</p>
        <ul>
          <li><strong>Siège social / Adresse :</strong> 800 Avenue de la Libération, 62780 Cucq – France</li>
          <li><strong>Numéro SIRET :</strong> 949 674 329 00012</li>
          <li><strong>Contact e-mail :</strong> info@aumvibrations.com</li>
          <li><strong>Contact téléphone :</strong> 07 55 62 66 84</li>
        </ul>
        <p><strong>Droits d'auteur & Propriété intellectuelle :</strong> l'ensemble des contenus présents sur ce site (textes, logos, visuels, photographies, extraits sonores, arborescence, chartes graphiques et codes) est protégé par le Code de la propriété intellectuelle. Toute reproduction, représentation, modification ou adaptation, totale ou partielle, sans l'accord écrit préalable de Mme Catharina PAWELA MITTAL est strictement interdite.</p>

        <h3>2. Protection des Données Personnelles (RGPD)</h3>
        <p>Conformément au Règlement Général sur la Protection des Données (RGPD) et à la loi Informatique et Libertés, nous nous engageons à préserver la confidentialité de vos informations personnelles.</p>
        <p><strong>Vos droits concernant vos données :</strong></p>
        <ul>
          <li><strong>Droit d'accès :</strong> vous pouvez obtenir la communication des données vous concernant sur simple demande accompagnée d'un justificatif d'identité.</li>
          <li><strong>Droit de rectification :</strong> vous pouvez demander la mise à jour ou la correction de données inexactes.</li>
          <li><strong>Droit d'effacement & de limitation :</strong> vous pouvez demander la suppression de vos données ou restreindre leur traitement dans les limites prévues par la loi.</li>
          <li><strong>Droit d'opposition :</strong> vous pouvez vous opposer à tout moment au traitement de vos données à des fins de prospection commerciale.</li>
        </ul>
        <p class="note">📩 <strong>Exercer vos droits :</strong> pour toute demande, contactez-nous par e-mail à <strong>info@aumvibrations.com</strong>.</p>

        <h3>3. Gestion des Cookies</h3>
        <p>Afin de vous offrir la meilleure expérience de navigation possible, notre site utilise des cookies.</p>
        <p><strong>À quoi servent nos cookies ?</strong></p>
        <ul>
          <li>Facilitation de la navigation et mémorisation de vos préférences.</li>
          <li>Gestion et sauvegarde de votre panier d'achat.</li>
          <li>Analyse anonyme de la fréquentation du site pour améliorer nos services.</li>
        </ul>
        <p><strong>Gestion de vos préférences :</strong> vous pouvez à tout moment accepter, refuser ou personnaliser le dépôt des cookies directement via la bannière de consentement du site ou en modifiant les paramètres de votre navigateur internet.</p>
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
        <p class="lead">Bienvenue dans notre espace de partage. Vous trouverez ici toutes les clés pour vous guider dans le choix, la compréhension et l'utilisation de vos bols tibétains.</p>

        <h3>1. Les bols sont-ils en 7 métaux et quels sont ces métaux ?</h3>
        <p>Oui, absolument. Nos bols de qualité supérieure sont martelés à la main selon la tradition ancestrale, en respectant l'alliage symbolique des 7 métaux planétaires :</p>
        <ul>
          <li>☀️ Or — Soleil</li>
          <li>🌙 Argent — Lune</li>
          <li>☿ Mercure — Mercure</li>
          <li>♀ Cuivre — Vénus</li>
          <li>♂ Fer — Mars</li>
          <li>♃ Étain — Jupiter</li>
          <li>♄ Plomb — Saturne</li>
        </ul>
        <p class="note"><strong>🤝 Savoir-faire artisanal :</strong> nous travaillons en direct avec des familles d'artisans en Inde et au Népal qui perpétuent ce savoir-faire unique depuis plusieurs générations.</p>

        <h3>2. Comment faire chanter un bol tibétain ?</h3>
        <p>Faire chanter un bol demande un geste doux et régulier. Voici les 3 étapes essentielles :</p>
        <ol class="steps">
          <li><strong>🖐️ La posture</strong><br>Posez le bol bien à plat sur son coussin ou dans la paume de votre main ouverte (attention à ne pas bloquer les parois avec vos doigts).</li>
          <li><strong>🔔 L'éveil</strong><br>Donnez un léger coup feutré sur le bord extérieur avec le maillet pour initialiser la vibration.</li>
          <li><strong>🌀 Le chant</strong><br>Inclinez le bâton à environ 45° contre le bord extérieur. Tournez lentement avec une pression ferme et constante.<br><em>Conseil : c'est la friction régulière, et non la vitesse, qui fait monter le chant. Si le bâton sautille ou grince, ralentissez et appuyez un peu plus fort.</em></li>
        </ol>

        <h3>3. Comment bien choisir son bol tibétain ?</h3>
        <ul>
          <li><strong>⚖️ Selon le poids et la taille :</strong>
            <ul>
              <li>Petits bols (200 g – 600 g) : souvent des sons plus aigus, bien pour la concentration et l'éveil.</li>
              <li>Bols moyens à grands (1 kg et +) : vibrations plus graves et profondes, parfaites pour la concentration, l'ancrage et la relaxation.</li>
            </ul>
          </li>
          <li><strong>🧘 Selon votre usage :</strong>
            <ul>
              <li>Méditation & Yoga : un bol moyen (600 g – 1200 g) polyvalent est idéal.</li>
              <li>Soins & Sonothérapie : choisissez les bols selon les fréquences souhaitées.</li>
            </ul>
          </li>
          <li><strong>🎧 Selon votre ressenti :</strong> écoutez les extraits audio disponibles sur chaque fiche produit et laissez-vous guider par votre intuition.</li>
        </ul>

        <h3>4. Correspondance des 7 Chakras et des 7 Notes</h3>
        <p>Chaque note de musique entre en résonance avec un centre énergétique spécifique :</p>
        <ul>
          <li>🔴 <strong>DO — Chakra Racine (Muladhara) :</strong> ancrage, sécurité & stabilité</li>
          <li>🟠 <strong>RÉ — Chakra Sacré (Svadhisthana) :</strong> créativité, émotions & vitalité</li>
          <li>🟡 <strong>MI — Plexus Solaire (Manipura) :</strong> confiance en soi & force intérieure</li>
          <li>🟢 <strong>FA — Chakra du Cœur (Anahata) :</strong> amour, compassion & harmonie</li>
          <li>🔵 <strong>SOL — Chakra de la Gorge (Vishuddha) :</strong> communication & expression de soi</li>
          <li>🟣 <strong>LA — Troisième Œil (Ajna) :</strong> intuition, clarté mentale & vision</li>
          <li>⚪ <strong>SI — Chakra Couronne (Sahasrara) :</strong> connexion spirituelle & conscience</li>
        </ul>

        <h3>5. Comment entretenir et nettoyer son bol chantant ?</h3>
        <p>Pour préserver l'éclat et la sonorité de votre instrument :</p>
        <ul>
          <li>🧼 <strong>Nettoyage :</strong> utilisez de l'eau tiède savonneuse avec un peu de jus de citron ou de vinaigre blanc, en frottant doucement à l'aide d'un chiffon doux non abrasif.</li>
          <li>💧 <strong>Séchage :</strong> rincez abondamment et séchez immédiatement avec une serviette propre pour éviter les traces d'eau et l'oxydation.</li>
          <li>☀️ <strong>Stockage :</strong> conservez votre bol dans un endroit sec, à l'abri de l'humidité.</li>
        </ul>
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
        <h2>L'Esprit d'AumVibrations</h2>
        <p class="lead">AumVibrations est né de notre passion pour le yoga, l'Ayurvéda, le son et les traditions ancestrales.</p>
        <p>Nous sommes Catharina et Arpit. Enrichis par nos deux cultures, l'Inde et la France, nous partageons depuis près de 20 ans une même quête d'harmonie et de transmission. Arpit a grandi en Inde où il s'est formé pour transmettre le yoga, la sonothérapie et la méditation. Catharina, également professeure de yoga, y apporte sa passion pour les soins naturels et les approches holistiques.</p>

        <h3>Notre Mission & Nos Engagements</h3>
        <p>AumVibrations est bien plus qu'une boutique : c'est un espace dédié au son, aux vibrations, au bien-être et à la transmission des traditions ancestrales.</p>
        <p>Nous avons créé cet espace pour proposer des objets authentiques et de qualité — bols tibétains, malas, statues et accessoires liés à l'Ayurvéda — mais aussi pour transmettre les connaissances et les pratiques qui leur donnent tout leur sens.</p>
        <ul>
          <li><strong>Bols tibétains authentiques :</strong> sélectionnés et testés un par un par nos soins.</li>
          <li><strong>Accessoires dédiés :</strong> malas 108 perles, graines de Rudraksha, bracelets, statues et objets ayurvédiques (pots Neti, cuivre), etc.</li>
          <li><strong>Formations & transmission :</strong> nous proposons également des formations autour de la sonothérapie et de la mantra-thérapie.</li>
          <li><strong>Éthique & Proximité :</strong> soutien direct aux artisans et accompagnement bienveillant dans le choix de vos objets et instruments.</li>
        </ul>

        <h3>Prix Justes & Garantie Unique</h3>
        <ul>
          <li><strong>Le juste prix :</strong> des tarifs compétitifs pour une qualité que nous sélectionnons avec exigence.</li>
          <li><strong>L'échange illimité :</strong> convaincus de la qualité de nos bols et conscients que vos besoins peuvent évoluer au fil de votre pratique, nous offrons une garantie d'échange illimitée dans le temps sur tous nos bols traditionnels.</li>
        </ul>

        <h3>Une invitation à écouter, pratiquer et transmettre</h3>
        <p>Que vous soyez simplement à la recherche d'un bol chantant, d'un mala ou d'un objet spirituel, que vous souhaitiez approfondir votre pratique personnelle ou vous former à la sonothérapie et aux pratiques liées au son, AumVibrations vous accompagne dans votre cheminement.</p>
        <p>👉 <a href="/products?type=bowls">Découvrir notre collection de bols tibétains</a></p>
        <p>Pour tester leurs vibrations en personne, <a href="/info/essayer-bols">prenez rendez-vous</a> et venez choisir votre bol à notre domicile, à Cucq (62780).</p>
      `
    },
    'essayer-bols': {
      title: 'Venez essayer nos Bols Tibétains sur Rendez-vous',
      content: `
        <p class="lead">Vous préférez écouter la sonorité d'un bol, ressentir sa vibration et le prendre en main avant de vous décider ?</p>
        <p>Nous vous accueillons avec joie au sein de notre studio <strong>AumVibrations</strong> pour une séance d'essai personnalisée.</p>

        <h3>📍 Lieu d'accueil privé & serein</h3>
        <p>Afin de vous offrir une expérience privilégiée, nous vous recevons exclusivement sur rendez-vous à notre studio à Cucq (62780). Notre espace n'étant pas une boutique traditionnelle, ces rencontres sont entièrement dédiées à l'écoute, au ressenti et à la sélection de vos futurs instruments sacrés.</p>

        <h3>✨ Un moment privilégié, sans précipitation</h3>
        <p>Trouver le bol ou l'objet spirituel qui vibre en harmonie avec vous demande du temps et de la présence. Lorsque nous fixons un rendez-vous ensemble :</p>
        <ul class="highlights">
          <li>🤫 <strong>Atmosphère calme :</strong> le créneau vous est entièrement réservé pour essayer les instruments en toute quiétude.</li>
          <li>🤲 <strong>Écoute & Ressenti :</strong> prenez le temps de faire chanter chaque bol et de ressentir sa résonance.</li>
          <li>🌿 <strong>Conseils personnalisés :</strong> bénéficiez de notre accompagnement et de notre expertise de praticiens pour guider votre choix.</li>
        </ul>

        <h3>📞 Comment réserver votre visite ?</h3>
        <p>Pour planifier votre venue et choisir vos instruments dans les meilleures conditions, contactez-nous directement :</p>
        <div class="contact-cards">
          <a class="contact-card" href="tel:+33755626684">
            <span class="contact-card-label">📱 Téléphone (appel ou SMS)</span>
            <span class="contact-card-value">07 55 62 66 84</span>
          </a>
          <a class="contact-card" href="mailto:info@aumvibrations.com">
            <span class="contact-card-label">✉️ E-mail</span>
            <span class="contact-card-value">info&#64;aumvibrations.com</span>
          </a>
        </div>
        <p>📍 <strong>Adresse :</strong> 800 avenue de la Libération, 62780 Cucq</p>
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

        <!-- Demonstration video, currently only on the buying-guide page.
             Self-hosted, so no third-party cookies and no consent prompt. -->
        <figure
          class="info-video"
          [class.info-video-portrait]="video.orientation === 'portrait'"
          *ngIf="video">
          <div class="info-video-frame">
            <video
              [src]="video.src"
              [attr.poster]="video.poster"
              [attr.aria-label]="video.caption"
              controls
              playsinline
              preload="metadata"
              (error)="onVideoUnavailable()"></video>
          </div>
          <figcaption>{{ video.caption }}</figcaption>
        </figure>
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
    :host ::ng-deep .info-content {
      line-height: 1.75;
      color: var(--deep);
      font-size: 1rem;
    }
    :host ::ng-deep .info-content > *:first-child { margin-top: 0; }
    :host ::ng-deep .info-content > *:last-child { margin-bottom: 0; }
    :host ::ng-deep .info-content p { margin: 0 0 1.15rem; }

    /* ---------- Typography ---------- */
    :host ::ng-deep .info-content .lead {
      font-size: 1.12rem;
      line-height: 1.65;
      color: var(--earth);
      padding-bottom: 1.25rem;
      margin-bottom: 1.5rem;
      border-bottom: 1px solid var(--border);
    }
    :host ::ng-deep .info-content h2 {
      margin: 2.25rem 0 1rem;
      color: var(--sage);
      font-size: 1.45rem;
      line-height: 1.3;
      font-weight: 600;
    }
    :host ::ng-deep .info-content h3 {
      display: flex;
      align-items: baseline;
      gap: 0.6rem;
      margin: 2rem 0 0.9rem;
      color: var(--earth);
      font-size: 1.18rem;
      line-height: 1.35;
      font-weight: 600;
    }
    :host ::ng-deep .info-content h3::before {
      content: '';
      flex: 0 0 auto;
      width: 3px;
      height: 1em;
      border-radius: 2px;
      background: var(--sand);
      transform: translateY(0.1em);
    }
    :host ::ng-deep .info-content em { color: var(--earth); }

    /* ---------- Highlight callout ---------- */
    :host ::ng-deep .info-content .note {
      margin: 1.35rem 0;
      padding: 1.05rem 1.25rem;
      background: var(--mist);
      border: 1px solid var(--border);
      border-left: 4px solid var(--sage);
      border-radius: 12px;
    }
    :host ::ng-deep .info-content .note > *:first-child { margin-top: 0; }
    :host ::ng-deep .info-content .note > *:last-child { margin-bottom: 0; }
    :host ::ng-deep .info-content .note ul { margin: 0.75rem 0; }

    /* ---------- Links ---------- */
    :host ::ng-deep .info-content a {
      color: var(--sage);
      font-weight: 500;
      text-decoration: none;
      border-bottom: 1.5px solid rgba(78, 110, 93, 0.35);
      transition: color 0.18s ease, border-color 0.18s ease;
    }
    :host ::ng-deep .info-content a:hover,
    :host ::ng-deep .info-content a:focus-visible {
      color: var(--accent-dark);
      border-bottom-color: var(--accent);
    }
    :host ::ng-deep .info-content a:focus-visible {
      outline: 2px solid var(--sage);
      outline-offset: 3px;
      border-radius: 2px;
    }

    /* ---------- Generic lists ---------- */
    :host ::ng-deep .info-content ul,
    :host ::ng-deep .info-content ol {
      margin: 1.15rem 0;
      padding-left: 1.35rem;
    }
    :host ::ng-deep .info-content li { margin-bottom: 0.6rem; }
    :host ::ng-deep .info-content li::marker { color: var(--sage); }

    /* ---------- Numbered steps ---------- */
    :host ::ng-deep .info-content ol.steps {
      list-style: none;
      counter-reset: step;
      margin: 1.5rem 0;
      padding: 0;
      display: grid;
      gap: 0.85rem;
    }
    :host ::ng-deep .info-content ol.steps > li {
      counter-increment: step;
      position: relative;
      margin: 0;
      padding: 1.15rem 1.25rem 1.15rem 3.9rem;
      background: var(--mist);
      border: 1px solid var(--border);
      border-radius: 12px;
    }
    :host ::ng-deep .info-content ol.steps > li::before {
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
    :host ::ng-deep .info-content ol.steps > li > strong:first-child {
      color: var(--earth);
      font-size: 1.02rem;
    }

    /* ---------- Checklist ---------- */
    :host ::ng-deep .info-content ul.checks {
      list-style: none;
      padding: 0;
      margin: 1.25rem 0;
      display: grid;
      gap: 0.7rem;
    }
    :host ::ng-deep .info-content ul.checks > li {
      position: relative;
      margin: 0;
      padding-left: 1.9rem;
    }
    :host ::ng-deep .info-content ul.checks > li::before {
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

    /* ---------- Emoji-led highlight list (no bullet markers) ---------- */
    :host ::ng-deep .info-content ul.highlights {
      list-style: none;
      padding: 0;
      margin: 1.25rem 0;
      display: grid;
      gap: 0.6rem;
    }
    :host ::ng-deep .info-content ul.highlights > li {
      margin: 0;
    }

    /* ---------- Nested lists ---------- */
    :host ::ng-deep .info-content li > ul,
    :host ::ng-deep .info-content li > ol {
      margin: 0.5rem 0 0.25rem;
    }

    /* ---------- Outcome callouts ---------- */
    :host ::ng-deep .info-content ul.outcomes {
      list-style: none;
      padding: 0;
      margin: 1.25rem 0;
      display: grid;
      gap: 0.85rem;
    }
    :host ::ng-deep .info-content ul.outcomes > li {
      margin: 0;
      padding: 1.05rem 1.25rem;
      border-radius: 12px;
      border: 1px solid var(--border);
      border-left-width: 4px;
      background: var(--mist);
    }
    :host ::ng-deep .info-content ul.outcomes > li.outcome-ok {
      border-left-color: var(--sage);
    }
    :host ::ng-deep .info-content ul.outcomes > li.outcome-no {
      border-left-color: var(--danger);
    }

    /* ---------- Address block ---------- */
    :host ::ng-deep .info-content .address-card {
      display: block;
      margin: 1rem 0 0.25rem;
      padding: 1rem 1.15rem;
      background: var(--surface);
      border: 1px dashed var(--border);
      border-radius: 10px;
      font-style: normal;
      line-height: 1.6;
    }
    :host ::ng-deep .info-content .address-card .address-name {
      display: block;
      font-weight: 700;
      color: var(--earth);
      letter-spacing: 0.01em;
    }

    /* ---------- Contact cards ---------- */
    :host ::ng-deep .info-content .contact-cards {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 0.9rem;
      margin: 1.5rem 0 0.5rem;
    }
    :host ::ng-deep .info-content .contact-card {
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
    :host ::ng-deep .info-content .contact-card:hover,
    :host ::ng-deep .info-content .contact-card:focus-visible {
      transform: translateY(-2px);
      border-color: var(--sage);
      box-shadow: 0 8px 22px rgba(27, 20, 17, 0.09);
    }
    :host ::ng-deep .info-content .contact-card-label {
      font-size: 0.72rem;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: var(--sage);
      font-weight: 600;
    }
    :host ::ng-deep .info-content .contact-card-value {
      font-size: 1.05rem;
      font-weight: 600;
      color: var(--earth);
      overflow-wrap: anywhere;
    }

    /* ---------- Tables ---------- */
    :host ::ng-deep .info-content table {
      width: 100%;
      border-collapse: collapse;
      margin: 1.25rem 0;
      font-size: 0.95rem;
    }
    :host ::ng-deep .info-content th,
    :host ::ng-deep .info-content td {
      border: 1px solid var(--border);
      padding: 0.7rem 0.85rem;
      text-align: left;
    }
    :host ::ng-deep .info-content th {
      background: var(--mist);
      color: var(--earth);
      font-weight: 600;
    }

    /* ---------- Embedded video ---------- */
    .info-video {
      margin: 2.5rem 0 0;
      padding-top: 2rem;
      border-top: 1px solid var(--border);
    }
    .info-video-frame {
      position: relative;
      width: 100%;
      aspect-ratio: 16 / 9;
      background: var(--mist);
      border: 1px solid var(--border);
      border-radius: 12px;
      overflow: hidden;
    }
    /* Vertical clips: keep a phone-shaped frame instead of wide black bars. */
    .info-video-portrait .info-video-frame {
      aspect-ratio: 9 / 16;
      max-width: 340px;
      max-height: 70vh;
      margin: 0 auto;
    }
    .info-video-frame video {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      border: 0;
      display: block;
      object-fit: contain;
      background: #000;
    }
    .info-video figcaption {
      margin-top: 0.75rem;
      font-size: 0.92rem;
      color: var(--earth);
      text-align: center;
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
      :host ::ng-deep .info-content {
        line-height: 1.7;
        overflow-wrap: anywhere;
      }
      :host ::ng-deep .info-content .lead { font-size: 1.05rem; }
      :host ::ng-deep .info-content h2 { font-size: 1.25rem; }
      :host ::ng-deep .info-content h3 { font-size: 1.08rem; }
      :host ::ng-deep .info-content ol.steps > li {
        padding: 1rem 1rem 1rem 1rem;
      }
      :host ::ng-deep .info-content ol.steps > li::before {
        position: static;
        margin-bottom: 0.6rem;
      }
      :host ::ng-deep .info-content ul,
      :host ::ng-deep .info-content ol { padding-left: 1.2rem; }
      :host ::ng-deep .info-content table {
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
  /** Video shown under the copy, when the current page has one. */
  video: {
    src: string;
    poster: string;
    orientation: 'portrait' | 'landscape';
    caption: string;
  } | null = null;
  private currentPage = 'payments';
  private videoUnavailable = false;
  private readonly subscriptions: Subscription[] = [];

  constructor(
    private route: ActivatedRoute,
    private translate: TranslateService
  ) {}

  /** Hide the block rather than show a broken player if the file is missing. */
  onVideoUnavailable(): void {
    this.videoUnavailable = true;
    this.video = null;
  }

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

    this.video = this.currentPage === 'nos-conseils' && !this.videoUnavailable
      ? {
          src: GUIDE_VIDEO_SRC,
          poster: GUIDE_VIDEO_POSTER,
          orientation: GUIDE_VIDEO_ORIENTATION,
          caption: GUIDE_VIDEO_CAPTION[lang]
        }
      : null;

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
