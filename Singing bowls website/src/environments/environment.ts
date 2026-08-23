// https://www.builder.io/c/docs/using-your-api-key
export const environment = {
  production: false,
  defaultLanguage: 'en',
  builderApiKey: 'f2d5eaa2155e48249fe4b4eec7d264f0',
  apiUrl: 'http://localhost:3000/api/v1',
  // Public S3 media bucket (same bucket the API serves product media from).
  // Used for static site media such as the buying-guide video.
  mediaBaseUrl: 'https://aumshop-media-paris.s3.eu-west-3.amazonaws.com',
  stripePublishableKey: 'pk_test_51T3MxIBmfVttPDfWCkuMOwCu94ztVc8YYsHtUs4oF4yL8TKTWkK2QcdiLfpLyKL582a5ShJT2JCx5f80URlZMWVT00hZvgWmWT', // Add when you configure Stripe
  googleClientId: '413521987173-gohnvbpn14l04egm1u6sr4oun068ddi6.apps.googleusercontent.com',
  paypalClientId: 'AXH2mYCSKO4WDEaxfou0l-Sua6WRcQJ1jO69T6texxrrP4J3T45V8rUplDbPCS2Eib5NbQMWfL4kXzRJ', // PayPal sandbox client ID
  recaptchaSiteKey: '6Lc9LjwtAAAAACD6Rs6FesYbTObe5-_ngFy8cdHb', // Google reCAPTCHA v2 checkbox site key (aumvibrations)
};
