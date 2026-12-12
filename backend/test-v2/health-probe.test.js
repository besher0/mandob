'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {healthUrl,probeHealth}=require('../scripts/health-probe');
test('probe rejects insecure and credential-bearing remote URLs',()=>{
  assert.equal(healthUrl('http://127.0.0.1:3000/healthz').pathname,'/healthz');
  assert.equal(healthUrl('https://example.test/healthz').protocol,'https:');
  for(const u of ['http://example.test/healthz','https://user:pass@example.test/healthz','https://example.test/healthz?token=x','file:///etc/passwd'])
    assert.throws(()=>healthUrl(u));
});
test('probe checks status and bounded JSON, without revealing private response bodies',async()=>{
  const url='https://example.test/healthz';
  const check=(body,status=200)=>probeHealth(url,{fetcher:async(_url,options)=>{
    assert.equal(options.redirect,'error');assert.ok(options.signal);
    return new Response(body,{status});
  }});
  assert.equal((await check('{"status":"ok"}')).ok,true);
  const unavailable=await check('private info',503);
  assert.equal(unavailable.ok,false);assert.equal(unavailable.reason,'http_status');
  assert.doesNotMatch(JSON.stringify(unavailable),/private info/);
  assert.equal((await check('{"status":"unavailable"}')).reason,'not_ready');
  assert.equal((await check('x'.repeat(4097))).reason,'invalid_body');
  assert.equal((await probeHealth(url,{fetcher:async()=>{throw Error('private URL')}})).reason,'network_or_timeout');
});
