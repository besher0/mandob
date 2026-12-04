import React,{useEffect,useState} from 'react';
import {Notice} from '../../components/FormPrimitives';
import {requestLocationPermission} from '../../locationPermission.mjs';

function RepLocationGate({children,onLogout}:{children:React.ReactNode,onLogout:()=>void}){
  const [status,setStatus]=useState<'checking'|'granted'|'denied'|'unavailable'>('checking');
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    let active=true;
    setStatus('checking');
    // Every entry/retry checks that the device can actually provide a fresh location.
    // This reading is discarded and never used to register a visit.
    void requestLocationPermission(navigator.geolocation).then(result=>{
      if(active)setStatus(result);
    });
    return ()=>{active=false;};
  },[retry]);
  useEffect(()=>{
    // Re-check when returning from phone/browser settings.
    const onVisible=()=>{
      if(document.visibilityState==='visible')setRetry(value=>value+1);
    };
    document.addEventListener('visibilitychange',onVisible);
    return ()=>document.removeEventListener('visibilitychange',onVisible);
  },[]);
  if(status==='granted')return <>{children}</>;
  return <div className="login-wrap"><div className="login-card">
    <span className="brand-symbol">i</span><h1>idm</h1>
    <h2>تفعيل الموقع مطلوب</h2>
    <p>لاستخدام حساب المندوب، فعّل خدمات الموقع واسمح للتطبيق بالوصول إليه.
      يُستخدم الموقع للتحقق من مكان نهاية الجولة عند حفظها.</p>
    {status==='checking'?
      <div className="loading" role="status">جارٍ التحقق من خدمات الموقع...</div>:
      <Notice kind="error">{status==='denied'?
        'صلاحية الموقع مرفوضة. اضغط إعادة المحاولة. إذا منع المتصفح الطلب مجددًا، اسمح بالموقع من إعدادات هذا الموقع في المتصفح.':
        'تعذّر الوصول إلى الموقع. تأكد من تشغيل خدمات الموقع والموقع الدقيق، ثم أعد المحاولة.'}</Notice>}
    <div className="form">
      <button type="button" className="btn primary large" disabled={status==='checking'}
        onClick={()=>setRetry(value=>value+1)}>إعادة المحاولة</button>
      <button type="button" className="btn outline" onClick={onLogout}>تسجيل الخروج</button>
    </div>
  </div></div>;
}

export {RepLocationGate};
