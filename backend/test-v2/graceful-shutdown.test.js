'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createGracefulShutdown}=require('../src/graceful-shutdown');

test('shutdown drains HTTP before the DB and ignores repeated signals',async()=>{
  const events=[];
  let closed,resolveExit;
  const exited=new Promise(resolve=>{resolveExit=resolve;});
  const shutdown=createGracefulShutdown({close(callback){events.push('close');closed=callback;}},
    async()=>{events.push('disconnect');},{exit:code=>{events.push('exit');resolveExit(code);}});
  shutdown();shutdown();
  assert.deepEqual(events,['close']);
  closed();
  assert.equal(await exited,0);
  assert.deepEqual(events,['close','disconnect','exit']);
});

test('shutdown reports database failure without logging raw errors',async()=>{
  const errors=[];
  let resolveExit;
  const exited=new Promise(resolve=>{resolveExit=resolve;});
  const shutdown=createGracefulShutdown({close(callback){callback();}},
    async()=>{throw Error('private database details');},{
      exit:resolveExit,logger:{error:message=>errors.push(message)}
    });
  shutdown();
  assert.equal(await exited,1);
  assert.deepEqual(errors,['Database disconnect failed during shutdown']);
});

test('shutdown deadline terminates a stuck HTTP drain exactly once',async()=>{
  let forced=0,disconnects=0,exits=0,closed,resolveExit;
  const exited=new Promise(resolve=>{resolveExit=resolve;});
  const shutdown=createGracefulShutdown({
    close(callback){closed=callback;},
    closeAllConnections(){forced++;}
  },async()=>{disconnects++;},{
    timeoutMs:20,logger:{error(){}},exit:code=>{exits++;resolveExit(code);}
  });
  shutdown();
  assert.equal(await exited,1);
  closed();shutdown();
  assert.equal(forced,1);assert.equal(disconnects,0);assert.equal(exits,1);
});
