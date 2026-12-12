// Bounded request coalescing for identical path + refresh version.
// Pending requests remain coalesced until settlement, not just for the TTL.
// Clearing a session aborts its pending loads and cannot invalidate new entries.
export function createRequestCache(load,{ttlMs=20000,maxEntries=100,now=Date.now}={}){
  if(typeof load!=='function'||!Number.isFinite(ttlMs)||ttlMs<=0||
     !Number.isInteger(maxEntries)||maxEntries<1)throw new TypeError('Invalid request cache options');
  const entries=new Map();
  function get(path,version=0){
    const key=JSON.stringify([path,version]),time=now();
    const current=entries.get(key);
    if(current&&(current.pending||current.expiresAt>time))return current.promise;
    for(const [entryKey,entry] of entries)
      if(!entry.pending&&entry.expiresAt<=time)entries.delete(entryKey);
    while(entries.size>=maxEntries){
      const settled=[...entries].find(([,entry])=>!entry.pending);
      if(!settled)return Promise.reject(new Error('طلبات كثيرة قيد التحميل، أعد المحاولة بعد قليل'));
      entries.delete(settled[0]);
    }
    const controller=new AbortController();
    const entry={pending:true,expiresAt:0,controller,promise:null};
    const promise=Promise.resolve().then(()=>load(path,controller.signal)).then(data=>{
      if(entries.get(key)===entry){
        entry.pending=false;
        entry.expiresAt=now()+ttlMs;
      }
      return data;
    },error=>{
      if(entries.get(key)===entry)entries.delete(key);
      throw error;
    });
    entry.promise=promise;
    entries.set(key,entry);
    return promise;
  }
  function clear(){
    const old=[...entries.values()];
    entries.clear();
    for(const entry of old)if(entry.pending)entry.controller.abort();
  }
  return {get,clear};
}
