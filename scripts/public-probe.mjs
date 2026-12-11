import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const control = JSON.parse(await readFile(new URL('../rehearsal-control.json', import.meta.url)));
const origin = control.apiOrigin;
const pages = 'https://anmilited.github.io';
const pageUrl = pages + '/nyan-play-api-rehearsal-ui/panel/';
const sourceSha = '1ee8d1907215ab3861ed85cb6c537081f50d9666';
const codeHash = '063b0d3b78d6fc2e0f7547cfef5320536b976fa90eca23b2457314a2e26e4a5c';
if (!origin || new URL(origin).origin !== origin || new URL(origin).protocol !== 'https:' ||
    !new URL(origin).hostname.endsWith('-anmilited-2762.vercel.app')) throw Error('fixed_target_required');
const probe = JSON.stringify({ schema: 'nyan-play-closed-api-probe-v1', purpose: 'confirm-collection-is-disabled' });
const rows = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
function record(id, pass, details = {}) {
  const row = { id, pass, ...details }; rows.push(row);
  console.log(`::notice title=Sanitized public probe::${JSON.stringify(row)}`);
  if (!pass) throw Error(id + '_failed');
}
function req(path, method = 'GET', headers = {}, body) {
  return fetch(origin + path, { method, headers, ...(body === undefined ? {} : { body }),
    redirect: 'manual', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) });
}
const normalHeaders = { Origin: pages, 'Content-Type': 'application/json' };
let browser;
try {
  const r = await req('/source.json', 'GET', { Origin: pages });
  if (process.env.MODE === 'protected') {
    record('anonymous_protected', [401, 403].includes(r.status) || (r.status >= 300 && r.status < 400), { http: r.status });
  } else {
    const m = r.status === 200 ? await r.json() : null;
    record('anonymous_manifest_identity', r.status === 200 && m?.sourceSha === sourceSha && m?.codeSha256 === codeHash &&
      m?.collection === 'permanently-disabled' && m?.dependencies === 0 && m?.readsRequestBody === false &&
      r.headers.get('access-control-allow-origin') === pages, { http: r.status, sourceSha, codeHash });
    const options = await req('/api/research-report', 'OPTIONS', { Origin: pages, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' });
    record('options_cors', options.status === 204 && options.headers.get('access-control-allow-origin') === pages &&
      options.headers.get('access-control-allow-credentials') === null && options.headers.get('x-nyan-rehearsal-hash') === codeHash, { http: options.status });
    const post = await req('/api/research-report', 'POST', normalHeaders, probe);
    const closed = post.status === 503 ? await post.json() : null;
    record('post_collection_closed', post.status === 503 && closed?.ok === false && closed?.error === 'collection_not_enabled' &&
      post.headers.get('x-nyan-rehearsal-sha') === sourceSha && post.headers.get('x-nyan-rehearsal-hash') === codeHash, { http: post.status });
    const badOrigin = await req('/api/research-report', 'POST', { ...normalHeaders, Origin: 'https://invalid.example' }, probe);
    record('invalid_origin_rejected', badOrigin.status === 403 && badOrigin.headers.get('access-control-allow-origin') === null, { http: badOrigin.status });
    for (const [id, extra] of [['cookie_rejected', { Cookie: 'synthetic_probe=not-a-real-cookie' }], ['authorization_rejected', { Authorization: 'Bearer synthetic-invalid-probe' }]]) {
      const response = await req('/api/research-report', 'POST', { ...normalHeaders, ...extra }, probe);
      const body = response.status === 403 ? await response.json() : null;
      record(id, response.status === 403 && body?.error === 'credentials_not_allowed', { http: response.status });
    }
    const { chromium } = await import(pathToFileURL(process.env.RUNNER_TEMP + '/nyan-probe-deps/node_modules/playwright/index.mjs'));
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const context = await browser.newContext();
    await context.route('**/*', route => [origin, pages].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort());
    const page = await context.newPage();
    const nav = await page.goto(pageUrl, { waitUntil: 'networkidle', timeout: 30000 });
    record('pages_screen_https', nav.status() === 200, { http: nav.status() });
    await page.locator('#start').click();
    await page.waitForFunction(() => document.getElementById('export').value.length > 0, { timeout: 20000 });
    const result = JSON.parse(await page.locator('#export').inputValue());
    record('real_browser_cross_origin_panel', result.passed === true && result.rows.length === 4 && result.rows.every(x => x.pass), {
      browser: 'headless-chromium', rows: result.rows.map(({ id, pass, http }) => ({ id, pass, http })),
    });
    await browser.close(); browser = undefined;
    const offset = Date.now() % 60000;
    if (offset > 43000) await sleep(62000 - offset);
    let edge429 = 0, handler429 = 0;
    for (let i = 0; i < 32; i++) {
      const response = await req('/api/research-report', 'POST', normalHeaders, probe);
      if (response.status === 429) {
        if (response.headers.get('x-nyan-rehearsal') === 'nyan-play-tokenless-closed-v1') handler429++;
        else edge429++;
      }
      await response.body?.cancel();
    }
    record('edge_rate_limit', edge429 > 0, { edge429, handler429, maximumBurstRequests: 32 });
  }
  console.log(`::notice title=Sanitized public probe summary::${JSON.stringify({ result: 'PASS', mode: process.env.MODE, at: new Date().toISOString(), rows: rows.length })}`);
} catch (error) {
  const code = /^[a-z_]+$/.test(error.message) ? error.message : 'transport_or_browser_failure';
  console.log(`::error title=Sanitized public probe failure::${code}`);
  process.exitCode = 1;
} finally { await browser?.close(); }
