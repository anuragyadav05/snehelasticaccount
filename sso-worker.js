/* Cloudflare Worker: turns a verified Firebase ID token into a Firebase custom token.
   Secrets (Worker > Settings > Variables and Secrets, type "Secret"). Never write them in this file:
     FIREBASE_API_KEY  the Web API key of the Firebase project
     SA_EMAIL          "client_email" from the service account JSON
     SA_KEY            "private_key" from the service account JSON (the whole text, BEGIN to END)       */

const ALLOWED_ORIGIN = 'https://account.snehelastic.com';
const AUDIENCE = 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit';

const cors = { 'Access-Control-Allow-Origin': ALLOWED_ORIGIN, 'Access-Control-Allow-Methods': 'POST, OPTIONS',
               'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Max-Age': '600', 'Vary': 'Origin' };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } });

const b64url = data => {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  let bin = ''; bytes.forEach(b => bin += String.fromCharCode(b));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

async function importKey(pem) {
  const body = pem.replace(/\\n/g, '\n').replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(body), c => c.charCodeAt(0));
  return crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
}

async function customToken(uid, env) {
  const iat = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({ iss: env.SA_EMAIL, sub: env.SA_EMAIL, aud: AUDIENCE, iat, exp: iat + 3000, uid }));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', await importKey(env.SA_KEY), new TextEncoder().encode(header + '.' + claims));
  return header + '.' + claims + '.' + b64url(sig);
}

export default {
  async fetch(request, env) {
    if (request.headers.get('Origin') !== ALLOWED_ORIGIN) return new Response('Forbidden', { status: 403 });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
    try {
      const { idToken } = await request.json();
      if (!idToken || typeof idToken !== 'string') return json({ error: 'missing_token' }, 400);
      const look = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + env.FIREBASE_API_KEY, {
        // The Firebase web key is usually limited to your websites. A Worker has no website address, so we send one.
        method: 'POST', headers: { 'content-type': 'application/json', 'Referer': ALLOWED_ORIGIN + '/' }, body: JSON.stringify({ idToken })
      });
      if (!look.ok) {
        let detail = ''; try { detail = (await look.json()).error?.message || ''; } catch (e) {}
        return json({ error: 'invalid_token', detail }, 401);
      }
      const uid = ((await look.json()).users || [])[0]?.localId;
      if (!uid) return json({ error: 'invalid_token' }, 401);
      return json({ token: await customToken(uid, env) });
    } catch (e) {
      return json({ error: 'server_error', detail: String(e && e.message || e).slice(0, 120) }, 500);
    }
  }
};
