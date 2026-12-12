'use strict';

// Expired sessions are already rejected by authentication. Remove only those
// records, in bounded batches using the existing expiresAt index.
async function pruneExpiredSessions(prisma,{now=new Date(),batchSize=500,maxBatches=4}={}){
  if(!(now instanceof Date)||!Number.isFinite(now.getTime())||
    !Number.isInteger(batchSize)||batchSize<1||batchSize>1000||
    !Number.isInteger(maxBatches)||maxBatches<1||maxBatches>10)
    throw new TypeError('Invalid session cleanup configuration');
  let removed=0;
  for(let i=0;i<maxBatches;i++){
    const rows=await prisma.authSession.findMany({
      where:{expiresAt:{lte:now}},orderBy:[{expiresAt:'asc'},{tokenHash:'asc'}],
      take:batchSize,select:{tokenHash:true}
    });
    if(!rows.length)break;
    // Recheck expiry on delete, including when another process changes a row.
    const result=await prisma.authSession.deleteMany({
      where:{expiresAt:{lte:now},tokenHash:{in:rows.map(row=>row.tokenHash)}}
    });
    removed+=result.count;
    if(rows.length<batchSize)break;
  }
  return removed;
}

function startSessionMaintenance(prisma,{intervalMs=15*60*1000,logger=console,
  prune=pruneExpiredSessions,schedule=setInterval,cancel=clearInterval}={}){
  if(!Number.isSafeInteger(intervalMs)||intervalMs<60000)
    throw new TypeError('Invalid session cleanup interval');
  let active=null,stopped=false;
  function tick(){
    if(stopped)return Promise.resolve();
    if(active)return active;
    active=Promise.resolve().then(()=>prune(prisma)).then(removed=>{
      if(removed>0)logger.info('MANDOB_SESSION_CLEANUP '+JSON.stringify({removed}));
    }).catch(()=>{
      // Never log tokens, identifiers, connection strings or Prisma errors.
      logger.error('MANDOB_SESSION_CLEANUP_FAILED');
    }).finally(()=>{active=null;});
    return active;
  }
  const timer=schedule(tick,intervalMs);
  timer.unref?.();
  return {tick,async stop(){
    stopped=true;
    cancel(timer);
    await active;
  }};
}
module.exports={pruneExpiredSessions,startSessionMaintenance};
