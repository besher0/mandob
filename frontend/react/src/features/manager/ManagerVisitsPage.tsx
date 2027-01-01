import {useState} from 'react';
import {Notice,Empty} from '../../components/FormPrimitives';
import EndLocationArea from '../../EndLocationArea';
import {downloadFile} from '../../utils/downloadFile.mjs';
import type {VisitHistoryRow,VisitDetails,DirectoryOption,UserOption} from '../../types/records';
import {typeLabels} from '../../lib/appHelpers';
import {api,patch} from '../../lib/appData';
import {today} from '../../lib/formValues';
import {useData} from '../../lib/dataHooks';
import {VisitContentEditor} from '../visits/VisitContentEditor';
import {ManagerLegacyHead} from './ManagerUi';
import {useCloseOnEscape} from '../../hooks/useCloseOnEscape';

function ManagerVisitDetailsModal({selected,onClose}:{selected:VisitDetails|null;onClose:()=>void}){
  useCloseOnEscape(Boolean(selected),onClose);
  return selected&&<div className="modal-backdrop show manager-inline-modal"
      onMouseDown={e=>{if(e.currentTarget===e.target)onClose()}}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="تفاصيل الجولة"><div className="modal-head"><div><h3>تفاصيل الجولة</h3>
        <p>{selected.repName} • {selected.visitDate}</p></div>
        <button className="close-btn" type="button" onClick={()=>onClose()}>✕</button></div>
        <div className="entity-meta manager-detail-meta">
          <div className="meta"><span>النوع</span><b>{typeLabels[selected.type]||selected.type}</b></div>
          <div className="meta"><span>عدد الجهات</span><b>{selected.targets?.length||0}</b></div>
          <div className="meta"><span>دقة GPS</span><b>{selected.location?.accuracy?('±'+Math.round(selected.location.accuracy)+' م'):'—'}</b></div>
        </div>
        <h4>الجهات</h4><div className="manager-detail-list">{selected.targets?.map((target)=>
          <div key={target.id}><b>{target.name}</b><small>{target.areaNameAtVisit||'منطقة غير مسجلة'}</small></div>)}</div>
        <h4>الأصناف</h4><div className="manager-chip-row">{selected.products?.length?
          selected.products.map((product)=><span key={product.id}>{product.name} • {product.quantity}</span>):
          <span>لم تسجل أصناف</span>}</div>
        {selected.note&&<div className="visit-note-detail"><h4>ملاحظة الجولة</h4>
          <p>{selected.note}</p></div>}
        {selected.location&&<EndLocationArea location={selected.location}/>}
        {selected.location&&<a className="btn secondary manager-map-link"
          href={'https://www.google.com/maps?q='+selected.location.latitude+','+selected.location.longitude}
          target="_blank" rel="noopener noreferrer">فتح موقع نهاية الجولة</a>}
      </div>
    </div>||null;
}
function LegacyManagerVisitsPage({refresh,companyAdmin=false,done,governorate='all'}:{refresh:number;companyAdmin?:boolean;done?:()=>void;governorate?:string}){
  const {data:teams}=useData<DirectoryOption[]>(companyAdmin?'/teams':null,refresh);
  const [teamId,setTeamId]=useState('');
  const [contentEdit,setContentEdit]=useState<VisitHistoryRow|null>(null);
  const [revision,setRevision]=useState(0);
  const [edit,setEdit]=useState<VisitHistoryRow|null>(null);
  const [editDate,setEditDate]=useState(''),[editNote,setEditNote]=useState('');
  const [mutationBusy,setMutationBusy]=useState(false),[mutationError,setMutationError]=useState('');
  async function changeVisit(id:string,remove=false){
    if(mutationBusy||remove&&!companyAdmin)return;
    if(remove&&!window.confirm('حذف الجولة وكل زياراتها وإرجاع كميات العينات المخصومة المسجلة إلى رصيد المندوب؟'))return;
    setMutationBusy(true);setMutationError('');
    try{
      if(remove)await api('/visits/'+encodeURIComponent(id),{method:'DELETE'});
      else await patch('/visits/'+encodeURIComponent(id),{visitDate:editDate,note:editNote});
      setEdit(null);setSelected(null);setPage(0);setRevision(v=>v+1);done?.();
    }catch(e:unknown){setMutationError(e instanceof Error?e.message:'تعذر حفظ التعديل');}
    finally{setMutationBusy(false);}
  }
  const {data:users}=useData<UserOption[]>('/users',refresh);
  const {data:areas}=useData<DirectoryOption[]>('/areas',refresh);
  const [areaId,setAreaId]=useState('');
  const [page,setPage]=useState(0);
  const [busy,setBusy]=useState(false),[exportError,setExportError]=useState('');
  const [search,setSearch]=useState(''),[type,setType]=useState(''),[repId,setRepId]=useState('');
  const [from,setFrom]=useState(''),[to,setTo]=useState(''),[selected,setSelected]=useState<VisitHistoryRow|null>(null);
  const params=new URLSearchParams({limit:'100',offset:String(page*100)});
  if(companyAdmin&&teamId)params.set('teamId',teamId);
  if(companyAdmin&&governorate!=='all')params.set('governorate',governorate);
  if(type)params.set('type',type);if(repId)params.set('repId',repId);
  if(areaId)params.set('areaId',areaId);
  if(search.trim())params.set('search',search.trim());
  if(from)params.set('from',from);if(to)params.set('to',to);
  const {data,error}=useData<VisitHistoryRow[]>('/visits?'+params.toString(),refresh+':'+revision);
  const shown=data||[];
  const reset=()=>{setSearch('');setType('');setRepId('');setAreaId('');setTeamId('');
    setFrom('');setTo('');setPage(0);};
  async function exportVisits(){
    if(busy)return;setBusy(true);setExportError('');
    try{
      const end=to||today();
      const initial=new Date(end+'T00:00:00Z');
      initial.setUTCDate(initial.getUTCDate()-6);
      const query=new URLSearchParams({from:from||initial.toISOString().slice(0,10),to:end});
      if(companyAdmin&&teamId)query.set('teamId',teamId);
      if(companyAdmin&&governorate!=='all')query.set('governorate',governorate);
      if(type)query.set('type',type);if(repId)query.set('repId',repId);
      if(areaId)query.set('areaId',areaId);if(search.trim())query.set('search',search.trim());
      await downloadFile('/api/reports/visits.xlsx?'+query.toString(),'idm-team-visits.xlsx','تعذر تصدير السجل');
    }catch(error:unknown){setExportError(error instanceof Error&&error.message?error.message:'تعذر التنزيل');}
    finally{setBusy(false);}
  }
  return <div className="manager-legacy-page">
    <ManagerLegacyHead title="الجولات" subtitle={companyAdmin?'متابعة الجولات المنتهية من مندوبي الشركة':'متابعة الجولات المنتهية من مندوبي الفريق'}
      actions={<button className="btn" type="button" disabled={busy}
        onClick={exportVisits}>{busy?'جارٍ التصدير...':'تصدير السجل Excel'}</button>}/>
    <div className="toolbar manager-toolbar manager-tour-toolbar">
      <input className="search" value={search} onChange={e=>{
        setSearch(e.target.value);setPage(0)}}
        placeholder="ابحث باسم المندوب أو المنطقة..."/>
      <select className="select" value={type} onChange={e=>{setType(e.target.value);setPage(0)}}>
        <option value="">كل أنواع الجولات</option>{Object.entries(typeLabels).map(([value,label])=>
          <option key={value} value={value}>{label}</option>)}</select>
      {companyAdmin&&<select aria-label="الفريق" className="select" value={teamId} onChange={e=>{setTeamId(e.target.value);setPage(0)}}><option value="">كل الفرق</option>{(teams||[]).map(team=><option key={team.id} value={team.id}>{team.name}</option>)}</select>}
      <select className="select" value={repId} onChange={e=>{setRepId(e.target.value);setPage(0)}}>
        <option value="">كل المندوبين</option>{(users||[]).filter((x)=>x.role==='REP').map((x)=>
          <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      <select className="select" value={areaId} onChange={e=>{setAreaId(e.target.value);setPage(0)}}>
        <option value="">كل المناطق</option>{(areas||[]).map((area)=>
          <option value={area.id} key={area.id}>{area.name}</option>)}
      </select>
      <label className="manager-date-field">من <input className="select" type="date"
        value={from} onChange={e=>{setFrom(e.target.value);setPage(0)}}/></label>
      <label className="manager-date-field">إلى <input className="select" type="date"
        value={to} onChange={e=>{setTo(e.target.value);setPage(0)}}/></label>
      <button className="btn secondary" type="button" onClick={reset}>إعادة الضبط</button>
    </div>
    {error&&<Notice kind="error">{error}</Notice>}
    {exportError&&<Notice kind="error">{exportError}</Notice>}
    {mutationError&&<Notice kind="error">{mutationError}</Notice>}
    
    <div className="card table-card manager-table-card">
      {!data&&!error?<Empty text="جارٍ تحميل الجولات..."/>:!shown.length?<Empty/>:
      <table><thead><tr><th>المندوب</th><th>نوع الجولة</th><th>المنطقة</th>
        <th>عدد الزيارات</th><th>التاريخ</th><th></th></tr></thead>
        <tbody>{shown.map((visit)=><tr key={visit.id}>
          <td>{visit.repName}</td><td>{typeLabels[visit.type]||visit.type}</td>
          <td>{[...new Set((visit.targets||[]).map((x)=>x.areaNameAtVisit).filter(Boolean))].join('، ')||'—'}</td>
          <td>{visit.targets?.length||0}</td><td>{visit.visitDate}</td>
          <td><button className="btn" type="button" onClick={()=>setSelected(visit)}>عرض التفاصيل</button><button type="button" className="btn secondary" onClick={()=>setContentEdit(visit)}>تعديل الجهات والعينات</button>{<><button type="button" className="btn secondary" disabled={mutationBusy} onClick={()=>{setMutationError('');setEdit(visit);setEditDate(visit.visitDate);setEditNote(visit.note||'')}}>تعديل</button>{companyAdmin&&<button type="button" className="btn danger" disabled={mutationBusy} onClick={()=>changeVisit(visit.id,true)}>حذف</button>}</>}</td>
        </tr>)}</tbody></table>}
    </div>
    <div className="manager-pagination">
      <button className="btn secondary" type="button" disabled={page===0}
        onClick={()=>setPage(n=>Math.max(0,n-1))}>السابق</button>
      <span>الصفحة {page+1}</span>
      <button className="btn secondary" type="button" disabled={!data||data.length<100}
        onClick={()=>setPage(n=>n+1)}>التالي</button>
    </div>
    {contentEdit&&<VisitContentEditor visit={contentEdit} onClose={()=>setContentEdit(null)} onSaved={()=>{setContentEdit(null);setRevision(v=>v+1);done?.()}}/>}
    {edit&&<div className="modal-backdrop show manager-inline-modal"><div className="modal" role="dialog" aria-modal="true" aria-label="تعديل الجولة"><div className="modal-head"><h3>تعديل الجولة</h3><button type="button" className="close-btn" onClick={()=>setEdit(null)}>✕</button></div><form onSubmit={e=>{e.preventDefault();changeVisit(edit.id)}}><label className="field">التاريخ<input required type="date" max={today()} value={editDate} onChange={e=>setEditDate(e.target.value)}/></label><label className="field">الملاحظة<textarea maxLength={2000} value={editNote} onChange={e=>setEditNote(e.target.value)}/></label>{mutationError&&<Notice kind="error">{mutationError}</Notice>}<button className="btn" disabled={mutationBusy} type="submit">حفظ</button></form></div></div>}
    <ManagerVisitDetailsModal selected={selected} onClose={()=>setSelected(null)}/>
  </div>;
}

export {ManagerVisitDetailsModal,LegacyManagerVisitsPage};
