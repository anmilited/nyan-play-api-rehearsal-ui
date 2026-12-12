// Negative capability test only: no deployment, no publication, SSO all only.
import {readFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {createHash,createPublicKey,verify} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
const config=JSON.parse(await readFile('step2c-isolated.json'));
const pk=Buffer.from('MCowBQYDK2VwAyEA9w6XxFppqVcN1QX3J0-l5UmbCJ-Bl4E26zRyWWw-0Qs','base64url');
const pin='ecb26d2750c5f6623eb90596d8438075f2852e32c55ea1f166dc0a1439e45ce3';
const id=config.projectId,path='/v9/projects/'+id,mode=process.argv[2];
function ensure(value){if(!value) throw Error('blocked')}
ensure(config.teamId==='team_qNf03ayJSdjEf9rouvt50iiL' && /^prj_[A-Za-z0-9]+$/.test(id) && /^pol_[a-z0-9-]+$/.test(config.policyId));
ensure(createHash('sha256').update(pk).digest('hex')===pin);
ensure(process.env.GITHUB_REF==='refs/heads/main' && Number.isSafeInteger(config.deadline) &&
  Date.now()<config.deadline && config.deadline-Date.now()<=1800000);
const event=(test,data={})=>console.log('::notice title=Step2C result::'+JSON.stringify({test,at:new Date().toISOString(),...data}));
async function request(url, options = {}) {
  return fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(5000) });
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

async function read(){
  const r=await vercel(path);
  ensure(r.status===200);
  const p=await r.json();
  ensure(p.id===id && p.accountId===config.teamId && p.name==='nyan-play-watchdog-step2c' &&
    p.ssoProtection?.deploymentType==='all' && !p.link && !Object.keys(p.targets||{}).length);
  const state=p.devCommand===null || p.devCommand===undefined?'default':
    p.devCommand==='node --version'?'marker':'unknown';
  ensure(state!=='unknown');
  return {state,updatedAt:p.updatedAt??null,revisionField:Object.hasOwn(p,'revision'),sso:'all'};
}
async function close(reason){
  await authenticate();
  await read();
  const r=await vercel(path,'PATCH',{ssoProtection:{deploymentType:'all'}});
  ensure(r.status===200);
  const after=await read();
  event('protect',{reason,http:r.status,sso:after.sso,admission:false});
}
async function stall(test){
  // Isolate synchronous code in a process without inherited credentials.
  const child=spawn(process.execPath,['-e',
    "process.stdout.write('ready');Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0)"],
    {env:{},stdio:['ignore','pipe','ignore']});
  const started=Date.now();
  let ready=false;
  const timer=setTimeout(()=>child.kill('SIGKILL'),1500);
  child.stdout.once('data',()=>{ready=true});
  const signal=await new Promise(resolve=>child.once('exit',(_,s)=>resolve(s)));
  clearTimeout(timer);
  ensure(signal==='SIGKILL' && ready);
  event(test,{signal,ms:Date.now()-started});
}
async function observe(baseline){
  const receipt=await disconnect(baseline);
  let phase=0;
  const stop=Math.min(config.deadline,Date.now()+95000);
  event('observation',{phase,...baseline});
  phase++;
  while(Date.now()<stop){
    const value=await read();
    if(value.state===['default','marker','default'][phase]){
      const beforeExpiry=Date.now()<receipt.expires;
      const matches=receipt.updatedAt===value.updatedAt && value.state===baseline.state;
      event('observation',{phase,...value,beforeExpiry,matches,allow:false});
      if(phase===1){
        await close('signed_baseline_changed');
        ensure(!matches && beforeExpiry);
      }
      if(++phase===3) return;
    }
    await sleep(1000);
  }
  throw Error('sample_timeout');
}
async function disconnect(baseline){
  const run=process.env.GITHUB_RUN_ID,sha=process.env.GITHUB_SHA;
  const nonce=createHash('sha256').update(config.challenge+':'+run+':'+sha).digest('hex');
  const end=Math.min(Date.now()+90000,config.deadline);
  while(Date.now()<end){
    const r=await request('https://api.github.com/repos/anmilited/nyan-play-api-rehearsal-ui/contents/step2c-reply-'+run+'.txt?ref=main',
      {headers:{accept:'application/vnd.github.raw+json',authorization:'Bearer '+process.env.GH_TOKEN},cache:'no-store'});
    if(r.status===404){await sleep(1800);continue}
    ensure(r.status===200);
    const raw=(await r.text()).trim();
    ensure(raw.length<1600 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(raw));
    const [body,sig]=raw.split('.').map(x=>Buffer.from(x,'base64url'));
    ensure(verify(null,body,createPublicKey({key:pk,format:'der',type:'spki'}),sig));
    const {issued}=JSON.parse(body.toString());
    const {updatedAt}=baseline||await read();
    const expected={schema:'step2c-no-deploy-negative-probe-v1',id,sha,run,nonce,updatedAt,sso:'all',deployments:0,issued,expires:issued+12000,allow:false};
    ensure(Number.isSafeInteger(issued) && body.equals(Buffer.from(JSON.stringify(expected))) &&
      issued<=Date.now() && Date.now()<expected.expires);
    event('negative_signature',{ageMs:Date.now()-issued,allow:false});
    if(baseline) return expected;
    const began=Date.now();
    const next=await request('https://api.github.com/repos/anmilited/nyan-play-api-rehearsal-ui/contents/step2c-renew-'+run+'.txt?ref=main',
      {headers:{accept:'application/vnd.github.raw+json',authorization:'Bearer '+process.env.GH_TOKEN}});
    ensure(next.status===404);
    event('signer_unavailable',{http:next.status,ms:Date.now()-began});
    return;
  }
  throw Error('no_proof');
}
try{
  await authenticate();
  const status=await read();
  if(mode==='check')event('isolated',status);
  else if(mode==='backup'){
    const deadline=Date.now()+75000;
    ensure(deadline<config.deadline);
    event('independent_timer',{deadline});
    await sleep(Math.max(0,deadline-Date.now()));
    await close('backup_timer');
  }else if(mode==='stall'){
    await stall('observe_timeout');
    await stall('subscribe_timeout');
    await close('timeout');
  }else if(mode==='observe'){
    ensure(status.state==='default');
    await observe(status);
    await close('change_test_no_lease');
    await stall('observe_timeout');
    await stall('subscribe_timeout');
  }else if(mode==='disconnect'){
    await disconnect();
    await close('signer_lost');
  }else throw Error('invalid');
}catch{
  event('blocked',{mode});
  try{await close('failure')}catch{event('protection_unverified')}
  process.exitCode=1;
}
