import {requestJson} from '../utils/api.mjs';
import type {Any} from './legacyTypes';

async function api<T=Any>(path:string,options:RequestInit={}):Promise<T> {
  return requestJson('/api'+path,options) as Promise<T>;
}
const post=<T=Any,>(path:string,body:unknown)=>api<T>(path,{method:'POST',body:JSON.stringify(body)});
const patch=<T=Any,>(path:string,body:unknown)=>api<T>(path,{method:'PATCH',body:JSON.stringify(body)});

export {api,post,patch};
