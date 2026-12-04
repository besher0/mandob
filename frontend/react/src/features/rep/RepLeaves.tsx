import React,{useState} from 'react';
import {Notice,Empty} from '../../components/FormPrimitives';
import type {LeaveHistoryRow,LeaveBalance} from '../../types/records';
import {api,post} from '../../lib/appData';
import {val} from '../../lib/formValues';
import {useData} from '../../lib/dataHooks';
import {RepAccountHeader} from './RepAccountHeader';

const LEAVE_ATTACHMENT_MAX_BYTES=2*1024*1024;
async function encodeLeaveAttachment(file:File){
  if(file.size===0||file.size>LEAVE_ATTACHMENT_MAX_BYTES)
    throw Error('حجم المرفق يجب أن يكون بين 1 بايت و2 ميغابايت');
  if(!['application/pdf','image/jpeg','image/png'].includes(file.type)||
     !/\.(pdf|jpe?g|png)$/i.test(file.name))
    throw Error('اختر ملف PDF أو JPG أو PNG');
  const result=await new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result||''));
    reader.onerror=()=>reject(Error('تعذر قراءة المرفق'));
    reader.readAsDataURL(file);
  });
  return {fileName:file.name,mimeType:file.type,base64:result.split(',')[1]||''};
}
function RepLeaves({refresh,onSaved,navigate}:{refresh:number;onSaved:()=>void;navigate:(key:string)=>void}){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [success,setSuccess]=useState('');
  const [version,setVersion]=useState(0);
  const {data:leaves,error:listError}=useData<LeaveHistoryRow[]>('/leaves?limit=100&offset=0',
    String(refresh)+':'+version);
  const {data:balance,error:balanceError}=useData<LeaveBalance>('/rep-leave-balance',
    String(refresh)+':'+version);
  async function submit(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(busy)return;
    const form=e.currentTarget;
    const fd=new FormData(form);
    const fromDate=val(fd,'fromDate'),toDate=val(fd,'toDate');
    if(!fromDate||!toDate||fromDate>toDate){
      setError('تاريخ النهاية يجب أن يكون بعد تاريخ البداية');return;
    }
    setBusy(true);setError('');setSuccess('');
    try{
      const attachmentFile=fd.get('attachment');
      const attachment=attachmentFile instanceof File&&attachmentFile.size?
        await encodeLeaveAttachment(attachmentFile):undefined;
      await post('/leaves',{type:val(fd,'type'),fromDate,toDate,
        reason:val(fd,'reason'),...(attachment?{attachment}:{})});
      form.reset();
      setSuccess('تم إرسال طلب الإجازة للمدير');
      setVersion(v=>v+1);
      onSaved();
    }catch(err:unknown){setError(err instanceof Error&&err.message?err.message:'تعذر إرسال طلب الإجازة');}
    finally{setBusy(false);}
  }
  const statuses:Record<string,string>={PENDING:'قيد المراجعة',
    APPROVED:'مقبولة',REJECTED:'مرفوضة'};
  return <div className="rep-home rep-legacy-leave-page">
    <RepAccountHeader title="طلب إجازة" onBack={()=>navigate('profile')}
      backLabel="الرجوع إلى حسابي"/>
    <form className="rep-legacy-soft-panel" onSubmit={submit}>
      <label>نوع الإجازة
        <select name="type" required>
          {['سنوية','مرضية','إسعافية','بدون أجر'].map(value=>
            <option key={value} value={value}>{value}</option>)}
        </select>
      </label>
      <div className="rep-report-dates">
        <label>من تاريخ<input type="date" name="fromDate" required/></label>
        <label>إلى تاريخ<input type="date" name="toDate" required/></label>
      </div>
      <label>السبب أو الملاحظة
        <textarea name="reason" rows={4} placeholder="اكتب ملاحظة مختصرة للمدير"/>
      </label>
      <label className="rep-legacy-attachment-field">مرفق اختياري
        <input type="file" name="attachment" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"/>
        <small>PDF أو JPG أو PNG • الحجم الأقصى 2 ميغابايت • يظهر للمدير المخوّل فقط.</small>
      </label>
      <div className="rep-legacy-leave-balance">
        <span>رصيد الإجازة السنوية</span>
        <strong>{balance?balance.remaining+' أيام متبقية':balanceError?
          'تعذر حساب الرصيد':'جارٍ الحساب...'}</strong>
      </div>
      {balance&&<small className="rep-legacy-leave-balance-detail">
        الرصيد السنوي {balance.annual} يوم • المستخدم {balance.used} يوم عمل خلال {balance.year}
      </small>}
      {balanceError&&<Notice kind="error">{balanceError}</Notice>}
      <button type="submit" className="btn primary" disabled={busy}>
        {busy?'جارٍ إرسال الطلب...':'إرسال الطلب للمدير'}
      </button>
      {error&&<Notice kind="error">{error}</Notice>}
      {success&&<Notice kind="success">{success}</Notice>}
    </form>
    <div className="rep-legacy-section-title"><h3>طلباتي السابقة</h3></div>
    {listError&&<Notice kind="error">{listError}</Notice>}
    {!leaves&&!listError&&<Empty text="جارٍ تحميل الإجازات..."/>}
    {leaves&&!leaves.length&&<Empty text="لم تقدم طلب إجازة بعد"/>}
    {(leaves||[]).map((leave)=><div className="rep-legacy-activity-card" key={leave.id}>
      <div className="rep-legacy-activity-head">
        <div><strong>إجازة {leave.type}</strong>
          <small>{String(leave.fromDate).slice(0,10)} — {String(leave.toDate).slice(0,10)}</small></div>
        <span className={'rep-legacy-leave-badge '+leave.status}>
          {statuses[leave.status]||leave.status}</span>
      </div>
      {leave.reason&&<small>{leave.reason}</small>}
      {leave.attachment&&<a className="rep-legacy-attachment-link"
        href={'/api/leaves/'+encodeURIComponent(leave.id)+'/attachment'}>
        📎 {leave.attachment.fileName} • عرض المرفق
      </a>}
    </div>)}
    {leaves?.length===100&&<p className="muted">تُعرض أحدث 100 طلب إجازة.</p>}
  </div>;
}

export {RepLeaves};
