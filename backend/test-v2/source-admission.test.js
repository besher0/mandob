'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
process.env.API_SOURCE_RATE_LIMIT='10';
process.env.API_LOGIN_SOURCE_RATE_LIMIT='2';
const {app}=require('../src/app');

test('login source admission rejects before JSON parsing, with retry and no-store headers',async()=>{
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port+'/api/login';
  try{
    for(let i=0;i<2;i++){
      const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:'{'});
      assert.equal(res.status,400);
      await res.json();
    }
    const blocked=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:'{'});
    assert.equal(blocked.status,429);
    assert.equal((await blocked.json()).code,'RATE_LIMITED');
    assert.equal(blocked.headers.get('cache-control'),'no-store');
    assert.ok(Number(blocked.headers.get('retry-after'))>=1);
    assert.ok(blocked.headers.get('x-request-id'));
  }finally{await new Promise(resolve=>server.close(resolve));}
});
