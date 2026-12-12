'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {app}=require('../src/app');

test('origin policy and cache protection apply before login and body parsing',async()=>{
  const previous=process.env.WEB_ORIGIN;
  process.env.WEB_ORIGIN='http://localhost:5173';
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port;
  try{
    const options=origin=>fetch(base+'/api/login',{method:'OPTIONS',
      headers:{Origin:origin,'Access-Control-Request-Method':'POST'}});
    const permitted=await options(process.env.WEB_ORIGIN);
    assert.equal(permitted.status,204);
    assert.equal(permitted.headers.get('access-control-allow-origin'),process.env.WEB_ORIGIN);
    assert.equal(permitted.headers.get('access-control-allow-credentials'),'true');
    assert.match(permitted.headers.get('vary'),/Origin/i);
    assert.equal(permitted.headers.get('cache-control'),'no-store');
    const denied=await options('https://untrusted.invalid');
    assert.equal(denied.status,403);
    assert.equal(denied.headers.get('access-control-allow-origin'),null);
    assert.equal(denied.headers.get('cache-control'),'no-store');
    const malformed=await fetch(base+'/api/login',{method:'POST',
      headers:{Origin:process.env.WEB_ORIGIN,'Content-Type':'application/json'},body:'{'});
    assert.equal(malformed.status,400);
    assert.equal(malformed.headers.get('cache-control'),'no-store');
    assert.equal(malformed.headers.get('x-content-type-options'),'nosniff');
    assert.equal(malformed.headers.get('x-powered-by'),null);
    await malformed.arrayBuffer();
    delete process.env.WEB_ORIGIN;
    assert.equal((await options('https://untrusted.invalid')).status,403);
  }finally{
    if(previous===undefined)delete process.env.WEB_ORIGIN;else process.env.WEB_ORIGIN=previous;
    await new Promise(resolve=>server.close(resolve));
  }
});
