import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {initialFiles,measureInitialBundle,budgetFailures} from '../scripts/check-bundle-budget.mjs';

test('initial bundle counts shared static dependencies once and excludes lazy route chunks',()=>{
  const manifest={
    'index.html':{isEntry:true,file:'assets/main.js',imports:['shared','ui'],dynamicImports:['route'],css:['assets/main.css']},
    shared:{file:'assets/shared.js',imports:['ui']},
    ui:{file:'assets/ui.js',css:['assets/main.css']},
    route:{file:'assets/route.js',css:['assets/route.css']}
  };
  assert.deepEqual(initialFiles(manifest),['assets/main.css','assets/main.js','assets/shared.js','assets/ui.js']);
  const root=mkdtempSync(path.join(os.tmpdir(),'mandob-bundle-'));
  try{
    mkdirSync(path.join(root,'assets'));
    for(const name of initialFiles(manifest))writeFileSync(path.join(root,name),'1234567890');
    const result=measureInitialBundle(root,manifest);
    assert.equal(result.jsBytes,30);
    assert.equal(result.cssBytes,10);
    assert.ok(result.jsGzipBytes>0);
    assert.deepEqual(budgetFailures(result,{jsBytes:29,cssBytes:10}),['jsBytes']);
  }finally{rmSync(root,{recursive:true,force:true});}
});
test('route implementations load lazily with a page-level suspense boundary',()=>{
  const read=p=>readFileSync(new URL('../src/'+p,import.meta.url),'utf8');
  for(const [file,prefix] of [['app/PageContent.tsx','../features/'],['features/manager/TeamManagerRoute.tsx','./Manager'],['features/company/CompanyAdminRoute.tsx','./Company']]){
    const source=read(file);
    assert.ok(source.includes("lazy(()=>import('"+prefix));
    for(const line of source.split('\n'))if(line.startsWith('import '))
      assert.ok(!line.includes("from '"+prefix),'Eager page import: '+line);
  }
  assert.match(read('app/AuthenticatedRoutes.tsx'),/<Suspense fallback=.*role="status"/);
});
test('bundle measurement refuses missing manifest dependencies',()=>{
  assert.throws(()=>initialFiles({a:{isEntry:true,file:'a.js',imports:['missing']}}),/Missing manifest entry/);
  assert.throws(()=>initialFiles({}),/no entry/);
});
