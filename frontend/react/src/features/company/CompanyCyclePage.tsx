import React,{useState} from 'react';
import {Notice,Empty} from '../../components/FormPrimitives';
import type {Any} from '../../lib/legacyTypes';
import {patch} from '../../lib/appData';
import {val} from '../../lib/formValues';
import {useData} from '../../lib/dataHooks';
import {CompanyLegacyHead} from './CompanyUi';
import {CompanyModal} from './CompanyModal';
import {DoctorGoalEditor} from '../analytics/Frequency';

function CompanyCyclePage({refresh,done}:Any){
  const {data,error}=useData('/settings',refresh);
  const [busy,setBusy]=useState(false),[saveError,setSaveError]=useState(''),[saved,setSaved]=useState(false);
  const [goalsOpen,setGoalsOpen]=useState(false);
  const [cycleOffset,setCycleOffset]=useState(0);
  const {data:cycleHistory,error:historyError}=useData(
    '/company/cycles?limit=20&offset='+cycleOffset,refresh);
  const formId='company-cycle-form';
  async function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();if(busy)return;setBusy(true);setSaveError('');setSaved(false);
    try{
      const fd=new FormData(event.currentTarget),workingDays=fd.getAll('workingDays').map(Number);
      const cycleStart=val(fd,'cycleStart'),cycleEnd=val(fd,'cycleEnd');
      for(const grade of ['A','B','C']){
        const visits=Number(val(fd,'frequency'+grade));
        if(!Number.isInteger(visits)||visits<1||visits>30)
          throw Error('عدد زيارات التصنيف '+grade+' يجب أن يكون بين 1 و30.');
      }
      if(cycleStart&&cycleEnd&&cycleStart>cycleEnd)
        throw Error('تاريخ بداية السايكل يجب أن يكون قبل تاريخ النهاية.');
      if(!workingDays.length)throw Error('حدّد يوم عمل واحداً على الأقل');
      await patch('/settings',{
        cycleStart:cycleStart||null,cycleEnd:cycleEnd||null,
        frequencyA:Number(val(fd,'frequencyA')),frequencyB:Number(val(fd,'frequencyB')),
        frequencyC:Number(val(fd,'frequencyC')),workingDays
      });
      setSaved(true);done();
    }catch(e:Any){setSaveError(e.message||'تعذر حفظ السايكل');}
    finally{setBusy(false);}
  }
  return <div className="company-settings-page company-cycle-page company-settings-legacy">
    <CompanyLegacyHead title="السايكل"
      actions={<a className="primary-button company-cycle-edit-link" href="#company-cycle-editor" onClick={()=>document.getElementById('company-cycle-editor')?.setAttribute('open','')}>
        تعديل إعدادات السايكل</a>}/>
    {error&&<Notice kind="error">{error}</Notice>}
    {saveError&&<Notice kind="error">{saveError}</Notice>}
    {saved&&<Notice kind="success">تم حفظ إعدادات السايكل</Notice>}
    <section className="company-cycle-overview company-v2-cycle-list"
      aria-labelledby="company-cycle-overview-title">
      <div className="section-heading"><div>
        <h3 id="company-cycle-overview-title">السايكلات</h3>
        
      </div></div>
      {historyError&&<Notice kind="error">{historyError}</Notice>}
      {!cycleHistory&&!historyError?<Empty text="جارٍ تحميل السايكلات..."/>:
        cycleHistory?.items?.length?
          <div className="table-wrap"><table className="v2-table company-cycle-overview-table">
            <thead><tr><th>الاسم</th><th>البداية</th><th>النهاية</th><th>الحالة</th></tr></thead>
            <tbody>{cycleHistory.items.map((row:Any)=><tr key={row.id||'configured-current'}>
              <td><strong>{row.name}</strong></td>
              <td><bdi>{row.startDate}</bdi></td>
              <td><bdi>{row.endDate}</bdi></td>
              <td><span className={'company-cycle-status'+(row.current?' active':'')}>{row.status}</span></td>
            </tr>)}</tbody>
          </table></div>:
          !historyError&&<Empty text="ما في سايكلات محفوظة حتى الآن"/>}
      {cycleHistory&&<div className="company-cycles-pagination">
        <button type="button" className="btn secondary" disabled={cycleOffset===0}
          onClick={()=>setCycleOffset(n=>Math.max(0,n-20))}>الأحدث</button>
        <span>الصفحة {Math.floor(cycleOffset/20)+1}</span>
        <button type="button" className="btn secondary" disabled={!cycleHistory.hasMore}
          onClick={()=>setCycleOffset(n=>n+20)}>الأقدم</button>
      </div>}
      <p className="company-parity-hint">السايكلات السابقة من السجل الحقيقي، والدورة الحالية
        من إعدادات الشركة عند عدم تسجيلها بعد في السجل. لا يتم إنشاء دورات افتراضية.</p>
    </section>
    {data&&<details id="company-cycle-editor" className="company-v2-cycle-editor">
      <summary>إعداد السايكل</summary>
      <div className="company-v2-cycle-editor-body">
    {data&&<nav className="company-cycle-quick-nav" aria-label="أقسام السايكل">
      <a href="#company-cycle-period">فترة السايكل</a>
      <a href="#company-cycle-frequency">تكرار الزيارات</a>
      <a href="#company-cycle-working-days">أيام العمل</a>
    </nav>}
    {data&&<form id={formId} className="settings-layout" onSubmit={submit}>
      <section className="settings-card" id="company-cycle-period"><div className="settings-card-heading"><div className="settings-icon">↻</div>
        <div><h3>دورة العمل</h3><p>تحديد فترة السايكل الحالية للشركة</p></div></div>
        <div className="settings-fields two-columns">
          <label className="settings-field"><span>بداية السايكل</span>
            <input name="cycleStart" type="date" defaultValue={data.cycleStart?.slice(0,10)||''}/></label>
          <label className="settings-field"><span>نهاية السايكل</span>
            <input name="cycleEnd" type="date" defaultValue={data.cycleEnd?.slice(0,10)||''}/></label>
        </div>
      </section>
      <section className="settings-card" id="company-cycle-frequency"><div className="settings-card-heading"><div className="settings-icon">◎</div>
        <div><h3>تكرار الزيارات</h3><p>عدد الزيارات المطلوبة لكل تصنيف طبيب خلال السايكل</p></div></div>
        <div className="frequency-settings">{['A','B','C'].map(grade=>
          <div className="frequency-item" key={grade}><div className={'frequency-grade grade-'+grade.toLowerCase()}>{grade}</div>
            <div className="frequency-info"><strong>Class {grade}</strong><span>{
              grade==='A'?'الأطباء الأعلى أولوية':grade==='B'?'الأطباء متوسطي الأولوية':'الأطباء الأقل أولوية'
            }</span></div>
            <div className="frequency-input cycle-frequency-stepper">
              <input aria-label={'تكرار زيارات '+grade} name={'frequency'+grade} type="number" min="1" max="30" step="1"
                required defaultValue={data['frequency'+grade]}/>
              <div className="cycle-frequency-arrows">
                <button type="button" aria-label={'زيادة تكرار '+grade} onClick={event=>{
                  const input=event.currentTarget.parentElement?.parentElement?.querySelector('input');
                  if(input)input.value=String(Math.min(30,Math.max(1,(Number(input.value)||0)+1)));
                }}>▴</button>
                <button type="button" aria-label={'تقليل تكرار '+grade} onClick={event=>{
                  const input=event.currentTarget.parentElement?.parentElement?.querySelector('input');
                  if(input)input.value=String(Math.min(30,Math.max(1,(Number(input.value)||1)-1)));
                }}>▾</button>
              </div>
              <span>زيارة</span>
            </div>
          </div>)}</div>
        <div className="settings-note">تطبّق هذه الأهداف على جميع فرق ومندوبي الشركة.
          ويمكن تخصيص هدف لفريق أو مندوب من قسم تخصيص أهداف الأطباء.</div>
        <button className="outline-button company-goals-button" type="button" onClick={()=>setGoalsOpen(true)}>
          تخصيص أهداف الأطباء</button>
      </section>

      <section className="settings-card"><div className="settings-card-heading">
        <div className="settings-icon">☷</div>
        <div><h3>أيام العمل</h3><p>تحديد الأيام المعتمدة لحساب أهداف العمل</p></div></div>
        <div className="company-working-days" id="company-cycle-working-days"><span>أيام العمل المعتمدة</span><div>
          {[
            ['0','الأحد'],['1','الإثنين'],['2','الثلاثاء'],['3','الأربعاء'],
            ['4','الخميس'],['5','الجمعة'],['6','السبت']
          ].map(([id,name])=><label key={id}><input type="checkbox" name="workingDays" value={id}
            defaultChecked={(data.workingDays||[]).includes(Number(id))}/><span>{name}</span></label>)}</div></div>
      </section>
      <div className="company-v2-cycle-actions">
        <button className="primary-button" type="submit" disabled={busy||!data}>
          {busy?'جارٍ الحفظ...':'حفظ السايكل'}</button>
      </div>
    </form>}
      </div>
    </details>}
    <CompanyModal open={goalsOpen} title="تخصيص أهداف الأطباء"
 onClose={()=>setGoalsOpen(false)} wide>
      <div className="company-embedded-v2"><DoctorGoalEditor refresh={refresh} done={done}/></div>
    </CompanyModal>
  </div>;
}

// V2-style specialty and product directory embedded in Company Settings.

export {CompanyCyclePage};
