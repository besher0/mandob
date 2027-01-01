import {useEffect,useState} from 'react';
import {Notice,Empty} from '../../components/FormPrimitives';
import type {Any} from '../../lib/legacyTypes';
import {api,patch} from '../../lib/appData';
import {today} from '../../lib/formValues';
import {useData} from '../../lib/dataHooks';
import {RepresentativeRosterTable} from '../manager/RepresentativeRosterTable';
import {ManagerRepDetailsV2} from '../../ManagerRepDetailsV2';
import {ManagerVisitDetailsModal} from '../manager/ManagerVisitsPage';

function CompanyRepresentativesTable({refresh,cityFilter,provinces,onEdit}:Any){
  const {data:settings}=useData('/settings',refresh);
  const [statusBusy,setStatusBusy]=useState(false);
  const [selected,setSelected]=useState<Any>(null);
  const {data:detail,error:detailError}=useData(
    selected?'/company/reps/'+encodeURIComponent(selected.id)+'/detail':null,refresh);
  const {data:targets,error:targetsError}=useData(
    selected?'/company/reps/'+encodeURIComponent(selected.id)+'/v2-targets':null,refresh);
  const {data:areas}=useData('/areas',refresh);
  const [areaFilter,setAreaFilter]=useState(''),[statusFilter,setStatusFilter]=useState('all');
  const [query,setQuery]=useState('');
  const [debounced,setDebounced]=useState('');
  const [page,setPage]=useState(0);
  const [append,setAppend]=useState(false);
  const [items,setItems]=useState<Any[]>([]);
  const [total,setTotal]=useState(0);
  const [average,setAverage]=useState<number|null>(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const pageSize=20;
  const provinceId=cityFilter==='all'?'':String((provinces||[]).find(
    (p:Any)=>p.name===cityFilter)?.id||'');
  useEffect(()=>{
    const timer=setTimeout(()=>setDebounced(query.trim()),300);
    return ()=>clearTimeout(timer);
  },[query]);
  useEffect(()=>{setPage(0);setAppend(false);setItems([]);},[debounced,cityFilter,areaFilter,statusFilter]);
  useEffect(()=>{
    if(cityFilter!=='all'&&!provinceId)return;
    const controller=new AbortController();
    let active=true;
    async function load(){
      setLoading(true);setError('');
      try{
        const params=new URLSearchParams({limit:String(pageSize),offset:String(page*pageSize),onDate:today()});
        if(debounced)params.set('q',debounced);
        if(areaFilter)params.set('areaId',areaFilter);
        if(statusFilter!=='all')params.set('status',statusFilter);
        if(provinceId)params.set('provinceId',provinceId);
        const response=await api('/company/reps?'+params.toString(),{signal:controller.signal});
        if(!active)return;
        setItems((old:Any[])=>{
          if(!append||page===0)return response.items;
          const combined=new Map<string,Any>(old.map((rep:Any)=>[rep.id,rep]));
          response.items.forEach((rep:Any)=>combined.set(rep.id,rep));
          return [...combined.values()];
        });
        setTotal(response.total);
        setAverage(response.weeklyAverage??null);
      }catch(e:Any){
        if(active)setError(e.message||'تعذر تحميل المندوبين');
      }finally{if(active)setLoading(false);}
    }
    void load();
    return ()=>{active=false;controller.abort();};
  },[refresh,debounced,cityFilter,provinceId,page,append,areaFilter,statusFilter]);
  async function toggleStatus(rep:Any){
    if(statusBusy)return;
    setStatusBusy(true);setError('');
    try{
      await patch('/users/'+encodeURIComponent(rep.id),{active:!rep.active});
      setItems(old=>old.map(row=>row.id===rep.id?{...row,active:!rep.active}:row));
    }catch(e){setError(e instanceof Error?e.message:'تعذر تغيير الحالة');}
    finally{setStatusBusy(false);}
  }
  const totalPages=Math.ceil(total/pageSize);
  const hasMore=(page+1)*pageSize<total;
  if(selected)return <div className="company-manager-parity">
    {detailError&&<Notice kind="error">{detailError}</Notice>}
    {targetsError&&<Notice kind="error">{targetsError}</Notice>}
    <ManagerRepDetailsV2 rep={detail?.rep||selected} targets={targets} detail={detail}
      onBack={()=>setSelected(null)} backLabel="العودة للمندوبين"
      onEdit={()=>{onEdit(selected.id);setSelected(null)}}
      onManageAreas={()=>{onEdit(selected.id);setSelected(null)}}
      renderVisitDetails={(visit,onClose)=><ManagerVisitDetailsModal selected={visit} onClose={onClose}/>}/>
  </div>;
  return <section className="company-manager-parity manager-legacy-page" aria-label="جدول المندوبين">
    <div className="manager-v2-roster-toolbar" role="search">
      <input className="manager-v2-roster-search" type="search" value={query}
        onChange={e=>{setQuery(e.target.value);setItems([])}}
        aria-label="البحث عن المندوبين" placeholder="ابحث بالاسم أو اسم الدخول…"/>
      <details className="manager-v2-roster-more">
        <summary>الفلاتر{areaFilter||statusFilter!=='all'?' •':''}</summary>
        <div className="manager-v2-roster-filter-menu">
          <label>المنطقة<select value={areaFilter} onChange={e=>setAreaFilter(e.target.value)}>
            <option value="">كل المناطق</option>{(areas||[]).map((a:Any)=>
              <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
          <label>الحالة<select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}>
            <option value="all">كل الحالات</option><option value="active">نشط</option>
            <option value="inactive">غير نشط</option></select></label>
        </div>
      </details>
    </div>
    <div className="stats-row manager-two-stats">
      <div className="card small-stat"><span>إجمالي المندوبين</span><strong>{total}</strong></div>
      <div className="card small-stat"><span>متوسط الإنجاز الأسبوعي</span>
        <strong>{average===null?'—':average+'%'}</strong></div>
    </div>
    {error&&<Notice kind="error">{error}</Notice>}
    {cityFilter!=='all'&&!provinceId?<Empty text="اختر محافظة مسجلة لعرض مندوبيها"/>:
      <RepresentativeRosterTable rows={items} busy={statusBusy} onToggle={rep=>void toggleStatus(rep)}
        visits={new Map(items.map(rep=>[rep.id,rep.weeklyVisits||0]))}
        lastDates={new Map(items.filter(rep=>rep.lastActivity).map(rep=>[rep.id,rep.lastActivity]))}
        progressFor={rep=>{
          if(!settings)return null;
          const now=new Date(today()+'T00:00:00Z');
          const start=new Date(now);start.setUTCDate(now.getUTCDate()-(now.getUTCDay()+1)%7);
          const days=new Set<number>(settings.workingDays||[0,1,2,3,4,6]);
          let elapsed=0;
          for(let d=new Date(start);d<=now;d.setUTCDate(d.getUTCDate()+1))
            if(days.has(d.getUTCDay()))elapsed++;
          const goal=Number(rep.dailyTarget||8)*elapsed;
          return goal?Math.min(100,Math.round(rep.weeklyVisits/goal*100)):null;
        }}
        onEdit={onEdit} onDetails={id=>setSelected(items.find(rep=>rep.id===id))}
        />
    }
    <div className="company-reps-pagination">
      <span>الصفحة {totalPages?Math.min(page+1,totalPages):0} من {totalPages} •
        {items.length} معروض من أصل {total}</span>
      <div>
        <button type="button" className="outline-button" disabled={loading||page===0}
          onClick={()=>{setAppend(false);setPage(p=>Math.max(0,p-1));}}>السابق</button>
        <button type="button" className="outline-button" disabled={loading||!hasMore}
          onClick={()=>{setAppend(false);setPage(p=>p+1);}}>التالي</button>
        <button type="button" className="primary-button"
          disabled={loading||!hasMore}
          onClick={()=>{setAppend(true);setPage(p=>p+1);}}>
          {loading?'جارٍ التحميل...':'عرض المزيد'}</button>
      </div>
    </div>
  </section>;
}

export {CompanyRepresentativesTable};
