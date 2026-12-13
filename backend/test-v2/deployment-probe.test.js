'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {deploymentOrigin,entryAssets,probeDeployment}=require('../scripts/deployment-probe');
const origin='https://example.test';
const html='<html><div id="root"></div><script type="module" src="/assets/index-abcd.js"></script><link rel="stylesheet" href="/assets/index-abcd.css"></html>';
function fixture({apiStatus=401,assetType='application/javascript',indexCache='no-cache',page=html}={}){
  return async(raw,options)=>{
    const u=new URL(raw);
    assert.equal(u.origin,origin);
    assert.equal(options.redirect,'error');
    assert.equal(options.credentials,'omit');
    const headers={'cache-control':'no-store','content-type':'application/json'};
    if(u.pathname==='/livez'||u.pathname==='/healthz')return new Response('{"status":"ok"}',{headers});
    if(u.pathname==='/api/me')return new Response('{"error":"unauthorized"}',{status:apiStatus,headers:{...headers,'x-content-type-options':'nosniff'}});
    if(u.pathname==='/')return new Response(options.method==='HEAD'?null:page,
      {headers:{'cache-control':indexCache,'content-type':'text/html'}});
    return new Response(null,{headers:{'cache-control':'public, max-age=31536000, immutable',
      'content-type':u.pathname.endsWith('.css')?'text/css':assetType}});
  };
}
test('deployment probe checks health, anonymous API isolation, entry assets and HTML cache',async()=>{
  const result=await probeDeployment(origin,{fetcher:fixture()});
  assert.equal(result.ok,true);
  assert.ok(result.checks.every(c=>c.ok));
  for(const options of [{apiStatus:200},{assetType:'text/html'},{indexCache:'public,max-age=3600'}]){
    assert.equal((await probeDeployment(origin,{fetcher:fixture(options)})).ok,false);
  }
});
test('probe refuses untrusted origins, development bundles and external scripts',async()=>{
  for(const raw of ['http://example.test','https://user:pass@example.test','https://example.test/x','https://example.test/?token=private'])
    assert.throws(()=>deploymentOrigin(raw));
  assert.equal(deploymentOrigin('http://127.0.0.1:3010'),'http://127.0.0.1:3010');
  assert.throws(()=>entryAssets('<script src="/src/main.tsx"></script>',origin));
  assert.throws(()=>entryAssets('<script src="https://elsewhere.test/assets/index.js"></script>',origin));
  const result=await probeDeployment(origin,{fetcher:fixture({page:'<div id="root"></div>'})});
  assert.equal(result.ok,false);
  assert.ok(result.checks.some(c=>c.reason==='invalid_or_missing_production_assets'));
});
test('probe does not disclose response contents or exception values',async()=>{
  const result=await probeDeployment(origin,{fetcher:async()=>{throw Error('private data');}});
  assert.equal(result.ok,false);
  assert.doesNotMatch(JSON.stringify(result),/private data|example\.test/);
  const oversized=await probeDeployment(origin,{fetcher:async()=>new Response('private data'.repeat(500))});
  assert.equal(oversized.ok,false);
  assert.doesNotMatch(JSON.stringify(oversized),/private data/);
});
