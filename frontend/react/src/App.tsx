import {useEffect,useState} from 'react';
import {BrowserRouter,useLocation,useNavigate} from 'react-router-dom';
import {Notice} from './components/FormPrimitives';
import {homePath} from './routing.mjs';
import type {SessionUser as User,SessionResponse} from './types/session';
import {api,post} from './lib/appData';
import {dataRequestCache} from './lib/dataHooks';
import {Login} from './features/auth/Login';
import {AuthenticatedRoutes} from './app/AuthenticatedRoutes';
import {RepLocationGate} from './features/auth/RepLocationGate';

function RoutedApp(){
  const location=useLocation();
  const navigate=useNavigate();
  const [user,setUser]=useState<User|null>(null),[loading,setLoading]=useState(true),[revision,setRevision]=useState(0);
  const [shellError,setShellError]=useState('');
  useEffect(()=>{
    let active=true;
    const controller=new AbortController();
    api<SessionResponse>('/me',{signal:controller.signal})
      .then(data=>{
        if(!active)return;
        if(!data?.user)throw new Error('استجابة الجلسة غير صالحة');
        setUser(data.user);
      })
      .catch(error=>{
        if(active&&error?.status!==401)
          setShellError(error?.message||'تعذر التحقق من الجلسة');
      })
      .finally(()=>{if(active)setLoading(false)});
    return()=>{active=false;controller.abort()};
  },[]);
  useEffect(()=>{
    if(!loading&&!user&&location.pathname!=='/login')navigate('/login',{replace:true});
  },[loading,user,location.pathname,navigate]);
  async function logout(){
    setShellError('');
    try{await post('/logout',{});dataRequestCache.clear();setUser(null);navigate('/login',{replace:true});}
    catch(error:unknown){setShellError('تعذر تسجيل الخروج. '+(error instanceof Error?error.message:''));}
  }
  if(loading)return <div className="loading">جارٍ التحقق من الجلسة...</div>;
  if(!user)return <><Login onLogin={(next:User)=>{
    dataRequestCache.clear();setUser(next);setShellError('');navigate(homePath(next.role),{replace:true});
  }}/>{shellError&&<Notice kind="error">{shellError}</Notice>}</>;
  const pages=<AuthenticatedRoutes user={user} revision={revision} onLogout={logout}
    onRefresh={()=>setRevision(value=>value+1)}/>;
  return user.role==='REP'?
    <RepLocationGate onLogout={logout}>{pages}</RepLocationGate>:pages;
}

export default function App(){
  return <BrowserRouter><RoutedApp/></BrowserRouter>;
}
