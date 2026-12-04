export async function downloadFile(url,filename,fallbackMessage){
  const response=await fetch(url,{credentials:'include'});
  if(!response.ok){
    const body=await response.json().catch(()=>({}));
    throw Error(body.error||fallbackMessage);
  }
  const objectUrl=URL.createObjectURL(await response.blob());
  const link=document.createElement('a');
  link.href=objectUrl;link.download=filename;
  try{
    document.body.appendChild(link);
    link.click();
  }finally{
    link.remove();
    URL.revokeObjectURL(objectUrl);
  }
}
