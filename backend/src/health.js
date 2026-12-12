'use strict';

// Share one bounded database probe across concurrent readiness requests.
// A timed-out query remains in flight until it settles; never queue additional
// probes behind a stalled connection. No raw database errors leave this module.
function createHealthHandlers({checkDatabase,timeoutMs=2000}){
  if(typeof checkDatabase!=='function'||!Number.isSafeInteger(timeoutMs)||timeoutMs<1)
    throw new TypeError('Invalid health check configuration');
  let active=null;
  function databaseReady(){
    if(active)return active;
    let timer;
    const check=Promise.resolve().then(checkDatabase).then(()=>true,()=>false);
    const deadline=new Promise(resolve=>{timer=setTimeout(()=>resolve(false),timeoutMs);});
    const result=Promise.race([check,deadline]);
    active=result;
    check.finally(()=>{
      clearTimeout(timer);
      if(active===result)active=null;
    });
    return result;
  }
  function live(_req,res){
    res.setHeader('Cache-Control','no-store');
    return res.json({status:'ok'});
  }
  async function ready(_req,res){
    res.setHeader('Cache-Control','no-store');
    if(await databaseReady())return res.json({status:'ok'});
    return res.status(503).json({status:'unavailable'});
  }
  return {live,ready};
}
module.exports={createHealthHandlers};
