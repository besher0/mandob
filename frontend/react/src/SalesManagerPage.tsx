import {useEffect,useRef,useState,type FormEvent} from 'react';
import './sales-manager.css';
type Choice={id:string;name:string;provinceId?:string;type?:string};
type Options={provinces:Choice[];targets:Choice[];agents:Choice[];products:Choice[]};
type Row=Record<string,any>;
type List={items:Row[];total:number;page:number};
type Props={section:'visits'|'sales';refresh:number;onSaved:()=>void};
const emptyOptions:Options={provinces:[],targets:[],agents:[],products:[]};
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Damascus',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const item=()=>({productId:'',quantity:'1',unitPrice:'',offerType:'NONE',bonusQuantity:'0',discountPercent:'0'});
const draft=()=>({clientRef:crypto.randomUUID(),provinceId:'',targetKey:'',agentId:'',date:today(),notes:'',items:[item()]});
const status:Record<string,string>={PENDING:'بانتظار المراجعة',APPROVED:'مقبول',REJECTED:'مرفوض'};
const fmt=(v:unknown)=>Number(v||0).toLocaleString('ar-SY',{maximumFractionDigits:2});
async function request(path:string,payload?:unknown){
  let response:Response;
  try{response=await fetch('/api/sales'+path,{credentials:'include',...(payload===undefined?{}:{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})});}
  catch{throw Error('تعذّر الاتصال بالخادم. تحقق من الاتصال ثم أعد المحاولة.');}
  const body=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(body.error||'تعذّر تنفيذ العملية');
  return body;
}
export function SalesManagerIcon({name}:{name:string}){
  return <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {name==='visits'?<><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>:<><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></>}
  </svg>;
}
export default function SalesManagerPage({section,refresh,onSaved}:Props){
  const isSales=section==='sales',endpoint=isSales?'/orders':'/visits';
  const [list,setList]=useState<List|null>(null),[options,setOptions]=useState<Options>(emptyOptions);
  const [page,setPage]=useState(1),[reload,setReload]=useState(0);
  const [loading,setLoading]=useState(true),[optionsLoading,setOptionsLoading]=useState(true);
  const [error,setError]=useState(''),[optionsError,setOptionsError]=useState(''),[message,setMessage]=useState('');
  const [form,setForm]=useState(false),[data,setData]=useState(draft),[busy,setBusy]=useState(false);
  const pending=useRef(false);
  useEffect(()=>{let alive=true;setLoading(true);setError('');
    request(endpoint+'?page='+page).then(value=>{if(alive)setList(value);})
      .catch(e=>{if(alive){setList(null);setError(e.message);}}).finally(()=>{if(alive)setLoading(false);});
    return()=>{alive=false;};
  },[endpoint,page,refresh,reload]);
  useEffect(()=>{let alive=true;setOptionsLoading(true);setOptionsError('');
    request('/options').then(value=>{if(alive)setOptions(value);})
      .catch(e=>{if(alive)setOptionsError(e.message);}).finally(()=>{if(alive)setOptionsLoading(false);});
    return()=>{alive=false;};
  },[refresh,reload]);
  const change=(patch:Partial<typeof data>)=>setData(old=>({...old,...patch}));
  const changeItem=(index:number,patch:Partial<ReturnType<typeof item>>)=>setData(old=>({...old,items:old.items.map((row,i)=>i===index?{...row,...patch}:row)}));
  const targets=options.targets.filter(x=>x.provinceId===data.provinceId);
  const agents=options.agents.filter(x=>x.provinceId===data.provinceId);
  const selected=targets.find(t=>t.type+':'+t.id===data.targetKey);
  const duplicate=data.items.some((row,i)=>row.productId&&data.items.some((other,j)=>i!==j&&other.productId===row.productId));
  function open(){setData(draft());setError('');setMessage('');setForm(true);}
  function cancel(){if(!busy){setForm(false);setError('');}}
  async function submit(e:FormEvent){
    e.preventDefault();if(pending.current||!selected||optionsLoading||optionsError)return;
    if(isSales&&(!agents.some(a=>a.id===data.agentId)||duplicate))return;
    pending.current=true;setBusy(true);setError('');setMessage('');
    const base={clientRef:data.clientRef,provinceId:data.provinceId,targetType:selected.type,targetId:selected.id,date:data.date,notes:data.notes};
    const payload=isSales?{...base,agentId:data.agentId,currency:'SYP',items:data.items.map(row=>({...row,quantity:Number(row.quantity),bonusQuantity:Number(row.bonusQuantity)}))}:base;
    try{await request(endpoint,payload);setForm(false);setData(draft());setPage(1);setReload(x=>x+1);onSaved();setMessage(isSales?'تم إرسال الطلب للمدير العام':'تم تسجيل الزيارة بنجاح');}
    catch(e:any){setError(e.message||'تعذّر الحفظ، أعد المحاولة');}
    finally{pending.current=false;setBusy(false);}
  }
  const targetName=(row:Row)=>row.pharmacy?.name||row.hospital?.name||'—';
  return <div className="sales-manager-page">
    {error&&<div className="sales-manager-alert error" role="alert">{error}{!form&&<button type="button" onClick={()=>setReload(x=>x+1)}>إعادة المحاولة</button>}</div>}
    {message&&<div className="sales-manager-alert success" role="status">{message}</div>}
    {form?<form className="sales-manager-form" onSubmit={submit}>
      <div className="sales-manager-form-heading">{!isSales&&<small>زيارة ميدانية</small>}<h2>{isSales?'طلب بيع جديد':'تسجيل زيارة'}</h2><p>{isSales?'حدد الجهة والوكيل، ثم أضف الأصناف والعروض.':'سجّل الجهة وتاريخ الزيارة، سواء حصل بيع أم لا.'}</p></div>
      {optionsLoading&&<p role="status">جارٍ تحميل بيانات الجهات والأصناف...</p>}
      {optionsError&&<div role="alert" className="sales-manager-alert error">{optionsError}<button type="button" disabled={busy} onClick={()=>setReload(x=>x+1)}>إعادة التحميل</button></div>}
      <fieldset disabled={busy||optionsLoading||!!optionsError}>
        <div className="sales-manager-grid">
          <label>المحافظة<select aria-label="المحافظة" required value={data.provinceId} onChange={e=>change({provinceId:e.target.value,targetKey:'',agentId:''})}><option value="">اختر المحافظة</option>{options.provinces.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label>الصيدلية أو المشفى<select aria-label="الصيدلية أو المشفى" required disabled={!data.provinceId} value={data.targetKey} onChange={e=>change({targetKey:e.target.value})}><option value="">اختر الجهة</option>{['PHARMACY','HOSPITAL'].map(type=><optgroup key={type} label={type==='PHARMACY'?'الصيدليات':'المشافي'}>{targets.filter(t=>t.type===type).map(t=><option key={t.id} value={type+':'+t.id}>{t.name}</option>)}</optgroup>)}</select></label>
          <label>التاريخ<input required type="date" max={today()} value={data.date} onChange={e=>change({date:e.target.value})}/></label>
          {isSales&&<label>الوكيل المنفّذ<select aria-label="الوكيل المنفّذ" required disabled={!data.provinceId} value={data.agentId} onChange={e=>change({agentId:e.target.value})}><option value="">اختر الوكيل</option>{agents.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select>{data.provinceId&&!agents.length&&<small>لا يوجد وكيل فعّال في المحافظة. اطلب إضافته من مدير الشركة.</small>}</label>}
        </div>
        {isSales&&<div className="sales-manager-items">
          <h3>الأصناف — الأسعار بالليرة السورية</h3>
          {data.items.map((row,i)=><div className="sales-manager-item" key={i}>
            <div className="sales-manager-item-heading"><strong>الصنف {i+1}</strong>{data.items.length>1&&<button type="button" className="sales-manager-outline" onClick={()=>change({items:data.items.filter((_,j)=>i!==j)})}>حذف</button>}</div>
            <div className="sales-manager-item-grid">
              <label>الصنف<select aria-label="الصنف" required value={row.productId} onChange={e=>changeItem(i,{productId:e.target.value})}><option value="">اختر الصنف</option>{options.products.map(p=><option key={p.id} value={p.id} disabled={data.items.some((r,j)=>j!==i&&r.productId===p.id)}>{p.name}</option>)}</select></label>
              <label>الكمية المباعة<input required type="number" min="1" max="1000000" step="1" value={row.quantity} onChange={e=>changeItem(i,{quantity:e.target.value})}/></label>
              <label>سعر الوحدة — ل.س<input required type="number" min=".01" max="9999999999.99" step=".01" value={row.unitPrice} onChange={e=>changeItem(i,{unitPrice:e.target.value})}/></label>
              <label>العرض<select aria-label="العرض" value={row.offerType} onChange={e=>changeItem(i,{offerType:e.target.value,bonusQuantity:'0',discountPercent:'0'})}><option value="NONE">بدون عرض</option><option value="BONUS">بونص</option><option value="DISCOUNT">حسم</option></select></label>
              {row.offerType==='BONUS'&&<label>كمية البونص<input required type="number" min="1" max="1000000" step="1" value={row.bonusQuantity} onChange={e=>changeItem(i,{bonusQuantity:e.target.value})}/></label>}
              {row.offerType==='DISCOUNT'&&<label>نسبة الحسم %<input required type="number" min=".01" max="100" step=".01" value={row.discountPercent} onChange={e=>changeItem(i,{discountPercent:e.target.value})}/></label>}
            </div>
          </div>)}
          <button className="sales-manager-outline sales-manager-add-item" type="button" disabled={data.items.length>=100} onClick={()=>change({items:[...data.items,item()]})}>+ إضافة صنف</button>
        </div>}
        <label>ملاحظة<textarea rows={2} maxLength={2000} value={data.notes} onChange={e=>change({notes:e.target.value})}/></label>
      </fieldset>
      <div className="sales-manager-form-actions"><button type="submit" className="sales-manager-primary" disabled={busy||optionsLoading||!!optionsError||!selected||(isSales&&(!data.agentId||duplicate||data.items.some(r=>!r.productId||!r.unitPrice||!r.quantity)))}>{busy?'جارٍ الحفظ...':isSales?'إرسال للمدير العام':'تسجيل الزيارة'}</button><button type="button" className="sales-manager-outline" disabled={busy} onClick={cancel}>إلغاء</button></div>
    </form>:<>
      <div className="sales-manager-list-heading"><div><h2>{isSales?'طلبات البيع':'سجل الزيارات'}</h2><p>{isSales?'تابع الأصناف والعروض وقرار المدير العام لكل طلب.':'الزيارات المسجلة للصيدليات والمشافي.'}</p></div><button type="button" className="sales-manager-primary" onClick={open}>{isSales?'+ إضافة طلب بيع':'+ إضافة زيارة'}</button></div>
      {isSales&&<p className="sales-manager-info">الموافقة على الطلب لا تعني تنفيذ البيع.</p>}
      {loading?<div className="sales-manager-empty" role="status">جارٍ تحميل السجلات...</div>:list&&!list.items.length?<div className="sales-manager-empty"><strong>{isSales?'لا توجد طلبات بيع':'لا توجد زيارات مسجلة'}</strong><p>{isSales?'ستظهر هنا الطلبات وتفاصيلها وحالة مراجعتها.':'ستظهر هنا الجهات وتواريخ الزيارات بعد تسجيلها.'}</p></div>:list&&<div className="sales-manager-table-wrap"><table><thead><tr><th>الجهة</th><th>المحافظة</th><th>التاريخ</th>{isSales?<><th>الوكيل</th><th>الإجمالي (ل.س)</th><th>الحالة</th><th>التفاصيل</th></>:<th>ملاحظة</th>}</tr></thead><tbody>
        {list.items.map(row=><tr key={row.id}><td>{targetName(row)}</td><td>{row.province?.name||'—'}</td><td>{String(isSales?row.orderDate:row.visitDate).slice(0,10)}</td>{isSales?<><td>{row.agent?.name||'—'}</td><td>{fmt(row.total)}</td><td><span className={'sales-manager-status '+String(row.status).toLowerCase()}>{status[row.status]||row.status}</span></td><td><details><summary>تفاصيل الطلب</summary>{(row.items||[]).map((r:Row)=><p key={r.id}>{r.productName} — {r.quantity} × {fmt(r.unitPrice)} ل.س{r.offerType==='BONUS'?' • بونص '+r.bonusQuantity:r.offerType==='DISCOUNT'?' • حسم '+r.discountPercent+'%':''}</p>)}{row.notes&&<p>{row.notes}</p>}{row.reviewNote&&<p>قرار المدير: {row.reviewNote}</p>}</details></td></>:<td>{row.notes||'—'}</td>}</tr>)}
      </tbody></table></div>}
      {list&&<div className="sales-manager-pagination"><button type="button" className="sales-manager-outline" disabled={loading||page===1} onClick={()=>setPage(p=>p-1)}>السابق</button><span>صفحة {page} — {list.total} سجل</span><button type="button" className="sales-manager-outline" disabled={loading||page*30>=list.total} onClick={()=>setPage(p=>p+1)}>التالي</button></div>}
    </>}
  </div>;
}
