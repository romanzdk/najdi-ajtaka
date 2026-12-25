import { processApplication } from '../prihlaska.js';

const ALLOWED_ORIGINS = ['https://najdiajtaka.cz', 'https://www.najdiajtaka.cz', 'https://romanzdk.github.io'];
const REPO = 'romanzdk/najdi-ajtaka-prihlasky';
const FAIL = 'Odeslání se nepovedlo. Zkuste to prosím později, nebo nám napište e-mail (odkaz je dole na stránce).';

const json = (data, status, origin) => new Response(status === 204 ? null : JSON.stringify(data), {
  status,
  headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  },
});

const withoutId = (body) => body.replace(/"id": "[^"]*"/, '');

// People often press submit twice or resend after a reload; check the latest 30 issues from the last hour (fails open if GitHub is unavailable) so an identical application is not created twice.
async function alreadySent(result, headers) {
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/issues?state=all&per_page=30`, { headers });
    const list = res.ok ? await res.json() : [];
    const hourAgo = Date.now() - 3600e3;
    return Array.isArray(list) && list.some((i) => i.title === result.title
      && Date.parse(i.created_at) > hourAgo && withoutId(i.body || '') === withoutId(result.body));
  } catch {
    return false;
  }
}

async function turnstileOk(token, ip, secret) {
  if (!token) return false;
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret, response: token, remoteip: ip }),
  });
  return res.ok && (await res.json()).success === true;
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const allowed = ALLOWED_ORIGINS.includes(origin) || (env.ALLOW_LOCALHOST === '1' && origin.startsWith('http://localhost:'));
    const url = new URL(req.url);
    if (url.pathname !== '/prihlaska' || !allowed) return new Response('Not found', { status: 404 });
    if (req.method === 'OPTIONS') return json(null, 204, origin);
    if (req.method !== 'POST') return json({ errors: ['Špatný požadavek.'] }, 405, origin);

    const ip = req.headers.get('CF-Connecting-IP') || '';
    if (env.LIMITER && !(await env.LIMITER.limit({ key: ip })).success) {
      return json({ errors: ['Příliš mnoho pokusů. Zkuste to prosím za pár minut.'] }, 429, origin);
    }

    const tooLong = () => json({ errors: ['Přihláška je moc dlouhá.'] }, 413, origin);
    if (Number(req.headers.get('Content-Length')) > 40000) return tooLong();
    const text = await req.text();
    if (text.length > 10000) return tooLong();
    let raw;
    try {
      raw = JSON.parse(text);
    } catch {
      return json({ errors: ['Špatný požadavek.'] }, 400, origin);
    }
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return json({ errors: ['Špatný požadavek.'] }, 400, origin);
    // Honeypot field is hidden from people; bots fill it. Pretend success so they don't retry.
    if (raw.website) return json({ ok: true }, 200, origin);
    if (!(await turnstileOk(raw.turnstileToken, ip, env.TURNSTILE_SECRET))) {
      return json({ errors: ['Ověření, že nejste robot, se nepovedlo. Obnovte prosím stránku a zkuste to znovu.'] }, 403, origin);
    }

    const id = `p-${Date.now().toString(36)}${crypto.getRandomValues(new Uint32Array(1))[0].toString(36)}`;
    const result = await processApplication(raw, { id });
    if (result.errors) return json({ errors: result.errors }, 422, origin);

    const headers = {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'muj-ajtak-worker',
    };
    if (await alreadySent(result, headers)) return json({ ok: true, duplicate: true }, 200, origin);
    const res = await fetch(`https://api.github.com/repos/${REPO}/issues`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ title: result.title, body: result.body }),
    });
    if (!res.ok) {
      console.error('GitHub issue create failed', res.status, await res.text());
      return json({ errors: [FAIL] }, 502, origin);
    }
    return json({ ok: true }, 200, origin);
  },
};
