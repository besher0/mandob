import React,{useState} from 'react';
import {Notice,TextInput} from '../../components/FormPrimitives';
import type {SessionResponse,SessionUser} from '../../types/session';
import {post} from '../../lib/appData';
import {val} from '../../lib/formValues';
import {dataRequestCache} from '../../lib/dataHooks';

function Login({onLogin}:{onLogin:(user:SessionUser)=>void}){
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  async function submit(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();setBusy(true);setError('');
    const fd=new FormData(e.currentTarget);
    try{const d=await post<SessionResponse>('/login',{username:val(fd,'username'),password:val(fd,'password')});dataRequestCache.clear();onLogin(d.user);}
    catch(e:unknown){setError(e instanceof Error?e.message:'تعذر تسجيل الدخول');}finally{setBusy(false);}
  }
  return <div className="login-wrap"><div className="login-card">
    <span className="brand-symbol">i</span><h1>idm</h1><p>إدارة المندوبين الطبيين</p>
    <form onSubmit={submit} className="form">
      <TextInput name="username" label="اسم المستخدم" placeholder="username"/>
      <TextInput name="password" label="كلمة المرور" type="password"/>
      {error&&<Notice kind="error">{error}</Notice>}
      <button className="btn primary large" disabled={busy}>{busy?'جارٍ التحقق...':'تسجيل الدخول'}</button>
    </form>
  </div></div>;
}

export {Login};
