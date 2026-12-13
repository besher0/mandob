'use strict';
const {healthUrl}=require('./health-probe');
const {performance}=require('node:perf_hooks');

function deploymentOrigin(raw){
  const u=healthUrl(raw);
  if(u.pathname!=='/')throw Error('Use the site origin, without a path');
  return u.origin;
}
function hasDirective(headers,name){
  return (headers.get('cache-control')||'').split(',').some(s=>s.trim().toLowerCase()===name);
}
function revalidates(headers){
  return hasDirective(headers,'no-store')||hasDirective(headers,'no-cache')||
    (hasDirective(headers,'max-age=0')&&hasDirective(headers,'must-revalidate'));
}
async function boundedBody(response,limit){
  const reader=response.body?.getReader();
  if(!reader)throw Error('Missing response body');
  const chunks=[];let size=0;
  try{
    while(true){
      const {value,done}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>limit){await reader.cancel();throw Error('Response too large');}
      chunks.push(Buffer.from(value));
    }
  }finally{reader.releaseLock();}
  return Buffer.concat(chunks).toString('utf8');
}
function entryAssets(html,origin){
  const assets=new Map();
  // Only inspect generated local Vite scripts and stylesheets, never execute
  // HTML or follow arbitrary links found in a document.
  for(const match of html.matchAll(/<(script|link)\b[^>]*>/gi)){
    const tag=match[0],script=match[1].toLowerCase()==='script';
    if(!script&&!/\brel\s*=\s*["']stylesheet["']/i.test(tag))continue;
    const attr=tag.match(script?/\bsrc\s*=\s*["']([^"']+)["']/i:/\bhref\s*=\s*["']([^"']+)["']/i);
    if(!attr)continue;
    const url=new URL(attr[1],origin+'/');
    if(url.origin!==origin||url.username||url.password||url.search||url.hash||
       !/^\/assets\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(url.pathname))
      throw Error('Unexpected entry asset');
    if(script&&!url.pathname.endsWith('.js')||!script&&!url.pathname.endsWith('.css'))
      throw Error('Unexpected entry asset type');
    assets.set(url.pathname,script?'js':'css');
    if(assets.size>20)throw Error('Too many entry assets');
  }
  if(![...assets.values()].includes('js'))throw Error('Missing production entry script');
  return [...assets].map(([path,type])=>({path,type}));
}
async function probeDeployment(raw,{fetcher=fetch,timeoutMs=5000,now=()=>performance.now()}={}){
  const origin=deploymentOrigin(raw);
  if(!Number.isSafeInteger(timeoutMs)||timeoutMs<100||timeoutMs>60000)throw Error('Invalid timeout');
  const checks=[];
  async function check(name,path,validate,{method='GET',limit=4096,required=true}={}){
    const started=now();
    let status=null,body;
    try{
      const response=await fetcher(origin+path,{
        method,redirect:'error',credentials:'omit',
        signal:AbortSignal.timeout(timeoutMs),headers:{Accept:'*/*'}
      });
      status=response.status;
      if(method==='GET')body=await boundedBody(response,limit);
      const reason=validate(response,body);
      checks.push({name,required,ok:!reason,status,reason:reason||'ok',elapsedMs:Math.round(now()-started)});
      return !reason?body:undefined;
    }catch{
      checks.push({name,required,ok:false,status,reason:'network_timeout_or_invalid_response',
        elapsedMs:Math.round(now()-started)});
    }
  }
  const json=(r)=>/^application\/json(?:;|$)/i.test(r.headers.get('content-type')||'');
  for(const path of ['/livez','/healthz'])await check(path.slice(1),path,(r,b)=>{
    if(r.status!==200||!json(r))return 'health_status_or_type';
    if(!hasDirective(r.headers,'no-store'))return 'health_cache_policy';
    return JSON.parse(b)?.status==='ok'?null:'health_not_ready';
  });
  await check('anonymous_api','/api/me',(r,b)=>{
    if(r.status!==401||!json(r))return 'expected_unauthorized_json';
    if(!hasDirective(r.headers,'no-store'))return 'api_cache_policy';
    if(r.headers.get('x-content-type-options')?.toLowerCase()!=='nosniff')return 'api_nosniff';
    if(r.headers.has('x-powered-by'))return 'api_powered_by';
    return typeof JSON.parse(b)?.error==='string'?null:'invalid_error_contract';
  });
  const html=await check('index','/',(r,b)=>{
    if(r.status!==200||!/^text\/html(?:;|$)/i.test(r.headers.get('content-type')||''))return 'index_status_or_type';
    if(!/\bid\s*=\s*["']root["']/i.test(b))return 'missing_spa_root';
    return null;
  },{limit:262144});
  if(html!==undefined){
    await check('index_cache','/',r=>r.status===200&&revalidates(r.headers)?null:'index_must_revalidate',{method:'HEAD'});
    let assets;
    try{assets=entryAssets(html,origin);}
    catch{checks.push({name:'entry_assets',required:true,ok:false,reason:'invalid_or_missing_production_assets'});}
    if(assets)for(const [i,asset] of assets.entries()){
      await check('entry_'+asset.type+'_'+(i+1),asset.path,r=>{
        const type=r.headers.get('content-type')||'';
        if(r.status!==200)return 'asset_status';
        return (asset.type==='js'?/^(?:text|application)\/javascript(?:;|$)/i:/^text\/css(?:;|$)/i).test(type)
          ?null:'asset_wrong_mime_or_spa_fallback';
      },{method:'HEAD'});
      await check('asset_cache_'+(i+1),asset.path,r=>
        r.status===200&&hasDirective(r.headers,'immutable')&&
        /(?:^|,)\s*max-age\s*=\s*(?:[1-9]\d{6,})\s*(?:,|$)/i.test(r.headers.get('cache-control')||'')
          ?null:'recommend_long_immutable_cache',{method:'HEAD',required:false});
    }
  }
  return {ok:checks.every(c=>!c.required||c.ok),checks};
}
if(require.main===module){
  probeDeployment(process.argv[2]||process.env.MANDOB_SITE_ORIGIN).then(result=>{
    console.log(JSON.stringify(result,null,2));
    process.exitCode=result.ok?0:1;
  }).catch(()=>{
    console.error('Invalid deployment probe configuration');
    process.exitCode=2;
  });
}
module.exports={deploymentOrigin,entryAssets,revalidates,probeDeployment};
