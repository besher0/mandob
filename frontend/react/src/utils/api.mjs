export class ApiError extends Error {
  constructor(message,status=0,code){
    super(message);this.name='ApiError';this.status=status;this.code=code;
  }
}

export async function requestJson(url,options={},messages={}){
  let response;
  try{
    response=await fetch(url,{credentials:'include',...options,
      headers:{...(options.body?{'Content-Type':'application/json'}:{}),...options.headers}});
  }catch{
    throw new ApiError(messages.networkError||'تعذر الاتصال بالخادم. تحقق من الشبكة ثم أعد المحاولة.');
  }
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new ApiError(data.error||messages.httpError||'تعذر تنفيذ الطلب',response.status,data.code);
  return data;
}
