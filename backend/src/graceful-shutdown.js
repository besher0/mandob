'use strict';

// Stop accepting new work, finish active requests, then close the DB pool.
// One bounded deadline also protects deployments from hanging disconnects.
function createGracefulShutdown(server,disconnect,{
  timeoutMs=30000,exit=code=>process.exit(code),logger=console
}={}){
  let started=false,finished=false;
  return function shutdown(){
    if(started)return;
    started=true;
    const finish=code=>{
      if(finished)return;
      finished=true;
      clearTimeout(timer);
      exit(code);
    };
    const timer=setTimeout(()=>{
      logger.error('Graceful shutdown deadline exceeded');
      try{server.closeAllConnections?.();}finally{finish(1);}
    },timeoutMs);
    const drain=async(error)=>{
      if(finished)return;
      let code=error?1:0;
      try{await disconnect();}
      catch{code=1;logger.error('Database disconnect failed during shutdown');}
      if(error)logger.error('HTTP server close failed during shutdown');
      finish(code);
    };
    try{server.close(drain);}
    catch(error){void drain(error);}
  };
}

module.exports={createGracefulShutdown};
