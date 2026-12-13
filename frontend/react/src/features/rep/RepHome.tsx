import {Notice} from '../../components/FormPrimitives';
import type {Any} from '../../lib/legacyTypes';
import {today} from '../../lib/formValues';
import {useData} from '../../lib/dataHooks';
import {RepWorkspaceIcon} from './RepWorkspaceIcon';

function RepHome({refresh,user,navigate}:Any){
  const {data:weekly,error:weeklyError}=useData(
    '/weekly-visits-count?repId='+encodeURIComponent(user.id)+'&onDate='+today(),refresh);
  // V2 uses a rolling seven-day summary, not the current Saturday-Friday total.
  const rollingEnd=today();
  const rollingStart=new Date(rollingEnd+'T00:00:00Z');
  rollingStart.setUTCDate(rollingStart.getUTCDate()-6);
  const lastSevenFrom=rollingStart.toISOString().slice(0,10);
  const {data:workspace,error:workspaceError}=useData('/rep-workspace-summary',refresh);
  const {data:plan,error:planError}=useData('/rep-plan',refresh);
  const {data:overview,error:overviewError}=useData('/analytics/rep-overview',refresh);
  const coverage=overview?.coverage;
  const coverageError=overviewError,frequencyError=overviewError;
  const {data:settings,error:settingsError}=useData('/settings',refresh);
  // V2 only credits completed visits in the ACTIVE rep cycle. Ignore visits
  // before its start even when they fall inside the rolling seven-day window.
  const cycleStart=String(settings?.cycleStart||'').slice(0,10);
  const rollingFrom=cycleStart&&cycleStart>lastSevenFrom?cycleStart:lastSevenFrom;
  const {data:rollingWeek,error:rollingWeekError}=useData(settings&&(!cycleStart||cycleStart<=rollingEnd)?
    '/rep-report?from='+rollingFrom+'&to='+rollingEnd+'&view=target-count':null,refresh);
  const {data:assignedAreas,error:assignedAreaError}=useData('/areas',refresh);
  const groupKey=user.teamId?'team:'+user.teamId:'rep:'+user.id;
  const team=(coverage?.teamTotals||[]).find((row:Any)=>row.groupKey===groupKey)||null;
  const cycleEnd=String(settings?.cycleEnd||'').slice(0,10);
  const remainingDays=cycleEnd&&Number.isFinite(Date.parse(cycleEnd+'T00:00:00Z'))?
    Math.max(0,Math.floor((Date.parse(cycleEnd+'T00:00:00Z')-
      Date.parse(today()+'T00:00:00Z'))/86400000)+1):null;
  // V2 cycle.remainingDays is the calendar-day difference to the end date
  // (without the legacy inclusive-today +1 used by other workspace cards).
  const v2RemainingDays=cycleEnd&&Number.isFinite(Date.parse(cycleEnd+'T00:00:00Z'))?
    Math.max(0,Math.ceil((Date.parse(cycleEnd+'T00:00:00Z')-
      Date.parse(today()+'T00:00:00Z'))/86400000)):null;
  const weeklyTarget=plan&&settings?
    Number(plan.dailyTarget)*new Set(Array.isArray(settings.workingDays)?settings.workingDays:[]).size:null;
  // Reuse one live achieved/target indicator in both the hero and workspace plan.
  // weekly.count counts medical targets, not merely the number of rounds.
  const weeklyVisitsRatio=weekly&&weeklyTarget!==null&&
    Number.isFinite(weeklyTarget)&&weeklyTarget>0?
    weekly.count+'/'+weeklyTarget:'—';
  // A V2 completed visit equals a medical target; one idm tour may hold
  // multiple targets, so use totalTargets rather than tours.
  const v2WeeklyRatio=rollingWeek&&weeklyTarget!==null&&
    Number.isFinite(weeklyTarget)?
    rollingWeek.totalTargets+' / '+weeklyTarget:'—';
  const areaIds=new Set((assignedAreas||[]).map((area:Any)=>area.id));
  const myAreaRows=(coverage?.areas||[]).filter((area:Any)=>
    area.groupKey===groupKey&&areaIds.has(area.areaId));
  // Preserve the legacy area-coverage card's doctor-weighted average.
  const areaDoctorWeight=myAreaRows.reduce((sum:number,area:Any)=>sum+area.doctors,0);
  const areaCoverage=areaDoctorWeight?
    Math.round(myAreaRows.reduce((sum:number,area:Any)=>
      sum+area.coverage*area.doctors,0)/areaDoctorWeight):0;
  // The old warning lists regions below 50% coverage, not all incomplete ones.
  const needsAttention=myAreaRows.filter((area:Any)=>
    area.target>0&&area.coverage<50)
    .sort((a:Any,b:Any)=>a.coverage-b.coverage||
      a.areaName.localeCompare(b.areaName));
  const myUnvisitedA=workspace?.doctors?.unvisitedA;
  const myUnvisitedAAreas=(workspace?.doctors?.unvisitedAAreas||[])
    .filter((area:Any)=>areaIds.has(area.id))
    .map((area:Any)=>area.name);
  const personalCoverage=workspace?.doctors?.coverage;
  const errors=[weeklyError,workspaceError,planError,coverageError,frequencyError,
    settingsError,assignedAreaError,rollingWeekError].filter(Boolean);
  const cards=[
    {id:'doctors',title:'الأطباء',
      caption:'قائمة الأطباء مع التصنيف والاختصاص وتكرار الزيارة.',tone:'doctors',
      metrics:[
        {value:workspace?workspace.doctors.total:'—',label:'طبيب'},
        {value:workspace?workspace.doctors.unvisited:'—',label:'غير مزار'}
      ]},
    {id:'pharmacies',title:'الصيدليات',
      caption:'كل الصيدليات مصنفة حسب الفئة والمنطقة.',tone:'pharmacies',
      metrics:[
        {value:workspace?workspace.pharmacies.total:'—',label:'صيدلية'},
        {value:workspace?workspace.pharmacies.unvisited:'—',label:'غير مزارة'}
      ]},
    {id:'hospitals',title:'المشافي',
      caption:'المشافي العامة والخاصة والمراكز التخصصية.',tone:'hospitals',
      metrics:[
        {value:workspace?workspace.hospitals.total:'—',label:'مشفى'},
        {value:workspace?workspace.hospitals.needsVisit:'—',label:'بحاجة زيارة'}
      ]},
    {id:'areas',title:'المناطق',
      caption:'التغطية وتوزع الجهات الطبية ضمن كل منطقة.',tone:'areas',
      metrics:[
        {value:assignedAreas?assignedAreas.length:'—',label:'مناطق'},
        {value:coverage&&assignedAreas?areaCoverage+'%':'—',label:'تغطية'}
      ]}
  ];
  return <div className="rep-home">
    <div className="rep-hero rep-v2-hero">
      <h2>صباح الخير، {user.name}</h2>
      <p>كل ما تحتاجه لإدارة أسبوعك وسايكلك الحالي.</p>
      <div className="rep-hero-metrics">
        <div className="rep-dual-cycle-coverage">
          <strong>{workspace?workspace.doctors.coverage+'%':'—'}</strong>
          <span>تغطية السايكل</span>
        </div>
        <div><strong>{v2RemainingDays===null?'—':v2RemainingDays+' أيام'}</strong>
          <span>متبقي للنهاية</span></div>
        <div><strong>{v2WeeklyRatio}</strong><span>زيارات الأسبوع</span></div>
        <div><strong>{workspace?.doctors?.remainingVisits??'—'}</strong>
          <span>زيارة متبقية</span></div>
      </div>
    </div>
    {errors.length>0&&<Notice kind="error">تعذر تحميل بعض مؤشرات الرئيسية: {errors.join('، ')}</Notice>}
    {coverage?.unattributedHistoricalVisits>0&&<Notice>
      توجد {coverage.unattributedHistoricalVisits} زيارة قديمة دون منطقة مؤكدة،
      محسوبة للفريق فقط دون إضافتها لتغطية منطقة بعينها.
    </Notice>}
    <div className="rep-section-heading">
      <h2>تنبيهات مهمة</h2>
      <button type="button" className="rep-text-link" onClick={()=>navigate('analytics')}>عرض الكل</button>
    </div>
    <div className="rep-alerts">
      <button type="button" className="rep-alert"
        onClick={()=>navigate('analysis-detail',{kind:'aDoctors'})}>
        <span className="rep-alert-dot urgent" aria-hidden="true"/>
        <span><strong>{myUnvisitedA!==undefined?myUnvisitedA+' أطباء A غير مزارين':'جارٍ تحميل أطباء A...'}</strong>
          <small>{!workspace||!assignedAreas?'جارٍ تحميل المناطق...':
            myUnvisitedA===0?'لا يوجد أطباء A غير مزارين حالياً.':
            myUnvisitedAAreas.length?'موزعون على '+myUnvisitedAAreas.join('، ')+'.':
            'لا توجد مناطق محددة لهؤلاء الأطباء ضمن مناطق المندوب.'}</small></span>
        <span aria-hidden="true">←</span>
      </button>
      <button type="button" className="rep-alert" onClick={()=>navigate('analysis-detail',{kind:'coverage'})}>
        <span className="rep-alert-dot warning" aria-hidden="true"/>
        <span><strong>{coverage&&assignedAreas?needsAttention.length+' مناطق بحاجة تغطية':
          'جارٍ تحميل تغطية المناطق...'}</strong>
          <small>{needsAttention.length?
            needsAttention.map((a:Any)=>a.areaName).join('، ')+' — تغطيتها أقل من 50% خلال السايكل':
            'لا توجد مناطق بتغطية أقل من 50% حالياً'}</small></span>
        <span aria-hidden="true">←</span>
      </button>
    </div>
    <div className="rep-section-heading">
      <h2>مساحة العمل</h2><span className="muted">وصول سريع للجهات والخطة</span>
    </div>
    <div className="rep-hub-grid">{cards.map(item=>
      <button type="button" key={item.id}
        className={'rep-hub-card '+item.tone}
        onClick={()=>navigate(item.id)}>
        <RepWorkspaceIcon kind={item.id}/>
        <strong>{item.title}</strong><small>{item.caption}</small>
        <span className="rep-hub-metrics">
          {item.metrics.map(metric=><span key={metric.label}>
            <b>{metric.value}</b><small>{metric.label}</small>
          </span>)}
        </span>
      </button>)}
      <button type="button" className="rep-hub-card plan wide" onClick={()=>navigate('plan-products')}>
        <span className="rep-plan-header">
          <span className="rep-plan-heading"><RepWorkspaceIcon kind="plan"/>
            <strong>الخطة والأصناف</strong><small>أهداف السايكل، الأصناف ذات الأولوية وتعليمات المدير.</small></span>
          <span className="rep-plan-badge">{personalCoverage!==undefined?
            personalCoverage+'% منجزة':'—'}</span>
        </span>
        <span className="rep-hub-metrics rep-plan-metrics">
          <span><b>{weeklyVisitsRatio}</b><small>زيارات الأسبوع</small></span>
          <span><b>{plan?plan.products.length:'—'}</b><small>أصناف أساسية</small></span>
          <span><b>{remainingDays===null?'—':remainingDays}</b><small>أيام متبقية</small></span>
        </span>
      </button>
    </div>
  </div>;
}

export {RepHome};
