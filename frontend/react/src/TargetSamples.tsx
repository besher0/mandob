import {useState} from 'react';
import './target-samples.css';
type Quantities=Record<string,number>;
export type SamplesByTarget=Record<string,Quantities>;
type Target={id:string;name:string};
type Product={id:string;name:string;stockQuantity?:number};
const MAX=1000000;
const own=(value:object,key:string)=>Object.prototype.hasOwnProperty.call(value,key);
const stock=(p:Product)=>Math.max(0,Math.min(MAX,Math.floor(Number(p.stockQuantity)||0)));
export function sampleTotals(value:SamplesByTarget,ids:string[],except?:string):Quantities{
  const totals:Quantities={};
  for(const id of ids)if(id!==except)for(const [p,q] of Object.entries(value[id]||{}))
    totals[p]=(totals[p]||0)+q;
  return totals;
}
export function samplesValid(ids:string[],value:SamplesByTarget,products:Product[]){
  if(!ids.every(id=>own(value,id)))return false;
  if(ids.some(id=>Object.values(value[id]).some(q=>!Number.isInteger(q)||q<1)))return false;
  const entries=Object.entries(sampleTotals(value,ids));
  return entries.length<=100&&entries.every(([id,q])=>{
    const p=products.find(p=>p.id===id);return p&&q<=stock(p);
  });
}
type Props={targets:Target[];products:Product[];value:SamplesByTarget;
  onChange:(value:SamplesByTarget)=>void;onEditing:(editing:boolean)=>void;busy:boolean;onReload:()=>void};
export default function TargetSamples({targets,products,value,onChange,onEditing,busy,onReload}:Props){
  const [active,setActive]=useState<string|null>(null);
  const [draft,setDraft]=useState<Quantities>({});
  const [none,setNone]=useState(false);
  const [search,setSearch]=useState('');
  const [error,setError]=useState('');
  const ids=targets.map(t=>t.id),done=ids.filter(id=>own(value,id)).length;
  const totals=sampleTotals(value,ids),other=sampleTotals(value,ids,active||undefined);
  const limit=(p:Product)=>Math.max(0,stock(p)-(other[p.id]||0));
  const name=(id:string)=>products.find(p=>p.id===id)?.name||id;
  const chips=(q:Quantities)=>Object.entries(q).map(([id,n])=>
    <span className="target-samples-chip" key={id}>{name(id)} × {n}</span>);
  function close(){setActive(null);onEditing(false);setError('');}
  function open(id:string){
    if(active&&active!==id&&!window.confirm('تجاهل التعديلات غير المحفوظة؟'))return;
    const previous=value[id]||{};
    setDraft({...previous});setNone(own(value,id)&&!Object.keys(previous).length);
    setSearch('');setError('');setActive(id);onEditing(true);
  }
  function change(p:Product,raw:number){
    const q=Math.max(0,Math.min(limit(p),Math.floor(raw)||0));
    setDraft(old=>{const next={...old};if(q)next[p.id]=q;else delete next[p.id];return next;});
    setError('');
  }
  function save(){
    if(!active)return;
    if(!none&&!Object.keys(draft).length){setError('أدخل كمية أو اختر لم أصرف عينات لهذه الجهة');return;}
    if(!none&&Object.entries(draft).some(([id,q])=>{
      const p=products.find(p=>p.id===id);return !p||q>limit(p);
    })){setError('الرصيد المتاح لا يكفي، عدّل الكميات');return;}
    const next={...value,[active]:none?{}:draft};
    if(Object.keys(sampleTotals(next,ids)).length>100){setError('لا يمكن تسجيل أكثر من 100 صنف في الجولة');return;}
    onChange(next);close();
  }
  const over=Object.entries(totals).some(([id,q])=>{
    const p=products.find(p=>p.id===id);return !p||q>stock(p);
  });
  return <section className="target-samples" dir="rtl">
    <h3>عينات الجولة</h3>
    <p className="muted">سجّل العينات المصروفة لكل جهة، ثم راجع إجمالي الكميات قبل إنهاء الجولة.</p>
    <div className="target-samples-status"><strong>{done} من {ids.length} جهات</strong>
      <small>تم تسجيل العينات لها</small></div>
    <progress value={done} max={ids.length||1} aria-label="تقدم تسجيل العينات"/>
    {targets.map(t=><article className="target-samples-card" key={t.id}>
      <div className="target-samples-head"><div><strong>{t.name}</strong>
        <small>{own(value,t.id)?'✓ تم التسجيل':'بانتظار تسجيل العينات'}</small></div>
        <button type="button" className="btn small outline" disabled={busy}
          onClick={()=>active===t.id?save():open(t.id)}>
          {active===t.id?'تم':own(value,t.id)?'تعديل العينات':'+ إضافة عينات'}</button>
      </div>
      {own(value,t.id)&&<div className="target-samples-chips">
        {Object.keys(value[t.id]).length?chips(value[t.id]):<span className="target-samples-chip">لم تُصرف عينات</span>}
      </div>}
      {active===t.id&&<div className="target-samples-editor">
        <label className="target-samples-none"><input type="checkbox" checked={none} disabled={busy}
          onChange={e=>{setNone(e.target.checked);setError('');}}/>لم أصرف عينات لهذه الجهة</label>
        {!none&&<>
          <input className="target-samples-search" value={search} placeholder="ابحث عن صنف..."
            aria-label="بحث عن صنف" disabled={busy} onChange={e=>setSearch(e.target.value)}/>
          {!products.length&&<p className="muted">لا يوجد أصناف مسندة إليك</p>}
          {products.filter(p=>p.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())).map(p=>
            <div className="target-samples-product" key={p.id}>
              <div><strong dir="auto">{p.name}</strong><small>المتاح: {limit(p)} عينة</small></div>
              <div className="target-samples-counter" dir="ltr">
                <button type="button" aria-label={'إنقاص '+p.name} disabled={busy||!(draft[p.id]>0)}
                  onClick={()=>change(p,(draft[p.id]||0)-1)}>−</button>
                <input type="number" min={0} max={limit(p)} step={1} inputMode="numeric"
                  aria-label={'كمية '+p.name} value={draft[p.id]||0} disabled={busy}
                  onChange={e=>change(p,Number(e.target.value))}/>
                <button type="button" aria-label={'زيادة '+p.name} disabled={busy||(draft[p.id]||0)>=limit(p)}
                  onClick={()=>change(p,(draft[p.id]||0)+1)}>+</button>
              </div>
            </div>)}
          {Object.keys(draft).filter(id=>!products.some(p=>p.id===id)).map(id=>
            <div className="target-samples-product" key={id}><small>صنف لم يعد متاحاً</small>
              <button type="button" className="btn small outline" disabled={busy} onClick={()=>
                setDraft(old=>{const next={...old};delete next[id];return next;})}>إزالة</button></div>)}
        </>}
        {error&&<p className="notice error" role="alert">{error}</p>}
        <button type="button" className="btn outline target-samples-cancel" disabled={busy} onClick={close}>إلغاء</button>
      </div>}
    </article>)}
    <article className="target-samples-card">
      <div className="target-samples-head"><strong>ملخص صرف الجولة</strong>
        <small>{Object.values(totals).reduce((sum,q)=>sum+q,0)} عينة</small></div>
      <div className="target-samples-chips">{Object.keys(totals).length?chips(totals):
        <small>لا توجد عينات مسجلة بعد</small>}</div>
    </article>
    {over&&<p className="notice error" role="alert">تجاوزت بعض الكميات الرصيد المتاح. عدّل العينات قبل إنهاء الجولة.</p>}
    <button type="button" className="btn small outline" onClick={onReload} disabled={busy||Boolean(active)}>تحديث رصيد الأصناف</button>
  </section>;
}
