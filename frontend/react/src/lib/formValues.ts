

const val=(fd:FormData,k:string)=>String(fd.get(k)||'').trim();
// A date input needs YYYY-MM-DD independent of browser locale formatting.
const today=()=>{
  const now=new Date();
  const local=new Date(now.getTime()-now.getTimezoneOffset()*60000);
  return local.toISOString().slice(0,10);
};
function selectedSpecialties(fd:FormData,name:string){
  const extra=val(fd,name+'Extra').split(/[,،]/).map(x=>x.trim()).filter(Boolean);
  return [...new Set([...fd.getAll(name).map(value=>String(value).trim()).filter(Boolean),
    ...extra])];
}

export {val,today,selectedSpecialties};
