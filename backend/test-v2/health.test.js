'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHealthHandlers}=require('../src/health');
function response(){
  return {code:200,headers:{},setHeader(k,v){this.headers[k]=v},status(v){this.code=v;return this},json(v){this.body=v;return this}};
}
test('liveness does not depend on database and readiness hides errors',async()=>{
  let calls=0;
  const health=createHealthHandlers({checkDatabase:async()=>{calls++;throw Error('private database details');}});
  const live=response();health.live({},live);
  assert.equal(calls,0);assert.deepEqual(live.body,{status:'ok'});
  const ready=response();await health.ready({},ready);
  assert.equal(ready.code,503);assert.deepEqual(ready.body,{status:'unavailable'});
  assert.equal(ready.headers['Cache-Control'],'no-store');
  assert.equal(calls,1);
});
test('simultaneous health checks share one DB query and recover after it settles',async()=>{
  let calls=0,release;
  const health=createHealthHandlers({checkDatabase:()=>{calls++;return new Promise(resolve=>{release=resolve;});},timeoutMs:20});
  const a=response(),b=response();
  const pending=[health.ready({},a),health.ready({},b)];
  await Promise.resolve();
  assert.equal(calls,1);
  await Promise.all(pending);
  assert.equal(a.code,503);assert.equal(b.code,503);
  const c=response();await health.ready({},c);
  assert.equal(c.code,503);assert.equal(calls,1);
  release();await new Promise(resolve=>setImmediate(resolve));
  const d=response();const next=health.ready({},d);
  await Promise.resolve();assert.equal(calls,2);release();await next;
  assert.equal(d.code,200);assert.deepEqual(d.body,{status:'ok'});
});
