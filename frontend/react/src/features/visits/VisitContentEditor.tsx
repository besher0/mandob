import {useEffect,useState} from 'react';
import {api,patch} from '../../lib/appData';
import type {VisitHistoryRow} from '../../types/records';
import {useCloseOnEscape} from '../../hooks/useCloseOnEscape';

type Target={id:string;name:string;areas:{id:string;name:string}[]};
type Product={id:string;name:string;stockQuantity:number};
type Options={targets:Target[];products:Product[]};
export function visitEditDeadline(createdAt:string){
  return new Date(createdAt).getTime()+5*60*60*1000;
}
export function VisitContentEditor({visit,onClose,onSaved}:{visit:VisitHistoryRow;onClose:()=>void;onSaved:()=>void}){
  const [options,setOptions]=useState<Options|null>(null);
  const [ids,setIds]=useState<string[]>(()=>visit.targets.map(t=>t.id).filter((id):id is string=>Boolean(id)));
  const [areas,setAreas]=useState<Record<string,string>>(()=>Object.fromEntries(
    visit.targets.filter(t=>t.id&&t.areaIdAtVisit).map(t=>[t.id!,t.areaIdAtVisit!])));
  const [samples,setSamples]=useState<Record<string,Record<string,number>>>(()=>Object.fromEntries(
    visit.targets.filter(t=>t.id).map(t=>[t.id!,Object.fromEntries((t.samples||[]).map(p=>[p.id,p.quantity]))])));
  const [search,setSearch]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [legacy,setLegacy]=useState(()=>visit.targets.some(t=>t.samples==null)&&visit.products.some(p=>p.quantity>0));
  useCloseOnEscape(true,()=>{if(!busy)onClose()});
  useEffect(()=>{
    let live=true;
    api<Options>('/visits/'+encodeURIComponent(visit.id)+'/edit-options')
      .then(data=>{if(live)setOptions(data)}).catch(e=>{if(live)setError(e.message||'تعذر تحميل بيانات الجولة')});
    return ()=>{live=false};
  },[visit.id]);
  function toggle(t:Target){
    if(ids.includes(t.id)){
      setIds(old=>old.filter(id=>id!==t.id));
    }else{
      if(ids.length>=100){setError('الحد الأقصى 100 جهة');return;}
      setIds(old=>[...old,t.id]);
      if(t.areas.length===1)setAreas(old=>({...old,[t.id]:t.areas[0].id}));
      setSamples(old=>({...old,[t.id]:old[t.id]||{}}));
    }
    setError('');
  }
  function quantity(id:string,productId:string,value:number){
    const q=Math.max(0,Math.min(1000000,Math.floor(value)||0));
    setSamples(old=>{
      const next={...(old[id]||{})};
      if(q)next[productId]=q;else delete next[productId];
      return {...old,[id]:next};
    });
  }
  async function save(){
    if(!options||busy)return;
    if(!ids.length||ids.some(id=>!areas[id])){setError('اختر جهة واحدة على الأقل وحدد منطقة كل جهة');return;}
    if(legacy){setError('أكد مراجعة توزيع العينات القديمة أولاً');return;}
    setBusy(true);setError('');
    try{
      await patch('/visits/'+encodeURIComponent(visit.id)+'/content',{
        targetIds:ids,areaByTarget:Object.fromEntries(ids.map(id=>[id,areas[id]])),
        targetSamples:ids.map(targetId=>({targetId,products:Object.entries(samples[targetId]||{})
          .map(([productId,quantity])=>({productId,quantity}))}))
      });
      onSaved();
    }catch(e){setError(e instanceof Error?e.message:'تعذر حفظ الجولة');}
    finally{setBusy(false);}
  }
  return <div className="modal-backdrop show manager-inline-modal"><div className="modal" role="dialog" aria-modal="true" aria-label="تعديل محتوى الجولة" dir="rtl">
    <div className="modal-head"><h3>تعديل الجهات والعينات</h3>
      <button type="button" className="close-btn" disabled={busy} onClick={onClose}>✕</button></div>
    {error&&<p role="alert" className="notice error">{error}</p>}
    {!options&&!error&&<p>جارٍ التحميل...</p>}
    {options&&<>
      {legacy&&<label className="field"><input type="checkbox" checked={!legacy}
        onChange={e=>setLegacy(!e.target.checked)}/>راجعت توزيع العينات القديمة على الجهات</label>}
      <p>الجهات المختارة</p>
      {ids.map(id=>{
        const target=options.targets.find(t=>t.id===id);
        return <article className="card" key={id}>
          <div className="modal-head"><strong>{target?.name||visit.targets.find(t=>t.id===id)?.name||id}</strong>
            <button type="button" className="btn secondary" disabled={busy} onClick={()=>setIds(old=>old.filter(x=>x!==id))}>إزالة</button></div>
          <label className="field">المنطقة<select value={areas[id]||''} disabled={busy}
            onChange={e=>setAreas(old=>({...old,[id]:e.target.value}))}>
            <option value="">اختر المنطقة</option>{target?.areas.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
          </select></label>
          <details><summary>العينات</summary>
            {options.products.map(p=><label className="field" key={p.id}>{p.name}
              <input type="number" min={0} max={1000000} disabled={busy}
                value={samples[id]?.[p.id]||0} onChange={e=>quantity(id,p.id,Number(e.target.value))}/></label>)}
          </details>
        </article>;
      })}
      <label className="field">إضافة جهة<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="ابحث بالاسم"/></label>
      {search.trim()&&<div>{options.targets.filter(t=>!ids.includes(t.id)&&t.name.toLowerCase().includes(search.trim().toLowerCase()))
        .slice(0,30).map(t=><button type="button" className="btn secondary" key={t.id} disabled={busy} onClick={()=>toggle(t)}>{t.name} +</button>)}</div>}
      <button type="button" className="btn" disabled={busy} onClick={save}>{busy?'جارٍ الحفظ...':'حفظ التعديلات'}</button>
    </>}
  </div></div>;
}
