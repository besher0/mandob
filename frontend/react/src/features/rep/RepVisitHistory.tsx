import {useState,useEffect} from 'react';
import {Notice,Empty} from '../../components/FormPrimitives';
import type {VisitHistoryRow} from '../../types/records';
import {typeLabels} from '../../lib/appHelpers';
import {useData} from '../../lib/dataHooks';
import {visitEditDeadline} from '../visits/VisitContentEditor';
import {NewVisit} from '../visits/NewVisit';
import type {Any} from '../../lib/legacyTypes';
import {RepAccountHeader} from './RepAccountHeader';

function RepVisitHistory({refresh,navigate,user}:{refresh:number;navigate:(key:string)=>void;user:Any}){
  const [editing,setEditing]=useState<VisitHistoryRow|null>(null);
  const [revision,setRevision]=useState(0);
  const [,tick]=useState(0);
  useEffect(()=>{const timer=setInterval(()=>tick(v=>v+1),15000);return ()=>clearInterval(timer)},[]);
  const [typeFilter,setTypeFilter]=useState('');
  const [page,setPage]=useState(0);
  const [opened,setOpened]=useState('');
  const query=new URLSearchParams({limit:'50',offset:String(page*50)});
  if(typeFilter)query.set('type',typeFilter);
  const {data,error}=useData<VisitHistoryRow[]>('/visits?'+query.toString(),refresh+':'+revision);
  function visitAreaNames(visit:VisitHistoryRow){
    const names=[...new Set<string>((visit.targets||[]).map((target)=>
      String(target.areaNameAtVisit||'').trim()).filter(Boolean))];
    return names.join('، ')||'منطقة غير مسجلة';
  }
  if(editing)return <div className="rep-home">
    <button className="btn outline" type="button" onClick={()=>setEditing(null)}>العودة لسجل الزيارات</button>
    <NewVisit key={editing.id} refresh={refresh} user={user} editVisit={editing}
      done={()=>setRevision(v=>v+1)} onSaved={()=>setEditing(null)}/>
  </div>;
  return <div className="rep-home rep-legacy-visit-history">
    <RepAccountHeader title="سجل الزيارات" onBack={()=>navigate('profile')}
      backLabel="الرجوع إلى حسابي"/>
    <div className="rep-legacy-tabs rep-legacy-visit-tabs" role="group" aria-label="نوع الجولة">
      {[{id:'',label:'الكل'},{id:'DOCTOR',label:'أطباء'},
        {id:'PHARMACY',label:'صيدليات'},{id:'HOSPITAL',label:'مشافي'}]
        .map(item=><button key={item.id||'all'} type="button"
          aria-pressed={typeFilter===item.id} className={typeFilter===item.id?'active':''}
          onClick={()=>{setTypeFilter(item.id);setPage(0);setOpened('');}}>
          {item.label}
        </button>)}
    </div>
    {error&&<Notice kind="error">{error}</Notice>}
    {!data&&!error&&<Empty text="جارٍ تحميل سجل الزيارات..."/>}
    {data&&!data.length&&<Empty text="لم يتم تسجيل جولات ضمن هذا النوع بعد"/>}
    {(data||[]).map((visit)=><div className="rep-legacy-activity-card" key={visit.id}>
      <div className="rep-legacy-activity-head">
        <div><strong>جولة {typeLabels[visit.type]||visit.type}</strong>
          <small>{String(visit.visitDate||'').slice(0,10)}</small></div>
        <span className="rep-legacy-sent-badge">مكتملة</span>
      </div>
      <div className="rep-legacy-visit-summary">
        <small>📍 {visitAreaNames(visit)}</small>
        <small>{(visit.targets||[]).map((target)=>target.name).join('، ')||
          'لا توجد جهات مسجلة'}</small>
        {Boolean(visit.products?.length)&&<small>
          {visit.products.map((product)=>product.name).filter(Boolean).join('، ')}
        </small>}
      </div>
      <button type="button" className="btn outline rep-legacy-report-open"
        onClick={()=>setOpened(previous=>previous===visit.id?'':visit.id)}>
        {opened===visit.id?'إغلاق التفاصيل':'عرض التفاصيل'}
      </button>
      {Date.now()<visitEditDeadline(visit.createdAt)&&<button type="button" className="btn outline" onClick={()=>setEditing(visit)}>فتح وتعديل الجولة</button>}
      {opened===visit.id&&<div className="rep-legacy-saved-report rep-full-visit-detail">
        <div className="rep-legacy-activity-head">
          <strong>تفاصيل جولة {typeLabels[visit.type]||visit.type}</strong>
          <small>{visit.visitDate||'—'}</small>
        </div>
        <div className="rep-legacy-visit-summary">
          <small>📍 {visitAreaNames(visit)}</small>
          <small>{(visit.targets||[]).length} جهة مزارة</small>
        </div>
        <h4 className="rep-legacy-detail-subtitle">الجهات المزارة</h4>
        {(visit.targets||[]).map((target,index:number)=>
          <div key={target.id||index} className="rep-legacy-setting-row">
            <span>{target.name}</span>
            <small>{target.areaNameAtVisit||'منطقة غير مسجلة'}</small>
          </div>)}
        <h4 className="rep-legacy-detail-subtitle">الأصناف المذكورة في الجولة</h4>
        {!visit.products?.length?<small>لا توجد أصناف مسجلة</small>:
          visit.products.map((product)=><div className="rep-legacy-setting-row"
            key={product.id}>
            <span>{product.name||'صنف غير متاح'}</span>
            <small>الكمية {product.quantity}</small>
          </div>)}
        {visit.note&&<div className="visit-note-detail">
          <h4 className="rep-legacy-detail-subtitle">ملاحظة الجولة</h4>
          <p>{visit.note}</p>
        </div>}
      </div>}
    </div>)}
    {data&&<div className="rep-medical-pagination">
      <button type="button" className="btn small outline" disabled={page===0}
        onClick={()=>{setPage(v=>Math.max(0,v-1));setOpened('');}}>السابقة</button>
      <span>الصفحة {page+1}</span>
      <button type="button" className="btn small outline" disabled={data.length<50}
        onClick={()=>{setPage(v=>v+1);setOpened('');}}>التالية</button>
    </div>}
  </div>;
}

export {RepVisitHistory};
