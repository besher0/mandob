import {useState} from 'react';
import {Notice,Empty} from '../../components/FormPrimitives';
import type {LeaveHistoryRow,UserOption,LeaveReviewStatus} from '../../types/records';
import {api,patch} from '../../lib/appData';
import {useData} from '../../lib/dataHooks';
import {ManagerLegacyHead,managerInitials} from './ManagerUi';

function LegacyManagerLeavesPage({refresh,done,companyAdmin=false}:{refresh:number;done:()=>void;companyAdmin?:boolean}){
  const [status,setStatus]=useState(''),[busy,setBusy]=useState<string|null>(null);
  const [search,setSearch]=useState(''),[repId,setRepId]=useState('');
  const [from,setFrom]=useState(''),[to,setTo]=useState(''),[page,setPage]=useState(0);
  const {data:users}=useData<UserOption[]>('/users',refresh);
  const params=new URLSearchParams({limit:'100',offset:String(page*100)});
  if(status)params.set('status',status);
  if(search.trim())params.set('search',search.trim());
  if(repId)params.set('repId',repId);
  if(from)params.set('from',from);
  if(to)params.set('to',to);
  const {data,error}=useData<LeaveHistoryRow[]>('/leaves?'+params.toString(),refresh);
  const reset=()=>{setStatus('');setSearch('');setRepId('');
    setFrom('');setTo('');setPage(0);};
  const [actionError,setActionError]=useState('');
  async function review(id:string,next:LeaveReviewStatus){
    if(busy)return;
    const current=data?.find(row=>row.id===id);
    if(current&&current.status!=='PENDING'&&!window.confirm('تأكيد تغيير قرار الإجازة السابق؟'))return;
    setBusy(id);setActionError('');
    try{await patch('/leaves/'+id+'/status',{status:next});done();}
    catch(e:unknown){setActionError(e instanceof Error&&e.message?e.message:'تعذر تحديث الطلب');}
    finally{setBusy(null);}
  }
  const statusText=(value:string)=>value==='APPROVED'?'مقبولة':
    value==='REJECTED'?'مرفوضة':'قيد المراجعة';
  return <div className="manager-legacy-page">
    <ManagerLegacyHead title="طلبات الإجازة"
      subtitle="مراجعة طلبات إجازات المندوبين والموافقة عليها"/>
    <div className="toolbar manager-toolbar manager-leave-toolbar">
      <input className="search" value={search} placeholder="ابحث باسم المندوب..."
        onChange={e=>{setSearch(e.target.value);setPage(0)}}/>
      <select className="select" value={repId} onChange={e=>{
        setRepId(e.target.value);setPage(0)}}>
        <option value="">كل المندوبين</option>
        {(users||[]).filter((u)=>u.role==='REP').map((rep)=>
          <option key={rep.id} value={rep.id}>{rep.name}</option>)}
      </select>
      <select className="select" value={status} onChange={e=>{
        setStatus(e.target.value);setPage(0)}}>
        <option value="">كل الحالات</option><option value="PENDING">قيد المراجعة</option>
        <option value="APPROVED">مقبولة</option><option value="REJECTED">مرفوضة</option>
      </select>
      <label className="manager-date-field">من
        <input type="date" className="select" value={from}
          onChange={e=>{setFrom(e.target.value);setPage(0)}}/></label>
      <label className="manager-date-field">إلى
        <input type="date" className="select" value={to}
          onChange={e=>{setTo(e.target.value);setPage(0)}}/></label>
      <button className="btn secondary" type="button" onClick={reset}>إعادة الضبط</button>
    </div>
    {error&&<Notice kind="error">{error}</Notice>}{actionError&&<Notice kind="error">{actionError}</Notice>}
    {!data&&!error?<Empty text="جارٍ تحميل طلبات الإجازة..."/>:!data?.length?<div className="card manager-empty-card">
      <strong>لا توجد طلبات إجازة حالياً</strong></div>:
      <div className="request-list manager-leave-list">{data.map((leave)=><div
        className="card request manager-leave-card" key={leave.id}>
        <div className="avatar">{managerInitials(leave.repName)}</div>
        <div className="manager-leave-body">
          <div className="manager-leave-head"><div><b>{leave.repName}</b>
            <small>{leave.type} • من {leave.fromDate} إلى {leave.toDate}</small></div>
            <span className={'badge '+(leave.status==='REJECTED'?'danger':
              leave.status==='PENDING'?'warn':'')}>{statusText(leave.status)}</span></div>
          {leave.reason&&<div className="manager-leave-reason">{leave.reason}</div>}
          {leave.attachment&&<a className="rep-legacy-attachment-link"
            href={'/api/leaves/'+encodeURIComponent(leave.id)+'/attachment'}>
            📎 {leave.attachment.fileName} • تنزيل المرفق
          </a>}
          {(leave.status==='PENDING'||companyAdmin)&&<div className="request-actions manager-leave-actions">
            <button className="approve" type="button" disabled={busy!==null||leave.status==='APPROVED'}
              onClick={()=>review(leave.id,'APPROVED')}>قبول</button>
            <button className="reject" type="button" disabled={busy!==null||leave.status==='REJECTED'}
              onClick={()=>review(leave.id,'REJECTED')}>رفض</button>
          </div>}
        </div>
      </div>)}</div>}
    <div className="manager-pagination">
      <button className="btn secondary" type="button" disabled={page===0}
        onClick={()=>setPage(v=>Math.max(0,v-1))}>السابق</button>
      <span>الصفحة {page+1}</span>
      <button className="btn secondary" type="button" disabled={!data||data.length<100}
        onClick={()=>setPage(v=>v+1)}>التالي</button>
    </div>
  </div>;
}

export {LegacyManagerLeavesPage};
