import {useEffect,useState} from 'react';
import {Notice,Empty} from '../../components/FormPrimitives';
import type {Any} from '../../lib/legacyTypes';
import {api,patch} from '../../lib/appData';
import {today} from '../../lib/formValues';
import {useData} from '../../lib/dataHooks';
import {RepresentativeRosterTable} from '../manager/RepresentativeRosterTable';
import {CompanyModal} from './CompanyModal';
import {typeLabels} from '../../lib/appHelpers';

function CompanyRepresentativesTable({refresh,cityFilter,provinces,onEdit}:Any){
  const {data:settings}=useData('/settings',refresh);
  const [statusBusy,setStatusBusy]=useState(false);
  const [selected,setSelected]=useState<Any>(null);
  const {data:recentVisits,error:visitsError}=useData(
    selected?'/visits?limit=100&repId='+encodeURIComponent(selected.id):null,refresh);
  const [query,setQuery]=useState('');
  const [debounced,setDebounced]=useState('');
  const [page,setPage]=useState(0);
  const [append,setAppend]=useState(false);
  const [items,setItems]=useState<Any[]>([]);
  const [total,setTotal]=useState(0);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const pageSize=20;
  const provinceId=cityFilter==='all'?'':String((provinces||[]).find(
    (p:Any)=>p.name===cityFilter)?.id||'');
  useEffect(()=>{
    const timer=setTimeout(()=>setDebounced(query.trim()),300);
    return ()=>clearTimeout(timer);
  },[query]);
  useEffect(()=>{setPage(0);setAppend(false);setItems([]);},[debounced,cityFilter]);
  useEffect(()=>{
    if(cityFilter!=='all'&&!provinceId)return;
    const controller=new AbortController();
    let active=true;
    async function load(){
      setLoading(true);setError('');
      try{
        const params=new URLSearchParams({limit:String(pageSize),offset:String(page*pageSize),onDate:today()});
        if(debounced)params.set('q',debounced);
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
      }catch(e:Any){
        if(active)setError(e.message||'تعذر تحميل المندوبين');
      }finally{if(active)setLoading(false);}
    }
    void load();
    return ()=>{active=false;controller.abort();};
  },[refresh,debounced,cityFilter,provinceId,page,append]);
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
  return <section className="dashboard-card company-representatives-panel"
      aria-label="جدول المندوبين">
    <div className="card-heading"><div><h3>المندوبون</h3>
      </div>
      <strong>{total} مندوب</strong></div>
    <div className="company-reps-toolbar">
      <label className="company-reps-search"><span>بحث عن مندوب</span>
        <input type="search" value={query} onChange={e=>{setQuery(e.target.value);setItems([]);}}
          placeholder="ابحث بالاسم أو اسم المستخدم" aria-label="البحث عن المندوبين"/></label>
      {query&&<button className="outline-button" type="button" onClick={()=>setQuery('')}>
        مسح البحث</button>}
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
    {selected&&<CompanyModal open title="تفاصيل المندوب" onClose={()=>setSelected(null)}>
      <h3>{selected.name}</h3><p>اسم الدخول {selected.username}</p>
      <p>الفريق {selected.team?.name||'بدون فريق'}</p>
      <p>المناطق {(selected.repAreas||[]).map((link:Any)=>link.area?.name).join('، ')||'—'}</p>
      <p>زيارات الأسبوع {selected.weeklyVisits}</p>
      <p>آخر نشاط {selected.lastActivity||'لا يوجد نشاط'}</p>
      <h3>الجولات الأخيرة</h3>
      {visitsError&&<Notice kind="error">{visitsError}</Notice>}
      {!recentVisits&&!visitsError&&<p>جارٍ تحميل الجولات...</p>}
      {recentVisits?.length===0&&<Empty text="لا توجد جولات مسجلة"/>}
      {(recentVisits||[]).map((visit:Any)=><article className="card" key={visit.id}>
        <strong>{typeLabels[visit.type]||visit.type} • {visit.visitDate}</strong>
        <p>{(visit.targets||[]).map((target:Any)=>target.name).join('، ')}</p>
        <small>{(visit.products||[]).map((p:Any)=>p.name+' × '+p.quantity).join('، ')}</small>
      </article>)}
      <button className="btn" type="button" onClick={()=>{onEdit(selected.id);setSelected(null)}}>تعديل</button>
    </CompanyModal>}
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
