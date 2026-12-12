import test from 'node:test';
import assert from 'node:assert/strict';
import {requestJson,ApiError} from '../src/utils/api.mjs';
import {downloadFile} from '../src/utils/downloadFile.mjs';
import {escapeHtml} from '../src/utils/escapeHtml.mjs';

test('shared report escaping preserves text and escapes all HTML metacharacters',()=>{
  assert.equal(escapeHtml('&<>"\''),'&amp;&lt;&gt;&quot;&#39;');
  assert.equal(escapeHtml(null),'');
  assert.equal(escapeHtml(0),'0');
  assert.equal(escapeHtml('طبيب'),'طبيب');
});

test('shared API preserves credentials, JSON headers, and structured server errors',async t=>{
  const fetchMock=t.mock.method(globalThis,'fetch',async()=>new Response(JSON.stringify({ok:true}),{status:200}));
  assert.deepEqual(await requestJson('/api/example',{method:'POST',body:'{}'}),{ok:true});
  assert.equal(fetchMock.mock.calls[0].arguments[1].credentials,'include');
  assert.equal(new Headers(fetchMock.mock.calls[0].arguments[1].headers).get('Content-Type'),'application/json');
  fetchMock.mock.mockImplementation(async()=>new Response(JSON.stringify({error:'denied',code:'GPS_INVALID'}),{status:400}));
  await assert.rejects(requestJson('/api/example'),error=>error instanceof ApiError&&error.status===400&&error.code==='GPS_INVALID'&&error.message==='denied');
});

test('shared API preserves custom network and HTTP fallback messages',async t=>{
  const fetchMock=t.mock.method(globalThis,'fetch',async()=>{throw Error('offline');});
  await assert.rejects(requestJson('/api/sales',{},{networkError:'custom network'}),/custom network/);
  fetchMock.mock.mockImplementation(async()=>new Response('not json',{status:503}));
  await assert.rejects(requestJson('/api/sales',{},{httpError:'custom HTTP'}),/custom HTTP/);
});

test('shared download keeps filename and credentials and revokes object URLs',async t=>{
  const fetchMock=t.mock.method(globalThis,'fetch',async()=>new Response('file',{status:200}));
  const revoke=t.mock.method(URL,'revokeObjectURL',()=>{});
  t.mock.method(URL,'createObjectURL',()=> 'blob:test');
  let clicked=0,removed=0;
  const link={click(){clicked++;},remove(){removed++;}};
  const original=globalThis.document;
  globalThis.document={createElement:()=>link,body:{appendChild:()=>{}}};
  t.after(()=>{if(original===undefined)delete globalThis.document;else globalThis.document=original;});
  await downloadFile('/api/report','idm-report.xlsx','fallback');
  assert.equal(link.download,'idm-report.xlsx');
  assert.equal(fetchMock.mock.calls[0].arguments[1].credentials,'include');
  assert.equal(clicked,1);
  assert.equal(removed,1);
  assert.equal(revoke.mock.calls[0].arguments[0],'blob:test');
  fetchMock.mock.mockImplementation(async()=>new Response(JSON.stringify({error:'export denied'}),{status:403}));
  await assert.rejects(downloadFile('/api/report','idm-report.xlsx','fallback'),/export denied/);
});

test('shared API rejects malformed successful JSON, but supports no-content responses',async t=>{
  const fetchMock=t.mock.method(globalThis,'fetch',async()=>new Response('<html>proxy error</html>',{status:200}));
  await assert.rejects(requestJson('/api/example'),error=>error instanceof ApiError&&error.status===200&&/غير صالحة/.test(error.message));
  fetchMock.mock.mockImplementation(async()=>new Response(null,{status:204}));
  assert.deepEqual(await requestJson('/api/example'),{});
  fetchMock.mock.mockImplementation(async()=>new Response(null,{status:205}));
  assert.deepEqual(await requestJson('/api/example'),{});
  fetchMock.mock.mockImplementation(async()=>new Response('null',{status:503}));
  await assert.rejects(requestJson('/api/example'),error=>error instanceof ApiError&&error.status===503);
});

test('API supports all RequestInit header shapes without overwriting explicit content types',async t=>{
  const fetchMock=t.mock.method(globalThis,'fetch',async()=>new Response('{}',{status:200}));
  for(const headers of [
    {'content-type':'application/octet-stream','X-Request-ID':'test'},
    new Headers({'Content-Type':'application/octet-stream','X-Request-ID':'test'}),
    [['content-type','application/octet-stream'],['X-Request-ID','test']]
  ]){
    await requestJson('/api/example',{method:'POST',body:new Uint8Array([1,2]),headers});
    const options=fetchMock.mock.calls.at(-1).arguments[1];
    assert.equal(options.headers.get('content-type'),'application/octet-stream');
    assert.equal(options.headers.get('x-request-id'),'test');
    assert.equal(options.credentials,'include');
  }
  const form=new FormData();
  form.set('name','example');
  await requestJson('/api/example',{method:'POST',body:form});
  const options=fetchMock.mock.calls.at(-1).arguments[1];
  assert.strictEqual(options.body,form);
  assert.equal(options.headers.has('content-type'),false,
    'The browser must set the multipart boundary');
  await requestJson('/api/example',{method:'GET'});
  assert.equal(fetchMock.mock.calls.at(-1).arguments[1].headers.has('content-type'),false);
});

test('API times out pending fetches and never retries writes automatically',async t=>{
  const mock=t.mock.method(globalThis,'fetch',async(_url,{signal})=>new Promise((_,reject)=>{
    signal.addEventListener('abort',()=>reject(Error('abort')),{once:true});
  }));
  await assert.rejects(requestJson('/api/save',{method:'POST',body:'{}'},{},15),
    error=>error instanceof ApiError&&error.code==='REQUEST_TIMEOUT');
  assert.equal(mock.mock.calls.length,1);
});
test('API forwards caller cancellation and handles abort during JSON body reading',async t=>{
  const external=new AbortController();
  t.mock.method(globalThis,'fetch',async(_url,{signal})=>({
    status:200,ok:true,json:()=>new Promise((_,reject)=>{
      signal.addEventListener('abort',()=>reject(Error('abort')),{once:true});
    })
  }));
  const pending=requestJson('/api/data',{signal:external.signal});
  const check=assert.rejects(pending,error=>error instanceof ApiError&&error.code==='REQUEST_ABORTED');
  await Promise.resolve();external.abort();await check;
});
