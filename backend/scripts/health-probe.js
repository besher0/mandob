'use strict';
const {performance}=require('node:perf_hooks');

function healthUrl(raw){
  const u=new URL(raw);
  const local=['localhost','127.0.0.1','[::1]'].includes(u.hostname);
  if((u.protocol!=='https:'&&!(u.protocol==='http:'&&local))||u.username||u.password||u.search||u.hash)
    throw new Error('Use an HTTPS health URL (HTTP only for loopback), without credentials, query or fragment');
  return u;
}
async function probeHealth(raw,{timeoutMs=5000,fetcher=fetch,now=()=>performance.now()}={}){
  const url=healthUrl(raw);
  if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>60000)throw new Error('Invalid timeout');
  const start=now();
  const result=(ok,reason,status)=>({ok,reason,status,elapsedMs:Math.round(now()-start)});
  try{
    const response=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(timeoutMs),headers:{Accept:'application/json'}});
    if(response.status!==200){
      if(response.body)await response.body.cancel();
      return result(false,'http_status',response.status);
    }
    const reader=response.body?.getReader();
    if(!reader)return result(false,'invalid_body',200);
    const chunks=[];
    let size=0;
    try{
      while(true){
        const {value,done}=await reader.read();
        if(done)break;
        size+=value.byteLength;
        if(size>4096){await reader.cancel();return result(false,'invalid_body',200);}
        chunks.push(Buffer.from(value));
      }
    }finally{reader.releaseLock();}
    let data;
    try{data=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{return result(false,'invalid_body',200);}
    return data?.status==='ok'?result(true,'ok',200):result(false,'not_ready',200);
  }catch{return result(false,'network_or_timeout',null);}
}
if(require.main===module){
  const raw=process.argv[2]||process.env.MANDOB_HEALTH_URL;
  const timeout=Number(process.env.MANDOB_HEALTH_TIMEOUT_MS||5000);
  probeHealth(raw,{timeoutMs:timeout}).then(result=>{
    console.log(JSON.stringify(result));
    process.exitCode=result.ok?0:1;
  }).catch(()=>{
    console.error('Invalid health probe configuration');
    process.exitCode=2;
  });
}
module.exports={healthUrl,probeHealth};
