import {normalizeTourFilters} from '../../tourFlow.mjs';
import type {Any} from '../../lib/legacyTypes';

function isGpsError(error:Any){
  return error?.code==='GPS_INVALID'||error?.code===1||
    (error?.status===400&&/الموقع|إحداث|دقة|GPS/i.test(error?.message||''));
}
function saveStoredTourFilters(repId:string,type:string,filters:Any,areaId?:string){
  try{
    window.localStorage.setItem('mandob:tour-filters:'+repId+':'+type,JSON.stringify(filters));
    if(areaId!==undefined)window.localStorage.setItem('mandob:directory-area:'+repId+':'+type,areaId);
  }catch{/* Filters still work when local storage is unavailable. */}
}
function loadStoredTourFilters(repId:string,type:string){
  try{
    const raw=window.localStorage.getItem('mandob:tour-filters:'+repId+':'+type);
    return normalizeTourFilters(raw?JSON.parse(raw):null,type);
  }catch{
    // Browser privacy settings can disable localStorage.
    return normalizeTourFilters(null,type);
  }
}

export {isGpsError,saveStoredTourFilters,loadStoredTourFilters};
