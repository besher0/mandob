import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequestCache} from '../src/utils/requestCache.mjs';

test('request cache coalesces only matching path and refresh version',async()=>{
  let calls=0;
  const cache=createRequestCache(async path=>({path,calls:++calls}));
  const first=cache.get('/users',1);
  assert.strictEqual(first,cache.get('/users',1));
  assert.deepEqual(await first,{path:'/users',calls:1});
  await cache.get('/users',2);
  await cache.get('/areas',1);
  assert.equal(calls,3);
});

test('expired entries are removed before eviction; cache size stays bounded',async()=>{
  let time=0,calls=0;
  const cache=createRequestCache(async()=>++calls,{ttlMs:20,maxEntries:2,now:()=>time});
  assert.equal(await cache.get('/a'),1);
  time=10;assert.equal(await cache.get('/b'),2);
  time=21;assert.equal(await cache.get('/c'),3);
  assert.equal(await cache.get('/b'),2);
  assert.equal(await cache.get('/a'),4);
  assert.equal(await cache.get('/b'),5);
});

test('session clearing and request rejection cannot delete a newer cached response',async()=>{
  let rejectOld;
  let calls=0;
  const cache=createRequestCache(()=>++calls===1?new Promise((_,reject)=>{rejectOld=reject;}):Promise.resolve(calls));
  const old=cache.get('/me');
  await Promise.resolve();
  cache.clear();
  const newer=cache.get('/me');
  assert.equal(await newer,2);
  rejectOld(new Error('old session'));
  await assert.rejects(old,/old session/);
  assert.strictEqual(cache.get('/me'),newer);
});

test('failed requests are retried instead of cached',async()=>{
  let calls=0;
  const cache=createRequestCache(async()=>{if(++calls===1)throw Error('offline');return calls;});
  await assert.rejects(cache.get('/areas'),/offline/);
  assert.equal(await cache.get('/areas'),2);
});

test('slow pending requests stay coalesced and TTL starts on success',async()=>{
  let time=0,calls=0,release;
  const cache=createRequestCache(()=>{calls++;return new Promise(resolve=>{release=resolve;});},{ttlMs:20,now:()=>time});
  const first=cache.get('/slow');
  await Promise.resolve();
  time=100;
  assert.strictEqual(cache.get('/slow'),first);
  assert.equal(calls,1);
  release('done');assert.equal(await first,'done');
  time=119;assert.strictEqual(cache.get('/slow'),first);
  time=120;const next=cache.get('/slow');
  await Promise.resolve();release('new');assert.equal(await next,'new');
  assert.equal(calls,2);
});
test('pending capacity is bounded and clear aborts old session work',async()=>{
  let calls=0;
  const cache=createRequestCache((path,signal)=>new Promise((resolve,reject)=>{
    calls++;
    signal.addEventListener('abort',()=>reject(Error('aborted '+path)),{once:true});
  }),{maxEntries:1});
  const first=cache.get('/old');
  const rejected=assert.rejects(first,/aborted/);
  await Promise.resolve();
  await assert.rejects(cache.get('/other'),/طلبات كثيرة/);
  assert.equal(calls,1);
  cache.clear();await rejected;
  const second=cache.get('/new');
  const secondRejected=assert.rejects(second,/aborted/);
  await Promise.resolve();assert.equal(calls,2);
  cache.clear();await secondRejected;
});
