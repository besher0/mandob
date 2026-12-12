// Bounded request coalescing for identical path + refresh version.
// A rejected or invalidated older request must never delete a newer entry.
export function createRequestCache(load,{ttlMs=20000,maxEntries=100,now=Date.now}={}){
  if(typeof load!=='function'||!Number.isFinite(ttlMs)||ttlMs<=0||
     !Number.isInteger(maxEntries)||maxEntries<1)throw new TypeError('Invalid request cache options');
  const entries=new Map();
  function get(path,version=0){
    const key=JSON.stringify([path,version]),time=now();
    const current=entries.get(key);
    if(current&&current.expiresAt>time)return current.promise;
    // Remove expired entries before evicting valid entries.
    for(const [entryKey,entry] of entries)
      if(entry.expiresAt<=time)entries.delete(entryKey);
    const promise=Promise.resolve().then(()=>load(path)).catch(error=>{
      if(entries.get(key)?.promise===promise)entries.delete(key);
      throw error;
    });
    entries.set(key,{expiresAt:time+ttlMs,promise});
    while(entries.size>maxEntries)entries.delete(entries.keys().next().value);
    return promise;
  }
  return {get,clear:()=>entries.clear()};
}
