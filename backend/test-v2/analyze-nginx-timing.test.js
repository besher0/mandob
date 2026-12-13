'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {canonicalPath,parseLine,analyze,readTail}=require('../scripts/analyze-nginx-timing');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const line=(route,status,total,upstream=total,time='2026-12-13T12:30:00+01:00')=>
  time+' path='+route+' status='+status+' total='+total+' upstream='+upstream+' upstream_header=0.010';
test('timing paths are grouped without exposing identifiers or unrecognized segments',()=>{
  assert.equal(canonicalPath('/api/analytics/frequency?token=private'),'/api/analytics/frequency');
  assert.equal(canonicalPath('/api/doctors/123e4567-e89b-12d3-a456-426614174000/status'),'/api/doctors/:id/status');
  assert.equal(canonicalPath('/api/private-secret'),'/api/:other');
  assert.equal(canonicalPath('/api/users/private-username/details'),'/api/users/:other');
  assert.equal(canonicalPath('/healthz'),'other');
});
test('timing summaries use only successful responses and exclude ambiguous upstream values',()=>{
  const result=analyze([
    line('/api/dashboard',200,'0.020'),line('/api/dashboard',200,'0.100','0.080'),
    line('/api/dashboard',200,'0.200','0.100, 0.090'),
    line('/api/dashboard',401,'0.001','-'),line('/api/dashboard',503,'1.000'),
    line('/api/dashboard',200,'0.500','0.400','2026-12-13T11:00:00+01:00'),
    'malformed private value'
  ],{since:Date.parse('2026-12-13T12:00:00+01:00')});
  assert.equal(result.requests,5);
  assert.equal(result.excluded,1);assert.equal(result.malformed,1);
  assert.deepEqual(result.routes,[{route:'/api/dashboard',requests:5,success:3,clientErrors:1,serverErrors:1,
    totalP50Ms:100,totalP95Ms:200,totalMaxMs:200,upstreamSamples:2,upstreamP95Ms:80}]);
  assert.ok(!JSON.stringify(result).includes('private'));
  assert.equal(parseLine('bad'),null);
});
test('bounded log read excludes partial lines and reports truncation',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mandob-timing-'));
  try{
    const file=path.join(dir,'timing.log');
    fs.writeFileSync(file,'old\nsecond\nthird\nunfinished');
    const result=readTail(file,{maxBytes:20,maxLines:2});
    assert.equal(result.truncated,true);
    assert.ok(!result.lines.includes('unfinished'));
    assert.ok(result.lines.length<=3);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
