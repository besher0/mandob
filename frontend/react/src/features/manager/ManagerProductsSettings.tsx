import React,{useState} from 'react';
import {Notice,Empty,TextInput,Form} from '../../components/FormPrimitives';
import type {Any} from '../../lib/legacyTypes';
import {patch} from '../../lib/appData';
import {val} from '../../lib/formValues';
import {useData} from '../../lib/dataHooks';
import {ManagerLegacyHead} from './ManagerUi';
import {SampleStockPanel} from '../products/Products';

function LegacyManagerProductsPage({refresh,done}:Any){
  return <div className="manager-legacy-page">
    <ManagerLegacyHead title="الأصناف والعينات"/>
    <SampleStockPanel role="TEAM_MANAGER" refresh={refresh} done={done}/>
  </div>;
}

function LegacyManagerSettingsPage({refresh,user,done}:Any){
  const {data:teams,error:teamsError}=useData('/teams',refresh);
  const team=(teams||[]).find((item:Any)=>item.id===user.teamId);
  const [busy,setBusy]=useState(false);
  const [saveError,setSaveError]=useState(''),[saved,setSaved]=useState(false);
  async function saveInstructions(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();if(busy||!team)return;
    setBusy(true);setSaveError('');setSaved(false);
    try{
      const fd=new FormData(e.currentTarget);
      await patch('/teams/'+encodeURIComponent(team.id)+'/instructions',{
        managerInstructions:val(fd,'managerInstructions')||null});
      setSaved(true);done();
    }catch(err:Any){setSaveError(err.message||'تعذر حفظ تعليمات المدير');}
    finally{setBusy(false);}
  }
  const {data,error}=useData('/settings',refresh);
  const dayNames=['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
  return <div className="manager-legacy-page">
    <ManagerLegacyHead title="الإعدادات" subtitle="إعدادات الفريق والصلاحيات والتنبيهات"/>
    <nav className="manager-settings-quick-nav" aria-label="أقسام إعدادات الفريق">
      {[
        ['cycle','السايكل'],['days','أيام العمل'],['leave','الإجازات'],
        ['team','الفريق'],['alerts','التنبيهات'],['permissions','الصلاحيات'],
        ['profile','المدير'],['instructions','التعليمات']
      ].filter(([key])=>key!=='instructions'||Boolean(team)).map(([key,label])=>
        <button className="btn secondary" key={key} type="button"
          onClick={()=>document.getElementById('manager-settings-'+key)?.scrollIntoView({
            behavior:'smooth',block:'start'})}>{label}</button>)}
    </nav>
    <div className="notice">أنت مدير فريق. تظهر لك إعدادات السايكل الحالية للقراءة؛
      تعديلها يبقى من صلاحيات مدير الشركة.</div>
    {error&&<Notice kind="error">{error}</Notice>}
    {!data&&!error?<Empty text="جارٍ تحميل الإعدادات..."/>:data&&
      <div className="settings-grid manager-settings-grid">
        <div id="manager-settings-cycle" className="card section"><h3>إعدادات السايكل</h3>
          <p className="muted">مدة السايكل وعدد الزيارات المطلوبة لكل تصنيف.</p>
          <label>بداية السايكل</label><input className="input" value={data.cycleStart?.slice(0,10)||''} readOnly/>
          <label>نهاية السايكل</label><input className="input" value={data.cycleEnd?.slice(0,10)||''} readOnly/>
          <label>عدد زيارات أطباء A</label><input className="input" value={data.frequencyA} readOnly/>
          <label>عدد زيارات أطباء B</label><input className="input" value={data.frequencyB} readOnly/>
          <label>عدد زيارات أطباء C</label><input className="input" value={data.frequencyC} readOnly/>
        </div>
        <div id="manager-settings-leave" className="card section"><h3>إعدادات الإجازات</h3>
          <p className="muted">الرصيد الافتراضي تحدده إدارة الشركة.</p>
          <div className="manager-setting-value"><span>الرصيد السنوي الافتراضي</span>
            <strong>{data.annualLeaveBalance} يوم</strong></div>
          <small className="muted">لتعديل رصيد مندوب محدد، افتح «الفريق» ثم «تفاصيل المندوب».</small>
        </div>
        <div id="manager-settings-team" className="card section"><h3>بيانات الفريق</h3>
          <p className="muted">اسم فريقك الحالي. إدارة الفرق الأخرى من صلاحية مدير الشركة.</p>
          {team?<Form key={team.id+String(refresh)} onSave={async(fd:FormData)=>{
            await patch('/manager/team',{name:val(fd,'name')});done();
          }}><TextInput name="name" label="اسم الفريق" defaultValue={team.name}/>
          </Form>:<Empty text="لا يوجد فريق مرتبط بحسابك"/>}
        </div>
        <div id="manager-settings-days" className="card section"><h3>أيام العمل</h3>
          <p className="muted">أيام العمل المعتمدة خلال السايكل الحالي.</p>
          <div className="manager-settings-days">{dayNames.map((day,index)=>
            <label key={day} className="manager-setting-day">
              <input type="checkbox" disabled
                checked={(data.workingDays||[]).includes(index)}/>{day}
            </label>)}</div>
          <small className="muted">تعديل أيام العمل يتم من مدير الشركة.</small>
        </div>
        {teamsError&&<Notice kind="error">{teamsError}</Notice>}
        {saveError&&<Notice kind="error">{saveError}</Notice>}
        {saved&&<Notice kind="success">تم حفظ تعليمات المندوبين بنجاح</Notice>}
        <div id="manager-settings-alerts" className="card section"><h3>التنبيهات</h3>
          <p className="muted">هذه الخيارات كانت ظاهرة في التصميم القديم دون نظام
            تنبيهات آلية بالخادم. حالياً الجرس يفتح الطلبات المعلقة، ولم نفعل
            إشعارات بريدية أو تنبيهات دورية غير موجودة.</p>
          {['تأخر مندوب عن الخطة','رفع تقرير جديد','زيارة متأخرة لطبيب A',
            'ملخص يومي عبر البريد الإلكتروني'].map((label,index)=>
            <label key={label} className="manager-setting-day">
              <input type="checkbox" disabled checked={index<3}/>{label}
            </label>)}
        </div>
        <div id="manager-settings-permissions" className="card section"><h3>الصلاحيات</h3>
          <div className="manager-setting-value"><span>إضافة أطباء وصيدليات ومشافي</span>
            <strong>مسموح ضمن مناطق الفريق فقط</strong></div>
          <div className="manager-setting-value"><span>تعديل توزيع المناطق والمندوبين</span>
            <strong>مسموح ضمن الفريق</strong></div>
          <div className="manager-setting-value"><span>تعديل فرق أخرى وسايكل الشركة</span>
            <strong>مدير الشركة فقط</strong></div>
        </div>
        <div id="manager-settings-profile" className="card section"><h3>بيانات المدير</h3>
          <div className="manager-setting-value"><span>الاسم</span>
            <strong>{user.name}</strong></div>
          <div className="manager-setting-value"><span>اسم المستخدم</span>
            <strong>{user.username}</strong></div>
          <small className="muted">البريد ورقم الهاتف غير مسجلين حالياً في حسابات النظام الجديد،
            لذلك لا نعرض بيانات الاتصال التجريبية القديمة.</small>
        </div>
        {team&&<div id="manager-settings-instructions" className="card section">
          <h3>تعليمات المدير للمندوبين</h3>
          <p className="muted">تظهر لمندوبي فريقك في صفحة «الخطة والأصناف»،
            وتبقى تعليمات الشركة هي الافتراضية إذا تركت النص فارغاً.</p>
          <form key={team.id+String(refresh)} onSubmit={saveInstructions}>
            <label className="field">تعليمات هذا الفريق
              <textarea name="managerInstructions" maxLength={1000} rows={5}
                defaultValue={team.managerInstructions||''}
                placeholder="مثال: التركيز على اختصاصات ومناطق محددة هذا الأسبوع"/>
            </label>
            <button type="submit" className="btn primary" disabled={busy}>
              {busy?'جارٍ الحفظ...':'حفظ تعليمات الفريق'}
            </button>
          </form>
        </div>}
      </div>}
  </div>;
}

export {LegacyManagerProductsPage,LegacyManagerSettingsPage};
