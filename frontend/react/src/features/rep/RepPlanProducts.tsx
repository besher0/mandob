import {Notice,Empty} from '../../components/FormPrimitives';
import type {Any} from '../../lib/legacyTypes';
import {today} from '../../lib/formValues';
import {useData} from '../../lib/dataHooks';

function RepPlanProducts({refresh,user,navigate}:Any){
  const {data:replies,error:replyError}=useData('/rep/product-manager-replies',refresh);
  const {data:pmNotes,error:pmError}=useData('/rep/product-manager-notes',refresh);
  const {data:plan,error:planError}=useData('/rep-plan',refresh);
  const {data:workspace,error:workspaceError}=useData('/rep-workspace-summary',refresh);
  const {data:settings,error:settingsError}=useData('/settings',refresh);
  const {data:weekly,error:weeklyError}=useData(
    '/weekly-visits-count?repId='+encodeURIComponent(user.id)+'&onDate='+today(),refresh);
  const cycleEnd=String(settings?.cycleEnd||'').slice(0,10);
  const remainingDays=cycleEnd&&Number.isFinite(Date.parse(cycleEnd+'T00:00:00Z'))?
    Math.max(0,Math.floor((Date.parse(cycleEnd+'T00:00:00Z')-
      Date.parse(today()+'T00:00:00Z'))/86400000)+1):null;
  const coverage=workspace?.doctors?.coverage;
  const workingDayCount=Array.isArray(settings?.workingDays)?
    new Set(settings.workingDays).size:null;
  const weeklyTarget=plan&&workingDayCount!==null?
    Number(plan.dailyTarget)*workingDayCount:null;
  const weeklyDone=weekly?.count??null;
  const gradeATotal=Number(workspace?.doctors?.gradeA||0);
  const gradeAVisited=gradeATotal-Number(workspace?.doctors?.unvisitedA||0);
  const gradeACoverage=gradeATotal?Math.round(gradeAVisited/gradeATotal*100):0;
  const targetACoverage=Number(plan?.targetACoverage??80);
  const priorityLabels:Record<string,string>={
    PRIMARY:'أولوية أولى',SECONDARY:'أولوية ثانية',SUPPORT:'داعم'};
  return <div className="rep-home rep-plan-legacy-page">
    <div className="rep-legacy-page-head">
      <h2>الخطة</h2>
      <button type="button" className="rep-legacy-back"
        onClick={()=>navigate('dashboard')}>← الرجوع للرئيسية</button>
    </div>
    <div className="rep-hero rep-plan-cycle-hero">
      <p>السايكل الحالي</p>
      <h2>{settings?.cycleStart&&settings?.cycleEnd?
        String(settings.cycleStart).slice(0,10)+' — '+cycleEnd:'جارٍ تحميل الدورة...'}</h2>
      <div className="rep-hero-metrics rep-plan-cycle-metrics">
        <div><strong>{coverage!==undefined?coverage+'%':'—'}</strong>
          <span>التغطية</span></div>
        <div><strong>{remainingDays===null?'—':remainingDays+' أيام'}</strong>
          <span>المتبقي</span></div>
      </div>
    </div>
    {(planError||workspaceError||settingsError||weeklyError)&&<Notice kind="error">
      تعذّر تحميل بعض بيانات الخطة: {[planError,workspaceError,settingsError,weeklyError]
        .filter(Boolean).join('، ')}
    </Notice>}
    <p className="muted">رصيد العينات الظاهر لكل صنف هو الكمية المتبقية لديك. عند إنهاء جولة
      وتسجيل عينات موزّعة، تنقص الكمية تلقائياً، ويمكن تسجيل الصنف دون تسليم عينات.</p>
    <div className="rep-section-heading rep-plan-section-heading">
      <h2>أصنافي</h2>
      <span className="muted">{plan?plan.products.length+' أصناف':'—'}</span>
    </div>
    {!plan&&!planError?<Empty text="جارٍ تحميل الأصناف..."/>:
      plan?.products?.length?<div className="rep-product-list rep-plan-products-list">
        {plan.products.map((p:Any)=>
          <div className="rep-legacy-product-card" key={p.id}>
            <span className="rep-plan-product-copy"><strong>{p.name}</strong>
              <small>{p.targetSpecialties?.length?
                p.targetSpecialties.join(' • '):
                p.activeIngredient||'الاختصاصات المستهدفة غير محددة'}</small>
              <small>رصيد العينات: {p.stockQuantity??0}</small></span>
            <span className={'rep-priority-badge '+(p.priority||'SUPPORT')}>
              {priorityLabels[p.priority]||priorityLabels.SUPPORT}</span>
          </div>)}
      </div>:<Empty text="لا توجد أصناف مسندة لحسابك حالياً"/>}
    <div className="rep-section-heading rep-plan-section-heading"><h2>أهدافي</h2></div>
    <div className="rep-legacy-list-card rep-plan-legacy-goal-card">
      <div className="rep-plan-legacy-goal-header">
        <strong>الزيارات الأسبوعية</strong><strong>{weeklyTarget??'—'}</strong>
      </div>
      <p>المنجز حالياً {weeklyDone??'—'} زيارة.</p>
    </div>
    <div className="rep-legacy-list-card rep-plan-legacy-goal-card">
      <div className="rep-plan-legacy-goal-header">
        <strong>تغطية أطباء A</strong><strong>{targetACoverage}%</strong>
      </div>
      <p>المطلوب خلال السايكل الحالي.
        {workspace?' المنجز '+gradeACoverage+'% ('+gradeAVisited+' من '+gradeATotal+' طبيب).':''}
      </p>
    </div>
    <div className="rep-section-heading rep-plan-section-heading">
      <h2>تعليمات المدير</h2>
    </div>
    <div className="rep-legacy-company-note">
      {plan?.managerInstructions||'لا توجد تعليمات جديدة من المدير حالياً.'}
    </div>
    <div className="rep-section-heading"><h2>ردود مدير المنتج على ملاحظاتي</h2></div>
    {replyError?<Notice kind="error">{replyError}</Notice>:replies?.length?replies.map((n:Any)=>
      <div key={n.id} className="rep-legacy-company-note" style={{whiteSpace:'pre-wrap'}}>
        <strong>ملاحظتي</strong><p>{n.body}</p><strong>رد مدير المنتج</strong><p>{n.reply?.body}</p>
      </div>):<Empty text="لا توجد ردود على ملاحظاتك حتى الآن"/>}
    <div className="rep-section-heading"><h2>ملاحظات مدير المنتج</h2></div>
    {pmError?<Notice kind="error">{pmError}</Notice>:pmNotes?.length?pmNotes.map((n:Any)=><div key={n.id} className="rep-legacy-company-note" style={{whiteSpace:'pre-wrap'}}>{n.body}</div>):<Empty text="لا توجد ملاحظات جديدة"/>}
  </div>;
}

export {RepPlanProducts};
