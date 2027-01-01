import {useRef,useState} from 'react';
import {useData} from '../../lib/dataHooks';
import {api,post,patch} from '../../lib/appData';
import {Empty,Notice} from '../../components/FormPrimitives';
import {ThemeIcon} from '../../ManagerDashboardThemeIcon';
import './product-notes.css';

type Recipient={id:string;name:string};
type Targets={teams:Recipient[];reps:Recipient[]};
type TargetType='ALL'|'TEAM'|'REP';
type Note={id:string;body:string;createdAt:string;authorName?:string;
  targetType:TargetType;targetId:string|null;reply?:{body:string;updatedAt:string}|null};
type Props={section:string;refresh:number;done:()=>void};
const emptyDraft={id:'',targetType:'ALL' as TargetType,targetId:'',body:''};
const dateFormat=new Intl.DateTimeFormat('ar-SY',{dateStyle:'medium',timeStyle:'short'});

export function ProductManagerPage({section,refresh,done}:Props){
  const inbox=section==='inbox';
  const {data,error}=useData<Note[]>('/product-manager/'+(inbox?'inbox':'notes'),refresh);
  const {data:targets,error:targetError}=useData<Targets>(inbox?null:'/product-manager/targets',refresh);
  const [draft,setDraft]=useState(emptyDraft);
  const [replyId,setReplyId]=useState('');
  const [replyBody,setReplyBody]=useState('');
  const [busy,setBusy]=useState(false);
  const [failure,setFailure]=useState('');
  const [message,setMessage]=useState('');
  const bodyField=useRef<HTMLTextAreaElement>(null);
  const {id,targetType,targetId,body}=draft;
  const recipients=targetType==='TEAM'?targets?.teams:targets?.reps;
  const canSave=body.trim()&&(targetType==='ALL'||recipients?.some(row=>row.id===targetId));

  function recipient(note:Note){
    if(inbox)return note.authorName||'مندوب';
    if(note.targetType==='ALL')return 'جميع المندوبين';
    const list=note.targetType==='TEAM'?targets?.teams:targets?.reps;
    return list?.find(row=>row.id===note.targetId)?.name||(!targets?'—':'مستلم سابق');
  }
  function edit(note:Note){
    setFailure('');setMessage('');
    setDraft({id:note.id,targetType:note.targetType,targetId:note.targetId||'',body:note.body});
    bodyField.current?.focus();
    bodyField.current?.scrollIntoView({block:'center'});
  }
  async function mutate(action:()=>Promise<unknown>,success:string,reset:boolean){
    if(busy)return;
    setBusy(true);setFailure('');setMessage('');
    try{
      await action();
      if(reset)setDraft(emptyDraft);
      setMessage(success);done();
    }catch(err){setFailure(err instanceof Error?err.message:'تعذّر حفظ التغييرات');}
    finally{setBusy(false);}
  }
  function save(){
    if(!canSave)return;
    const payload={targetType,targetId:targetType==='ALL'?null:targetId,body:body.trim()};
    void mutate(()=>id?patch('/product-manager/notes/'+id,payload):post('/product-manager/notes',payload),
      id?'تم تعديل الملاحظة':'تم إرسال الملاحظة',true);
  }
  function saveReply(noteId:string){
    if(!replyBody.trim())return;
    void mutate(async()=>{
      await api('/product-manager/inbox/'+noteId+'/reply',{method:'PUT',body:JSON.stringify({body:replyBody.trim()})});
      setReplyId('');setReplyBody('');
    },'تم إرسال الرد للمندوب',false);
  }
  function remove(noteId:string){
    if(!window.confirm('حذف الملاحظة؟'))return;
    void mutate(()=>api('/product-manager/notes/'+noteId,{method:'DELETE'}),'تم حذف الملاحظة',id===noteId);
  }

  return <div className={'product-notes'+(inbox?' notes-inbox':'')}>
    {(error||failure||targetError)&&<Notice kind="error">{error||failure||targetError}</Notice>}
    {message&&<Notice kind="success">{message}</Notice>}
    {!inbox&&<form className="notes-composer" onSubmit={event=>{event.preventDefault();save()}}>
      <h2><ThemeIcon name={id?'edit':'send'} size={21}/>{id?'تعديل الملاحظة':'ملاحظة جديدة'}</h2>
      <label>المستلم
        <select disabled={busy} value={targetType} onChange={event=>
          setDraft({...draft,targetType:event.target.value as TargetType,targetId:''})}>
          <option value="ALL">جميع المندوبين</option>
          <option value="TEAM">فريق</option>
          <option value="REP">مندوب</option>
        </select>
      </label>
      {targetType!=='ALL'&&<label>{targetType==='TEAM'?'اختر الفريق':'اختر المندوب'}
        <select required disabled={busy||!targets} value={targetId}
          onChange={event=>setDraft({...draft,targetId:event.target.value})}>
          <option value="">{!targets?'جارٍ التحميل...':recipients?.length?'اختر المستلم':'لا يوجد مستلمون'}</option>
          {recipients?.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
        </select>
      </label>}
      <label>الملاحظة
        <textarea ref={bodyField} required maxLength={2000} rows={6} disabled={busy}
          placeholder="اكتب الملاحظة هنا…" value={body} onChange={event=>setDraft({...draft,body:event.target.value})}/>
        <small dir="ltr">{body.length} / 2000</small>
      </label>
      <div className="note-actions">
        <button className="btn primary" type="submit" disabled={busy||!canSave}>
          <ThemeIcon name={id?'edit':'send'} size={18}/>{id?'حفظ التعديل':'إرسال الملاحظة'}
        </button>
        {id&&<button type="button" disabled={busy} onClick={()=>{setDraft(emptyDraft);setFailure('')}}>إلغاء</button>}
      </div>
    </form>}
    <section className="notes-list">
      <h2><ThemeIcon name={inbox?'inbox':'reports'} size={22}/>
        {inbox?'الوارد من المندوبين':'الملاحظات المرسلة'}
        {data&&<span>{data.length}</span>}
      </h2>
      {!data&&!error&&<Empty text="جارٍ تحميل الملاحظات..."/>}
      {data?.length===0&&<Empty text={inbox?'لا توجد ملاحظات واردة':'لم ترسل أي ملاحظات بعد'}/>}
      {data?.map(note=><article key={note.id} className={'note-item'+(id===note.id?' editing':'')}>
        <header>
          <span className="note-avatar"><ThemeIcon name={inbox||note.targetType==='REP'?'account':
            note.targetType==='TEAM'?'teams':'team'} size={21}/></span>
          <div><strong>{recipient(note)}</strong>
            <time dateTime={note.createdAt}>{dateFormat.format(new Date(note.createdAt))}</time></div>
        </header>
        <p dir="auto">{note.body}</p>
        {inbox&&<>
          {note.reply&&<div className="rep-legacy-company-note"><strong>رد مدير المنتج</strong>
            <p dir="auto">{note.reply.body}</p></div>}
          {replyId===note.id?<form className="notes-composer" onSubmit={e=>{e.preventDefault();saveReply(note.id)}}>
            <label>الرد على المندوب<textarea required maxLength={2000} rows={4} value={replyBody}
              onChange={e=>setReplyBody(e.target.value)}/></label>
            <div className="note-actions"><button className="btn primary" disabled={busy||!replyBody.trim()} type="submit">إرسال الرد</button>
              <button type="button" disabled={busy} onClick={()=>setReplyId('')}>إلغاء</button></div>
          </form>:<div className="note-actions"><button type="button" disabled={busy} onClick={()=>{
            setReplyId(note.id);setReplyBody(note.reply?.body||'');setMessage('');setFailure('');
          }}>{note.reply?'تعديل الرد':'رد على المندوب'}</button></div>}
        </>}
        {!inbox&&<div className="note-actions">
          <button type="button" disabled={busy} onClick={()=>edit(note)}><ThemeIcon name="edit" size={17}/>تعديل</button>
          <button type="button" className="note-delete" disabled={busy} onClick={()=>remove(note.id)}>
            <ThemeIcon name="trash" size={17}/>حذف</button>
        </div>}
      </article>)}
    </section>
  </div>;
}
