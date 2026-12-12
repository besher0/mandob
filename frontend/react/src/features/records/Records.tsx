import {useEffect,useState} from 'react';
import {Section,Notice,Empty} from '../../components/FormPrimitives';
import EndLocationArea from '../../EndLocationArea';
import type {Any} from '../../lib/legacyTypes';
import {typeLabels} from '../../lib/appHelpers';
import {api,patch} from '../../lib/appData';
import {useData} from '../../lib/dataHooks';

function Records({kind,refresh,user}:Any){
  const path=kind==='visits'?'/visits':'/leaves';
  const pageSize=50;
  const [data,setData]=useState<Any[]>([]);
  const [offset,setOffset]=useState(0);
  const [hasMore,setHasMore]=useState(true);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [reload,setReload]=useState(0),[retry,setRetry]=useState(0);
  const [reviewBusy,setReviewBusy]=useState<string|null>(null);
  const [typeFilter,setTypeFilter]=useState(''),[statusFilter,setStatusFilter]=useState('');
  const [dateFrom,setDateFrom]=useState(''),[dateTo,setDateTo]=useState('');
  const [repFilter,setRepFilter]=useState('');
  const [actionError,setActionError]=useState(''),[actionOk,setActionOk]=useState('');
  const [selectedVisitId,setSelectedVisitId]=useState<string|null>(null);
  const canReview=user?.role==='COMPANY_ADMIN'||user?.role==='TEAM_MANAGER';
  const {data:reps}=useData(canReview?'/users':null,refresh);
  const filters=new URLSearchParams();
  if(kind==='visits'&&typeFilter)filters.set('type',typeFilter);
  if(kind==='leaves'&&statusFilter)filters.set('status',statusFilter);
  if(dateFrom)filters.set('from',dateFrom);
  if(dateTo)filters.set('to',dateTo);
  if(canReview&&repFilter)filters.set('repId',repFilter);
  const query=filters.toString();
  const selectedVisit=kind==='visits'?data.find((row:Any)=>row.id===selectedVisitId):null;
  useEffect(()=>{
    setData([]);setOffset(0);setHasMore(true);
  },[path,refresh,reload,query]);
  useEffect(()=>{
    let valid=true;setLoading(true);setError('');
    const controller=new AbortController();
    api(path+'?limit='+pageSize+'&offset='+offset+(query?'&'+query:''),{signal:controller.signal})
      .then((rows:Any[])=>{
        if(!valid)return;
        if(!Array.isArray(rows))throw new Error('استجابة السجل غير صالحة');
        setData(previous=>{
          if(offset===0)return rows;
          const previousIds=new Set(previous.map(item=>item.id));
          return [...previous,...rows.filter(row=>!previousIds.has(row.id))];
        });
        setHasMore(rows.length===pageSize);
      })
      .catch((e:Error)=>{if(valid)setError(e.message)})
      .finally(()=>{if(valid)setLoading(false)});
    return()=>{valid=false;controller.abort()};
  },[path,refresh,reload,offset,retry,query]);
  async function review(id:string,status:string){
    if(reviewBusy)return;
    setReviewBusy(id);setActionError('');setActionOk('');
    try{
      await patch('/leaves/'+id+'/status',{status});
      setActionOk('تمت مراجعة الطلب وتحديث القائمة');
      setReload(x=>x+1);
    }catch(e:Any){setActionError(e.message);}
    finally{setReviewBusy(null);}
  }
  return <Section title={kind==='visits'?'سجل الجولات':'طلبات الإجازة'}>
    <div className="form-grid">
      {kind==='visits'?<label className="field">نوع الجولة
        <select value={typeFilter} onChange={e=>setTypeFilter(e.target.value)}>
          <option value="">كل الأنواع</option>
          {Object.entries(typeLabels).map(([value,label])=>
            <option value={value} key={value}>{label}</option>)}
        </select></label>:<label className="field">حالة الإجازة
        <select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}>
          <option value="">كل الحالات</option>
          {['PENDING','APPROVED','REJECTED'].map(v=><option key={v} value={v}>{v}</option>)}
        </select></label>}
      {canReview&&<label className="field">المندوب
        <select value={repFilter} onChange={e=>setRepFilter(e.target.value)}>
          <option value="">كل المندوبين</option>
          {(reps||[]).filter((r:Any)=>r.role==='REP').map((r:Any)=>
            <option value={r.id} key={r.id}>{r.name}</option>)}
        </select>
      </label>}
      <label className="field">من تاريخ
        <input type="date" value={dateFrom} onChange={e=>setDateFrom(e.target.value)}/>
      </label>
      <label className="field">إلى تاريخ
        <input type="date" value={dateTo} onChange={e=>setDateTo(e.target.value)}/>
      </label>
    </div>
    {kind==='leaves'&&<p className="muted">تظهر الإجازات التي تتداخل مع الفترة المختارة</p>}
    {actionError&&<Notice kind="error">{actionError}</Notice>}
    {actionOk&&<Notice kind="success">{actionOk}</Notice>}
    {error&&<Notice kind="error">{error}</Notice>}
    {!data.length&&loading?<Empty text="جارٍ تحميل السجلات..."/>:
      !data.length?<Empty/>:<div className="table-wrap"><table><thead><tr>
      {kind==='visits'?<><th>المندوب</th><th>النوع</th><th>التاريخ</th><th>الجهات</th><th>الموقع</th><th>التفاصيل</th></>:
        <><th>المندوب</th><th>نوع الإجازة</th><th>الفترة</th><th>الحالة</th><th>الإجراء</th></>}
      </tr></thead><tbody>{data.map((r:Any)=><tr key={r.id}>
        {kind==='visits'?<><td>{r.repName}</td><td>{typeLabels[r.type]||r.type}</td><td>{r.visitDate}</td>
          <td>{r.targets?.map((x:Any)=>x.name+
            (x.areaNameAtVisit?' — '+x.areaNameAtVisit:' — منطقة غير مسجلة')).join('، ')}</td>
          <td><a href={'https://www.google.com/maps?q='+r.location.latitude+','+r.location.longitude}
            target="_blank" rel="noopener noreferrer">فتح الموقع</a>{canReview&&<small>±{Math.round(r.location.accuracy)} م</small>}</td>
          <td><button type="button" className="btn small outline"
            onClick={()=>setSelectedVisitId(previous=>previous===r.id?null:r.id)}>
            {selectedVisitId===r.id?'إغلاق':'عرض'}
          </button></td></>:
          <><td>{r.rep?.name}</td><td>{r.type}</td><td>{r.fromDate} — {r.toDate}</td>
            <td><span className={'tag '+r.status}>{r.status}</span></td>
            <td>{canReview&&r.status==='PENDING'?<div className="button-group">
              <button type="button" className="btn small" disabled={reviewBusy!==null}
                onClick={()=>review(r.id,'APPROVED')}>موافقة</button>
              <button type="button" className="btn small danger" disabled={reviewBusy!==null}
                onClick={()=>review(r.id,'REJECTED')}>رفض</button>
            </div>:'—'}</td></>}
      </tr>)}</tbody></table></div>}
    {selectedVisit&&<div className="visit-detail-card">
      <div className="rep-entry-heading"><strong>تفاصيل الجولة — {selectedVisit.visitDate}</strong>
        <span className="rep-plan-badge">{typeLabels[selectedVisit.type]||selectedVisit.type}</span></div>
      <div className="visit-detail-grid">
        <div><small>المندوب</small><strong>{selectedVisit.repName}</strong></div>
        {canReview&&<>
          <div><small>دقة الموقع</small><strong>±{Math.round(selectedVisit.location.accuracy)} م</strong></div>
          <div><small>وقت التقاط الموقع</small><strong>{new Date(selectedVisit.location.capturedAt).toLocaleString('ar')}</strong></div>
        </>}
      </div>
      <h4>الجهات</h4>
      <div className="rep-report-entries">{selectedVisit.targets?.map((target:Any)=>
        <div className="rep-report-entry" key={target.id}>
          <strong>{target.name}</strong><small>{target.areaNameAtVisit||'منطقة غير مسجلة'}</small>
        </div>)}</div>
      <h4>الأصناف في الجولة</h4>
      {!selectedVisit.products?.length?<Empty text="لم تُسجل أصناف في هذه الجولة"/>:
        <div className="rep-product-breakdown">{selectedVisit.products.map((product:Any)=>
          <span key={product.id}>{product.name} • الكمية {product.quantity}</span>)}</div>}
      {selectedVisit.note&&<div className="visit-note-detail"><h4>ملاحظة الجولة</h4>
        <p>{selectedVisit.note}</p></div>}
      {canReview&&<EndLocationArea location={selectedVisit.location}/>}
      {canReview&&<div className="rep-report-actions"><a className="btn outline"
        href={'https://www.google.com/maps?q='+selectedVisit.location.latitude+','+selectedVisit.location.longitude}
        target="_blank" rel="noopener noreferrer">فتح موقع نهاية الجولة</a></div>}
    </div>}
    {data.length>0&&<p className="muted">السجلات المعروضة: {data.length}</p>}
    {error&&<button type="button" className="btn outline" disabled={loading}
      onClick={()=>setRetry(n=>n+1)}>إعادة محاولة تحميل الصفحة</button>}
    {hasMore&&data.length>0&&!error&&<button type="button" className="btn outline"
      disabled={loading} onClick={()=>setOffset(o=>o+pageSize)}>
      {loading?'جارٍ تحميل المزيد...':'عرض سجلات أقدم'}
    </button>}
    {loading&&data.length>0&&!hasMore&&<p className="muted">جارٍ التحديث...</p>}
  </Section>;
}

export {Records};
