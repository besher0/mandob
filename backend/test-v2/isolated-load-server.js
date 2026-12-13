'use strict';
const {fork}=require('node:child_process');
const path=require('node:path');
const {once}=require('node:events');
async function launchIsolatedLoadServer(){
  const env={...process.env};
  delete env.NODE_TEST_CONTEXT;
  const child=fork(path.join(__dirname,'load-server-child.js'),[],{
    env,execArgv:[],stdio:['ignore','inherit','inherit','ipc']
  });
  let sequence=0;
  const exited=once(child,'exit').catch(()=>[]);
  function exchange(match,send){
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>finish(new Error('Isolated API response timed out')),15000);
      function finish(error,value){
        clearTimeout(timer);
        child.off('message',onMessage);
        child.off('error',onError);
        child.off('exit',onExit);
        if(error)reject(error);else resolve(value);
      }
      function onMessage(message){
        if(!match(message))return;
        if(message.error)finish(new Error(message.error));else finish(null,message);
      }
      function onError(error){finish(error);}
      function onExit(){finish(new Error('Isolated API exited unexpectedly'));}
      child.on('message',onMessage);
      child.once('error',onError);
      child.once('exit',onExit);
      try{send?.();}catch(error){finish(error);}
    });
  }
  async function rpc(command){
    const id=++sequence;
    const message=await exchange(m=>m.id===id,()=>child.send({id,command}));
    return message.result;
  }
  async function stop(){
    if(child.exitCode!==null||child.signalCode!==null)return;
    const timer=setTimeout(()=>child.kill('SIGKILL'),5000);
    try{
      if(child.connected)await rpc('stop').catch(()=>child.kill());
      await exited;
    }finally{clearTimeout(timer);}
  }
  try{
    const ready=await exchange(m=>m.kind==='ready');
    if(!Number.isInteger(ready.port)||ready.port<1||ready.port>65535)throw Error('Invalid isolated API port');
    return {base:'http://127.0.0.1:'+ready.port,start:()=>rpc('start'),finish:()=>rpc('finish'),stop};
  }catch(error){await stop();throw error;}
}
module.exports={launchIsolatedLoadServer};
