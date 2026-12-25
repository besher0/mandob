import {useState} from 'react';
import {useData} from '../../lib/dataHooks';
import {api,post,patch} from '../../lib/appData';
import {Notice} from '../../components/FormPrimitives';
import type {Any} from '../../lib/legacyTypes';
export function ProductManagerPage({section,refresh,done}:Any){
 const inbox=section==='inbox';
 const {data,error}=useData('/product-manager/'+(inbox?'inbox':'notes'),refresh);
 const {data:targets}=useData(inbox?null:'/product-manager/targets',refresh);
 const [type,setType]=useState('ALL'),[target,setTarget]=useState(''),[body,setBody]=useState(''),[id,setId]=useState(''),[busy,setBusy]=useState(false),[failure,setFailure]=useState('');
 const reset=()=>{setId('');setType('ALL');setTarget('');setBody('');};
 const save=async()=>{setBusy(true);setFailure('');try{const payload={targetType:type,targetId:type==='ALL'?null:target,body};if(id)await patch('/product-manager/notes/'+id,payload);else await post('/product-manager/notes',payload);reset();done();}catch(e){setFailure(String(e));}finally{setBusy(false);}};
 const remove=async(noteId:string)=>{if(!confirm('حذف الملاحظة؟'))return;setBusy(true);try{await api('/product-manager/notes/'+noteId,{method:'DELETE'});reset();done();}catch(e){setFailure(String(e));}finally{setBusy(false);}};
 return <div className="dashboard-card"><h2>{inbox?'ملاحظات المندوبين':'إرسال الملاحظات'}</h2>
 {(error||failure)&&<Notice kind="error">{error||failure}</Notice>}
 {!inbox&&<form className="form" onSubmit={e=>{e.preventDefault();void save();}}>
 <label className="field">المستلم<select value={type} onChange={e=>{setType(e.target.value);setTarget('');}}><option value="ALL">جميع المندوبين</option><option value="TEAM">فريق</option><option value="REP">مندوب</option></select></label>
 {type!=='ALL'&&<label className="field">اختيار المستلم<select required value={target} onChange={e=>setTarget(e.target.value)}><option value="">اختر</option>{(type==='TEAM'?targets?.teams:targets?.reps)?.map((t:Any)=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
 <label className="field">الملاحظة<textarea required maxLength={2000} rows={4} value={body} onChange={e=>setBody(e.target.value)}/></label>
 <button className="btn primary" disabled={busy||!body.trim()||(type!=='ALL'&&!target)}>{id?'حفظ التعديل':'إرسال'}</button>{id&&<button type="button" onClick={reset}>إلغاء</button>}</form>}
 {(data||[]).map((n:Any)=><div className="dashboard-card" key={n.id}><strong>{inbox?n.authorName:n.targetType==='ALL'?'جميع المندوبين':(n.targetType==='TEAM'?targets?.teams:targets?.reps)?.find((t:Any)=>t.id===n.targetId)?.name||'مستلم سابق'}</strong><p style={{whiteSpace:'pre-wrap'}}>{n.body}</p><small>{new Date(n.createdAt).toLocaleString('ar')}</small>{!inbox&&<div><button disabled={busy} onClick={()=>{setId(n.id);setType(n.targetType);setTarget(n.targetId||'');setBody(n.body);}}>تعديل</button><button disabled={busy} onClick={()=>void remove(n.id)}>حذف</button></div>}</div>)}
 </div>;
}
