'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createServer}=require('node:http');
const {readServerConfig,applyHttpLimits}=require('../src/server-config');
test('production validates origin and database configuration without exposing values',()=>{
  const env={NODE_ENV:'production',WEB_ORIGIN:'https://example.test',
    DATABASE_URL:'postgresql://test:secret@localhost/mandob',TRUST_PROXY:'1'};
  assert.equal(readServerConfig(env).port,3000);
  for(const origin of ['http://example.test','https://example.test/','https://example.test/path','https://user:secret@example.test','*','']){
    assert.throws(()=>readServerConfig({...env,WEB_ORIGIN:origin}),{message:'Invalid WEB_ORIGIN'});
  }
  for(const db of ['invalid secret','file:///data','postgresql://localhost','']){
    assert.throws(()=>readServerConfig({...env,DATABASE_URL:db}),{message:'Invalid DATABASE_URL'});
  }
  assert.throws(()=>readServerConfig({...env,TRUST_PROXY:'2'}),/TRUST_PROXY/);
});
test('HTTP configuration is bounded, explicit and applied to the Node server',()=>{
  const cfg=readServerConfig({HOST:'127.0.0.1',PORT:'3010',HTTP_HEADERS_TIMEOUT_MS:'12000',
    HTTP_REQUEST_TIMEOUT_MS:'90000',HTTP_KEEP_ALIVE_TIMEOUT_MS:'6000'});
  assert.equal(cfg.host,'127.0.0.1');assert.equal(cfg.port,3010);
  const server=applyHttpLimits(createServer(),cfg);
  assert.equal(server.headersTimeout,12000);assert.equal(server.requestTimeout,90000);
  assert.equal(server.keepAliveTimeout,6000);assert.equal(server.maxHeadersCount,100);
  for(const env of [{PORT:'0'},{PORT:'65536'},{HOST:'http://example.test'},{HTTP_REQUEST_TIMEOUT_MS:'0'},
    {HTTP_HEADERS_TIMEOUT_MS:'20000',HTTP_REQUEST_TIMEOUT_MS:'10000'},{NODE_ENV:'prod'}])
    assert.throws(()=>readServerConfig(env));
  assert.equal(readServerConfig({}).host,undefined);
});
