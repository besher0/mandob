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
  assert.equal(fetchMock.mock.calls[0].arguments[1].headers['Content-Type'],'application/json');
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
