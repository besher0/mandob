'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {readRouteSources}=require('./route-sources');
const {registerRoutes}=require('../src/routes');

test('composition root stays small and registers every domain handler once',()=>{
  const root=path.join(__dirname,'../src');
  const source=fs.readFileSync(path.join(root,'routes.js'),'utf8');
  assert.ok(source.split('\n').length<=150,'Keep handlers in domain modules');
  const domainSources=readRouteSources()+'\n'+['sales-service.js','sample-stock-service.js']
    .map(name=>fs.readFileSync(path.join(root,name),'utf8')).join('\n');
  const expected=[...domainSources.matchAll(/route\('(get|post|patch|put|delete)','(\/api\/[^']+)'/g)]
    .map(match=>match[1].toUpperCase()+' '+match[2]);
  for(const kind of ['doctors','pharmacies','hospitals'])
    expected.push('PATCH /api/'+kind+'/:id');
  expected.push('POST /api/doctors/import/preview');
  const actual=[];
  const app=Object.fromEntries(['get','post','patch','put','delete'].map(method=>[
    method,(url,...handlers)=>{
      assert.ok(handlers.length&&handlers.every(handler=>typeof handler==='function'));
      actual.push(method.toUpperCase()+' '+url);
    }
  ]));
  registerRoutes(app,handler=>handler);
  assert.equal(new Set(actual).size,actual.length,'Duplicate runtime route registration');
  assert.deepEqual(actual.slice().sort(),expected.sort(),
    'Every declared route must be registered at runtime');
});
