// Runs on GitHub's hosted runner, independently of the Cloud work session.
// Long-lived credentials, API response bodies and JWT claims are never logged.
import { readFile, mkdir, writeFile } from 'node:fs/promises';
const config = JSON.parse(await readFile(new URL('../rehearsal-control.json', import.meta.url)));
const repo = 'anmilited/nyan-play-api-rehearsal-ui';
if (config.repository !== repo || !/^prj_[A-Za-z0-9]+$/.test(config.projectId) ||
    config.projectName !== 'nyan-play-replay-step2b' ||
    !/^pol_[a-z0-9-]+$/.test(config.policyId) ||
    !/^https:\/\/nyan-play-replay-step2b-[a-z0-9]+-anmilited-2762\.vercel\.app$/.test(config.apiOrigin) ||
    config.teamId !== 'team_qNf03ayJSdjEf9rouvt50iiL') throw Error('invalid_fixed_target');
const start = Date.parse(config.publicStart);
const cutoff = start + 20 * 60000;
function checkClock() {
  if (!Number.isSafeInteger(start) || new Date(start).toISOString() !== config.publicStart ||
      Date.parse(process.env.DEADLINE) !== cutoff || start - Date.now() < 60000 ||
      start - Date.now() > 300000) throw Error('invalid_deadline');
}
function isTarget(project) {
  return project.id === config.projectId && project.name === config.projectName;
}
function previewOnly(env) {
  return Array.isArray(env) && env.length === 2 &&
    env.every(e => e.target?.length === 1 && e.target[0] === 'preview' &&
      !e.gitBranch && !e.customEnvironmentIds?.length) &&
    env.some(e => e.key === 'REPLAY_GITHUB_READ_TOKEN' && e.type === 'sensitive') &&
    env.some(e => e.key === 'REPLAY_STATE');
}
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
  if (!isTarget(project)) throw Error('project_identity_failed');
  if (project.ssoProtection?.deploymentType !== 'all') throw Error('project_protection_failed');
  if (project.link) throw Error('unexpected_git_link');
  let metadata = project.env;
  if (metadata == null || (Array.isArray(metadata) && !metadata.length)) {
    // The project response may omit env metadata for short-lived credentials.
    // Same scoped identity, no decryption. Require both exact Preview entries.
    const policy = await request(`https://api.vercel.com/v10/projects/${config.projectId}/env?teamId=${config.teamId}&decrypt=false`,
      {headers:{Authorization:`Bearer ${accessToken}`}});
    if (policy.status !== 200) throw Error(`env_metadata_http_${policy.status}`);
    metadata = (await policy.json()).envs;
  }
  if (!previewOnly(metadata)) throw Error('env_scope_failed');
  const p = await github('GET');
  if (p.status !== 200 || (await p.json()).build_type !== 'workflow') throw Error(`pages_guard_http_${p.status}`);
  return project;
}
async function cleanup() {
  await authenticate();
  const target = await vercel(`/v9/projects/${config.projectId}`);
  if (target.status !== 404 && (target.status !== 200 || !isTarget(await target.json()))) throw Error('wrong_project');
  const result = { protectionRestoreStatus: target.status };
  for (let attempt = 0; target.status !== 404 && attempt < 3; attempt++) {
    const r = await vercel(`/v9/projects/${config.projectId}`, 'PATCH', { ssoProtection: { deploymentType: 'all' } });
    result.protectionRestoreStatus = r.status;
    if ([200, 404].includes(r.status)) break;
    await sleep(2000);
  }
  const p = await vercel(`/v9/projects/${config.projectId}`);
  result.projectReadbackStatus = p.status;
  result.protectionAll = p.status === 404 || (p.status === 200 && (await p.json()).ssoProtection?.deploymentType === 'all');
  if (config.apiOrigin) {
    const anonymous = await fetch(config.apiOrigin + '/source.json', { redirect: 'manual', signal: AbortSignal.timeout(15000) });
    result.anonymousStatus = anonymous.status;
    const location = anonymous.headers.get('location');
    result.anonymousBlocked = [401, 403, 404, 410].includes(anonymous.status) ||
      (anonymous.status >= 300 && anonymous.status < 400 &&
       !!location && new URL(location, config.apiOrigin).origin === 'https://vercel.com');
  }
  await evidence('cleanup', result);
  if (![200, 404].includes(result.protectionRestoreStatus) || !result.protectionAll || (config.apiOrigin && !result.anonymousBlocked)) throw Error('cleanup_not_verified');
}
try {
  if (mode === 'preflight') {
    await verify();
    await cleanup();
    await evidence('preflight', { result: 'PASS', mechanism: 'project-specific-sso-restore-and-404-pages-deployment' });
  } else if (mode === 'verify') {
    await verify();
    checkClock();
    const deadline = cutoff;
    await evidence('armed', { result: 'ARMED', deadline: new Date(deadline).toISOString() });
  } else if (mode === 'wait') {
    const deadline = cutoff;
    if (!Number.isSafeInteger(deadline) || deadline - Date.now() > 1500000) throw Error('invalid_deadline');
    while (Date.now() < deadline) await sleep(Math.min(15000, deadline - Date.now()));
    await cleanup();
  } else if (mode === 'cleanup') await cleanup();
  else if (mode === 'check-ui') {
    const paths = ['panel/', 'panel/index.html', 'panel/index.html?rehearsal=6beec410',
      'panel/panel.mjs', 'panel/config.mjs', 'panel/style.css', 'source.json'];
    const base = 'https://anmilited.github.io/nyan-play-api-rehearsal-ui/';
    for (let attempt = 0; attempt < 12; attempt++) {
      const statuses = await Promise.all(paths.map(async path => (await request(base + path)).status));
      if (statuses.every(status => status === 404)) {
        await evidence('ui-closed', { statuses, result: 'PASS' });
        break;
      }
      if (attempt === 11) throw Error('ui_still_public');
      await sleep(5000);
    }
  }
  else throw Error('invalid_mode');
} catch (error) {
  // Deliberately omit stack traces and upstream bodies/headers.
  const message = /^(?:[a-z_]+(?:_http_\d+)?|pages_restore_http_\d+)$/.test(error.message) ? error.message : 'transport_or_unexpected_failure';
  await evidence('failure', { result: 'FAIL', reason: message });
  console.log(`::error title=Sanitized watchdog failure::${message}`);
  process.exitCode = 1;
}
