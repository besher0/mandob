export class ApiError extends Error {
  constructor(message,status=0,code){
    super(message);this.name='ApiError';this.status=status;this.code=code;
  }
}

export async function requestJson(url,options={},messages={}){
  let response;
  try{
    // RequestInit accepts Headers, tuple arrays and plain objects. Normalize
    // case-insensitively so explicit binary content types are never overwritten.
    const headers=new Headers(options.headers);
    if(options.body&&!headers.has('content-type')&&
      !(typeof FormData!=='undefined'&&options.body instanceof FormData))
      headers.set('Content-Type','application/json');
    response=await fetch(url,{credentials:'include',...options,headers});
  }catch{
    throw new ApiError(messages.networkError||'تعذر الاتصال بالخادم. تحقق من الشبكة ثم أعد المحاولة.');
  }
  if(response.status===204||response.status===205)return {};
  let data;
  try{
    data=await response.json();
  }catch{
    if(response.ok)throw new ApiError('استجابة غير صالحة من الخادم. أعد المحاولة.',response.status);
    data={};
  }
  if(!response.ok)throw new ApiError(data?.error||messages.httpError||'تعذر تنفيذ الطلب',response.status,data?.code);
  return data;
}
