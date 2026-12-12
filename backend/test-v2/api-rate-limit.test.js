'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createWindowLimiter,createAuthenticatedRateLimit,createSourceRateLimit}=require('../src/api-rate-limit');
test('rate limit isolates users and resets after the window',()=>{
  let t=0;
  const consume=createWindowLimiter({limit:2,windowMs:60000,now:()=>t});
  assert.equal(consume('a').allowed,true);
  assert.equal(consume('a').allowed,true);
  assert.deepEqual(consume('a'),{allowed:false,retryAfter:60});
  assert.equal(consume('b').allowed,true);
  t=59999;assert.deepEqual(consume('a'),{allowed:false,retryAfter:1});
  t=60000;assert.equal(consume('a').allowed,true);
});
test('bounded state does not evict an active limit and admits users after expiry',()=>{
  let t=0;
  const consume=createWindowLimiter({limit:1,maxEntries:1,windowMs:1000,now:()=>t});
  assert.equal(consume('a').allowed,true);
  assert.equal(consume('b').allowed,false);
  assert.equal(consume('a').allowed,false);
  t=1000;assert.equal(consume('b').allowed,true);
});
test('authenticated middleware separates reads and writes and permits logout',()=>{
  const middleware=createAuthenticatedRateLimit({env:{API_READ_RATE_LIMIT:'2',API_WRITE_RATE_LIMIT:'1'},now:()=>0});
  function call(method,path,id='a'){
    const out={status:200,headers:{}};
    const res={setHeader(k,v){out.headers[k]=v},status(v){out.status=v;return this},json(v){out.body=v;return this}};
    middleware({method,path,user:{id}},res,()=>{out.next=true});
    return out;
  }
  assert.equal(call('POST','/visits').next,true);
  const blocked=call('POST','/visits');
  assert.equal(blocked.status,429);
  assert.equal(blocked.headers['Retry-After'],'60');
  assert.equal(blocked.body.code,'RATE_LIMITED');
  assert.equal(call('GET','/visits').next,true);
  assert.equal(call('HEAD','/visits').next,true);
  assert.equal(call('GET','/visits').status,429);
  assert.equal(call('POST','/logout').next,true);
  assert.equal(call('POST','/visits','b').next,true);
  assert.throws(()=>createAuthenticatedRateLimit({env:{API_READ_RATE_LIMIT:'0'}}),/positive/);
});

test('source limit counts all API attempts before authentication and isolates IPs',()=>{
  let t=0;
  const middleware=createSourceRateLimit({env:{API_SOURCE_RATE_LIMIT:'4',API_LOGIN_SOURCE_RATE_LIMIT:'2'},now:()=>t});
  function call(method,path,ip='192.0.2.1'){
    const out={status:200,headers:{}};
    const res={setHeader(k,v){out.headers[k]=v},status(v){out.status=v;return this},json(v){out.body=v;return this}};
    middleware({method,path,ip,headers:{'x-forwarded-for':'untrusted'}},res,()=>{out.next=true});
    return out;
  }
  assert.equal(call('OPTIONS','/login').next,true);
  assert.equal(call('POST','/login').next,true);
  assert.equal(call('POST','/LOGIN/').next,true);
  assert.equal(call('POST','/login').status,429);
  assert.equal(call('GET','/me').next,true);
  const blocked=call('GET','/me');
  assert.equal(blocked.status,429);
  assert.equal(blocked.headers['Retry-After'],'60');
  assert.equal(call('GET','/me','192.0.2.2').next,true);
  t=60000;assert.equal(call('POST','/login').next,true);
  assert.throws(()=>createSourceRateLimit({env:{API_SOURCE_RATE_LIMIT:'0'}}),/positive/);
});
