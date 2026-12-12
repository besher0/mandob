'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {listJavaScriptFiles,checkJavaScript}=require('../scripts/check-js');
test('syntax check automatically discovers nested source, scripts and tests',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'mandob-check-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  for(const name of ['src/routes','scripts','test-v2'])fs.mkdirSync(path.join(root,name),{recursive:true});
  for(const name of ['src/routes/new.js','scripts/task.cjs','test-v2/new.test.mjs','src/ignore.txt'])
    fs.writeFileSync(path.join(root,name),'');
  const files=listJavaScriptFiles(root).map(f=>path.relative(root,f).split(path.sep).join('/'));
  assert.deepEqual(files,['scripts/task.cjs','src/routes/new.js','test-v2/new.test.mjs']);
  const calls=[],logs=[];
  assert.equal(checkJavaScript(root,{run:(node,args)=>{
    assert.equal(node,process.execPath);assert.equal(args[0],'--check');
    calls.push(args[1]);return {status:args[1].endsWith('task.cjs')?1:0};
  },logger:{error:v=>logs.push(v),info:v=>logs.push(v)}}),false);
  assert.equal(calls.length,3);
  assert.match(logs.join(' '),/2\/3 files passed/);
});
test('syntax checker reports actual invalid JavaScript without executing it',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'mandob-check-real-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  for(const name of ['src','scripts','test-v2'])fs.mkdirSync(path.join(root,name));
  fs.writeFileSync(path.join(root,'src','bad.js'),'const broken = ;');
  assert.equal(checkJavaScript(root,{logger:{error(){},info(){}}}),false);
  fs.writeFileSync(path.join(root,'src','bad.js'),'throw Error("must not execute")');
  assert.equal(checkJavaScript(root,{logger:{error(){},info(){}}}),true);
});
