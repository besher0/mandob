import {useEffect,useState} from 'react';
import {fetchAllMedicalPages} from '../medicalPages.mjs';
import {createRequestCache} from '../utils/requestCache.mjs';
import type {Any} from './legacyTypes';
import {api} from './appData';

// One cache per authenticated SPA. Login/logout clear it; refresh versions
// isolate older views, including after a manager switches teams.
const dataRequestCache=createRequestCache<Any>(path=>api(path));
function cachedData(path:string,version:number|string){
  return dataRequestCache.get(path,version);
}

function useData(path:string|null,refresh:number|string=0){
  // Keep each response associated with the exact filter and refresh version
  // that requested it. A slow, older request must never populate a new view.
  const key=JSON.stringify([path,refresh]);
  const [result,setResult]=useState<{key:string,data:Any,error:string}>({
    key:'',data:null,error:''
  });
  useEffect(()=>{
    let active=true;
    setResult({key,data:null,error:''});
    if(!path)return()=>{active=false};
    cachedData(path,refresh).then(data=>{
      if(active)setResult({key,data,error:''});
    }).catch((error:Error)=>{
      if(active)setResult({key,data:null,error:error.message});
    });
    return()=>{active=false};
  },[key,path]);
  return result.key===key?{data:result.data,error:result.error}:{data:null,error:''};
}
// The medical list endpoints cap each response at 500 records. Fetch the
// complete authorized set before applying local grade/specialty filters, while
// cancelling older searches so stale requests cannot replace a newer view.
function useCompleteMedicalDirectory(path:string|null,refresh:number|string=0){
  const key=JSON.stringify([path,refresh]);
  const [result,setResult]=useState<{key:string,data:Any,error:string}>({
    key:'',data:null,error:''
  });
  useEffect(()=>{
    let active=true;
    const controller=new AbortController();
    setResult({key,data:null,error:''});
    if(path){
      fetchAllMedicalPages(pagePath=>api(pagePath,{signal:controller.signal}),path)
        .then(data=>{if(active)setResult({key,data,error:''});})
        .catch((error:Error)=>{
          if(active&&!controller.signal.aborted)
            setResult({key,data:null,error:error.message});
        });
    }
    return()=>{active=false;controller.abort();};
  },[key,path]);
  return result.key===key?{data:result.data,error:result.error}:
    {data:null,error:''};
}

export {dataRequestCache,useData,useCompleteMedicalDirectory};
