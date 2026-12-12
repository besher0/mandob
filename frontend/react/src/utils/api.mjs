export class ApiError extends Error {
  constructor(message,status=0,code){
    super(message);this.name='ApiError';this.status=status;this.code=code;
  }
}

// Bound the entire fetch and response-body read. Caller cancellation remains
// effective. Never automatically retry a mutation: its server outcome may be unknown.
export async function requestJson(url,options={},messages={},timeoutMs=60000){
  if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1)
    throw new TypeError('Invalid request timeout');
  const controller=new AbortController();
  const external=options.signal;
  let timedOut=false;
  const forwardAbort=()=>controller.abort();
  if(external?.aborted)forwardAbort();
  else external?.addEventListener('abort',forwardAbort,{once:true});
  const timer=setTimeout(()=>{timedOut=true;controller.abort();},timeoutMs);
  function connectionError(){
    if(timedOut)return new ApiError('انتهت مهلة الاتصال بالخادم. تحقق من نتيجة العملية قبل إعادة المحاولة.',0,'REQUEST_TIMEOUT');
    if(external?.aborted)return new ApiError('تم إلغاء الطلب',0,'REQUEST_ABORTED');
    return new ApiError(messages.networkError||'تعذر الاتصال بالخادم. تحقق من الشبكة ثم أعد المحاولة.');
  }
  try{
    let response;
    try{
      const headers=new Headers(options.headers);
      if(options.body&&!headers.has('content-type')&&
        !(typeof FormData!=='undefined'&&options.body instanceof FormData))
        headers.set('Content-Type','application/json');
      response=await fetch(url,{credentials:'include',...options,headers,signal:controller.signal});
    }catch{throw connectionError();}
    if(controller.signal.aborted)throw connectionError();
    if(response.status===204||response.status===205)return {};
    let data;
    try{data=await response.json();}
    catch{
      if(controller.signal.aborted)throw connectionError();
      if(response.ok)throw new ApiError('استجابة غير صالحة من الخادم. أعد المحاولة.',response.status);
      data={};
    }
    if(controller.signal.aborted)throw connectionError();
    if(!response.ok)throw new ApiError(data?.error||messages.httpError||'تعذر تنفيذ الطلب',response.status,data?.code);
    return data;
  }finally{
    clearTimeout(timer);
    external?.removeEventListener('abort',forwardAbort);
  }
}
