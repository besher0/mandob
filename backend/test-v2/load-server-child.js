'use strict';
// A separate API process for isolated, loopback-only synthetic load tests.
if(!process.send||process.env.RUN_ISOLATED_LOAD_TESTS!=='1'||
   process.env.RUN_DB_TESTS!=='1'||process.env.RUN_LOAD_TESTS!=='1')
  throw Error('Use the isolated load test workflow');
require('./test-database-guard').protectTestEnvironment();
const {app,requestMonitor}=require('../src/app');
const {prisma}=require('../src/auth');
const {performance,monitorEventLoopDelay}=require('node:perf_hooks');
const server=app.listen(0,'127.0.0.1');
let measurement=null,closing=false;
async function close(){
  if(closing)return;
  closing=true;
  measurement?.lag.disable();
  await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
  await prisma.$disconnect();
  if(process.connected)process.disconnect();
}
server.once('listening',()=>process.send({kind:'ready',port:server.address().port}));
process.on('disconnect',()=>{close().catch(()=>{process.exitCode=1;});});
process.on('message',async message=>{
  const {id,command}=message||{};
  try{
    if(command==='start'){
      if(measurement)throw Error('Measurement already started');
      requestMonitor.flush();
      const lag=monitorEventLoopDelay({resolution:20});
      lag.enable();
      measurement={lag,started:performance.now(),cpu:process.cpuUsage()};
      process.send({id,result:true});
    }else if(command==='finish'){
      if(!measurement)throw Error('No active measurement');
      const {lag,started,cpu}=measurement;
      measurement=null;
      lag.disable();
      const elapsed=performance.now()-started,used=process.cpuUsage(cpu);
      process.send({id,result:{
        apiProcessCpuPercent:Number(((used.user+used.system)/1000/elapsed*100).toFixed(1)),
        apiEventLoopP95Ms:Number((lag.percentile(95)/1e6).toFixed(1)),
        apiRssMiB:Number((process.memoryUsage().rss/1048576).toFixed(1)),
        apiRequestMetrics:requestMonitor.flush()
      }});
    }else if(command==='stop'){
      process.send({id,result:true});
      await close();
    }else throw Error('Unknown command');
  }catch{
    if(process.connected)process.send({id,error:'Isolated API command failed'});
    process.exitCode=1;
    await close();
  }
});
