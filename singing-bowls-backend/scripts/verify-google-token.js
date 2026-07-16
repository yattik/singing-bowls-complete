/**
 * Google ID token diagnostic.
 *
 * Verifies a Google ID token exactly the way AuthService.googleLogin does, but
 * prints the REAL reason for any failure (audience mismatch, expiry, clock skew,
 * bad signature, network/cert-fetch problems) instead of the generic
 * "Invalid Google token" the API returns to clients.
 *
 * Usage (from singing-bowls-backend/):
 *   node scripts/verify-google-token.js "<google-id-token>"
 *   GOOGLE_ID_TOKEN="<token>" node scripts/verify-google-token.js
 *
 * Get a fresh token from the browser: sign in with Google on the site, and in
 * DevTools > Network find the POST to /auth/google and copy the request body's
 * "idToken" value (tokens expire in ~1h, so grab a fresh one).
 */
const fs = require('fs');
const path = require('path');
const { OAuth2Client } = require('google-auth-library');

// --- read GOOGLE_OAUTH_CLIENT_ID from .env without echoing the whole value ---
function readClientIdFromEnv() {
  if (process.env.GOOGLE_OAUTH_CLIENT_ID) return process.env.GOOGLE_OAUTH_CLIENT_ID.trim();
  const envPath = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(envPath)) return undefined;
  const line = fs
    .readFileSync(envPath, 'utf8')
    .split(/\r?\n/)
    .find((l) => l.startsWith('GOOGLE_OAUTH_CLIENT_ID='));
  if (!line) return undefined;
  return line.slice('GOOGLE_OAUTH_CLIENT_ID='.length).replace(/["']/g, '').trim();
}

function decodeJwtPart(part) {
  try {
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

function mask(id) {
  if (!id) return '(none)';
  return id.length <= 20 ? id : `${id.slice(0, 14)}...${id.slice(-24)}`;
}

async function main() {
  const token = (process.argv[2] || process.env.GOOGLE_ID_TOKEN || '').trim();
  const clientId = readClientIdFromEnv();

  console.log('=== Google ID token diagnostic ===');
  console.log('configured GOOGLE_OAUTH_CLIENT_ID :', mask(clientId));
  if (!clientId) {
    console.log('\nRESULT: FAIL — GOOGLE_OAUTH_CLIENT_ID is not set. Backend cannot verify tokens.');
    process.exit(1);
  }
  if (!token) {
    console.log('\nNo token supplied. Pass it as the first argument or via GOOGLE_ID_TOKEN.');
    process.exit(2);
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    console.log(`\nRESULT: FAIL — not a JWT (expected 3 dot-separated parts, got ${parts.length}).`);
    console.log('The frontend must send response.credential (the ID token), not an access token.');
    process.exit(1);
  }

  const header = decodeJwtPart(parts[0]) || {};
  const claims = decodeJwtPart(parts[1]) || {};
  const now = Math.floor(Date.now() / 1000);

  console.log('\n--- token claims (decoded, NOT verified) ---');
  console.log('alg (header) :', header.alg, '| kid:', header.kid);
  console.log('iss          :', claims.iss);
  console.log('aud          :', mask(claims.aud));
  console.log('azp          :', mask(claims.azp));
  console.log('email        :', claims.email, '| verified:', claims.email_verified);
  console.log('iat          :', claims.iat, claims.iat ? `(${new Date(claims.iat * 1000).toISOString()})` : '');
  console.log('exp          :', claims.exp, claims.exp ? `(${new Date(claims.exp * 1000).toISOString()})` : '');

  console.log('\n--- pre-checks ---');
  const audMatches = claims.aud === clientId;
  console.log('aud === configured client id :', audMatches ? 'YES' : 'NO  <-- mismatch');
  const issOk = claims.iss === 'accounts.google.com' || claims.iss === 'https://accounts.google.com';
  console.log('iss is Google                :', issOk ? 'YES' : 'NO  <-- wrong issuer');
  const expired = typeof claims.exp === 'number' && claims.exp < now;
  console.log('expired                      :', expired ? `YES (exp ${now - claims.exp}s ago)` : 'no');
  const future = typeof claims.iat === 'number' && claims.iat > now + 60;
  console.log('issued in the future (skew)  :', future ? `YES (iat +${claims.iat - now}s)` : 'no');

  console.log('\n--- real verifyIdToken (fetches Google certs, checks signature) ---');
  try {
    const client = new OAuth2Client(clientId);
    const ticket = await client.verifyIdToken({ idToken: token, audience: clientId });
    const p = ticket.getPayload();
    console.log('RESULT: SUCCESS — token is valid. Backend would sign this user in:', p.email);
  } catch (err) {
    console.log('RESULT: FAIL — verifyIdToken threw:');
    console.log('  ', err && err.message ? err.message : String(err));
    if (!audMatches) {
      console.log('\n>>> Likely cause: AUDIENCE MISMATCH. The token was issued for a different');
      console.log('    OAuth client than the one the backend verifies against. Make the frontend');
      console.log('    googleClientId and the backend GOOGLE_OAUTH_CLIENT_ID the SAME value.');
    } else if (expired || future) {
      console.log('\n>>> Likely cause: token expiry / server clock skew. Use a fresh token and');
      console.log('    make sure the server clock is accurate (NTP).');
    } else {
      console.log('\n>>> aud/iss/exp look fine — check network egress to www.googleapis.com');
      console.log('    (cert fetch) from the server, or that the token is fresh and unmodified.');
    }
    process.exit(1);
  }
}

main().catch((e) => {
  console.error('Diagnostic crashed:', e);
  process.exit(1);
});
