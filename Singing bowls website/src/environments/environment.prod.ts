export const environment = {
  production: true,
  defaultLanguage: 'fr',
  builderApiKey: 'f2d5eaa2155e48249fe4b4eec7d264f0',
  apiUrl: 'https://singing-bowls-complete-deploy.onrender.com/api/v1',
  // Public S3 media bucket (same bucket the API serves product media from).
  // Used for static site media such as the buying-guide video.
  mediaBaseUrl: 'https://aumshop-media-paris.s3.eu-west-3.amazonaws.com',
  // Stripe LIVE publishable key (client-side/publishable). Live payments enabled.
  stripePublishableKey: 'pk_live_51T3Mx7BQRF0ydc35UX3aKH9UDWA6v3thSwtGnqiyTzLQJGXkMy8Dv3JkFsdOqGDT59b64lWTNbdvhuGpX0GXypoV001m8wGCv2',
  googleClientId: '413521987173-gohnvbpn14l04egm1u6sr4oun068ddi6.apps.googleusercontent.com',
  // PayPal production client ID (client-side/publishable). Live payments enabled.
  paypalClientId: 'AYvOWL1A_NPXh27ht3j4QKb3cB_n81l_16Optmgmy2y4VT2InCnsaZ6WMr_LEkp1fyUokcwMfJYtQzrj',
  // Google reCAPTCHA v2 checkbox site key (aumvibrations).
  recaptchaSiteKey: '6Lc9LjwtAAAAACD6Rs6FesYbTObe5-_ngFy8cdHb',
};
