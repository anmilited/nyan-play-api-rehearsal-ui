// Runs on GitHub's hosted runner, independently of the Cloud work session.
// Long-lived credentials, API response bodies and JWT claims are never logged.
import { readFile, mkdir, writeFile } from 'node:fs/promises';
const config = JSON.parse(await readFile(new URL('../rehearsal-control.json', import.meta.url)));
const repo = 'anmilited/nyan-play-api-rehearsal-ui';
if (config.repository !== repo || !/^prj_[A-Za-z0-9]+$/.test(config.projectId) ||
    config.projectName !== 'nyan-play-tokenless-qa-20261212' ||
    config.teamId !== 'team_qNf03ayJSdjEf9rouvt50iiL') throw Error('invalid_fixed_target');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const mode = process.argv[2];
async function request(url, options = {}) {
  return fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(15000) });
}
let accessToken;
async function authenticate() {
  const url = new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
  url.searchParams.set('audience', 'https://github.com/anmilited');
  const issued = await request(url, { headers: { Authorization: `Bearer ${process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}` } });
  if (!issued.ok) throw Error(`oidc_issue_http_${issued.status}`);
  const { value } = await issued.json();
  if (typeof value !== 'string') throw Error('oidc_issue_invalid');
  console.log(`::add-mask::${value}`);
  const exchanged = await request('https://api.vercel.com/login/oauth/token', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
      client_id: 'cl_HYyOPBNtFMfHhaUn9L4QPfTZz6TP47bp',
      subject_token_type: 'urn:ietf:params:oauth:token-type:id_token',
      requested_token_type: 'urn:ietf:params:oauth:token-type:access_token',
      subject_token: value, team_id_or_slug: config.teamId, policy_id: config.policyId,
    }),
  });
  if (!exchanged.ok) throw Error(`oidc_exchange_http_${exchanged.status}`);
  const token = (await exchanged.json()).access_token;
  if (typeof token !== 'string') throw Error('oidc_exchange_invalid');
  console.log(`::add-mask::${token}`);
  accessToken = token;
}
function vercel(path, method = 'GET', body) {
  return request(`https://api.vercel.com${path}?teamId=${config.teamId}`, {
    method, headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
function github(method, body) {
  return request(`https://api.github.com/repos/${repo}/pages`, {
    method, headers: { Authorization: `Bearer ${process.env.GH_TOKEN}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
async function evidence(name, result) {
  const value = { at: new Date().toISOString(), projectId: config.projectId, ...result };
  await mkdir('evidence', { recursive: true });
  await writeFile(`evidence/${name}.json`, JSON.stringify(value, null, 2));
  console.log(JSON.stringify(value));
  console.log(`::notice title=Sanitized watchdog ${name}::${JSON.stringify(value)}`);
}
async function verify() {
  await authenticate();
  const r = await vercel(`/v9/projects/${config.projectId}`);
  if (r.status !== 200) throw Error(`project_read_http_${r.status}`);
  const project = await r.json();
  if (project.id !== config.projectId || project.name !== config.projectName ||
      project.ssoProtection?.deploymentType !== 'all' || (project.env || []).length !== 0 || project.link) throw Error('project_guard_failed');
  const p = await github('GET');
  if (p.status !== 200 || (await p.json()).build_type !== 'workflow') throw Error(`pages_guard_http_${p.status}`);
  return project;
}
async function cleanup() {
  await authenticate();
  const result = {};
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await vercel(`/v9/projects/${config.projectId}`, 'DELETE');
    result.projectDeleteStatus = r.status;
    if ([200, 204, 404].includes(r.status)) break;
    await sleep(2000);
  }
  const p = await vercel(`/v9/projects/${config.projectId}`);
  result.projectReadbackStatus = p.status;
  // Unpublish only this independent UI, never the game or portal Pages site.
  const ui = await github('DELETE'); result.pagesDeleteStatus = ui.status;
  const uiRead = await github('GET'); result.pagesReadbackStatus = uiRead.status;
  await evidence('cleanup', result);
  if (![200, 204, 404].includes(result.projectDeleteStatus) || p.status !== 404 ||
      ![204, 404].includes(ui.status) || uiRead.status !== 404) throw Error('cleanup_not_verified');
}
try {
  if (mode === 'preflight') {
    const p = await verify();
    if (p.hasDeployments || Object.values(p.targets || {}).some(Boolean)) throw Error('preflight_project_not_empty');
    await cleanup();
    const restored = await github('POST', { build_type: 'workflow' });
    const page = await github('GET');
    if (![201, 202, 409].includes(restored.status) || page.status !== 200 || (await page.json()).build_type !== 'workflow') throw Error(`pages_restore_http_${restored.status}`);
    await evidence('preflight', { result: 'PASS', pagesRestoreStatus: restored.status });
  } else if (mode === 'verify') {
    await verify();
    const deadline = Date.parse(process.env.DEADLINE);
    if (!Number.isFinite(deadline) || deadline - Date.now() < 300000 || deadline - Date.now() > 1500000) throw Error('invalid_deadline');
    await evidence('armed', { result: 'ARMED', deadline: new Date(deadline).toISOString() });
  } else if (mode === 'wait') {
    const deadline = Date.parse(process.env.DEADLINE);
    if (!Number.isFinite(deadline) || deadline - Date.now() > 1500000) throw Error('invalid_deadline');
    while (Date.now() < deadline) await sleep(Math.min(15000, deadline - Date.now()));
    await cleanup();
  } else if (mode === 'cleanup') await cleanup();
  else throw Error('invalid_mode');
} catch (error) {
  // Deliberately omit stack traces and upstream bodies/headers.
  const message = /^(?:[a-z_]+(?:_http_\d+)?|pages_restore_http_\d+)$/.test(error.message) ? error.message : 'transport_or_unexpected_failure';
  await evidence('failure', { result: 'FAIL', reason: message });
  console.log(`::error title=Sanitized watchdog failure::${message}`);
  process.exitCode = 1;
}
