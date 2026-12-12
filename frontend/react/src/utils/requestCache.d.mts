export function createRequestCache<T>(
  load:(path:string,signal:AbortSignal)=>Promise<T>,
  options?:{ttlMs?:number;maxEntries?:number;now?:()=>number}
):{get(path:string,version?:number|string):Promise<T>;clear():void};
