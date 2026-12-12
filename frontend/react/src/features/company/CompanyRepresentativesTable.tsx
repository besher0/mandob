import {useEffect,useState} from 'react';
import {Notice,Empty} from '../../components/FormPrimitives';
import type {Any} from '../../lib/legacyTypes';
import {api} from '../../lib/appData';

function CompanyRepresentativesTable({refresh,cityFilter,provinces,onEdit}:Any){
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
        const params=new URLSearchParams({limit:String(pageSize),offset:String(page*pageSize)});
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
      <div className="table-wrap company-reps-table-wrap">
        <table className="v2-table company-reps-v2-table">
          <thead><tr><th scope="col">الاسم</th><th scope="col">اسم الدخول</th>
            <th scope="col">الفرق</th><th scope="col">المحافظة والمناطق</th>
            <th scope="col">الحالة</th><th scope="col">إدارة</th></tr></thead>
          <tbody>{items.map((rep:Any)=><tr key={rep.id}>
            <td><strong>{rep.name}</strong></td>
            <td><bdi>{rep.username}</bdi></td>
            <td>{rep.team?.name||'بدون فريق'}</td>
            <td><div className="company-rep-areas">
              <span>{[...new Set<string>((rep.repAreas||[])
                .map((link:Any)=>link.area?.province?.name||link.area?.city)
                .filter(Boolean))].join('، ')||rep.team?.province?.name||'غير محددة'}</span>
              <small>{(rep.repAreas||[]).map((link:Any)=>link.area?.name)
                .filter(Boolean).join('، ')||'بدون مناطق'}</small></div></td>
            <td><span className={'rep-status '+(rep.active?'success':'neutral')}>
              {rep.active?'نشط':'موقوف'}</span></td>
            <td><button type="button" className="outline-button"
              onClick={()=>onEdit(rep.id)}>تعديل</button></td>
          </tr>)}</tbody>
        </table>
        {!items.length&&!loading&&!error&&<Empty text="لا يوجد مندوبون مطابقون للبحث"/>}
      </div>}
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
