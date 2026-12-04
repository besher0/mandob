import {Notice} from '../../components/FormPrimitives';
import type {Any} from '../../lib/legacyTypes';
import {useData,useCompleteMedicalDirectory} from '../../lib/dataHooks';
import {Frequency} from '../analytics/Frequency';

function RepAnalytics({refresh,user,navigate}:Any){
  const {data:overview,error:overviewError}=useData('/analytics/rep-overview',refresh);
  const frequency=overview?.frequency,coverage=overview?.coverage;
  const frequencyError=overviewError,coverageError=overviewError;
  const {data:plan,error:planError}=useData('/rep-plan',refresh);
  const {data:workspace,error:workspaceError}=useData('/rep-workspace-summary',refresh);
  // The v2 analytics overview uses the REP's own doctor counts/targets,
  // not pooled team Frequency (and averages each doctor's completion).
  const {data:personalDoctors}=useCompleteMedicalDirectory(
    '/reps/'+encodeURIComponent(user.id)+'/doctors',refresh);
  const {data:assignedAreas}=useData('/areas',refresh);
  const personalRows=Array.isArray(personalDoctors)?personalDoctors:[];
  const personalCounts=workspace?.visitCounts?.doctors||{};
  const personalTargets=workspace?.visitTargets?.doctors||{};
  const progress=(doctor:Any)=>{
    const done=Number(personalCounts[doctor.id]||0);
    const target=Number(personalTargets[doctor.id]||0);
    return {done,target};
  };
  const personalReady=Boolean(workspace&&Array.isArray(personalDoctors));
  const v2Compliance=personalRows.length?Math.round(
    personalRows.reduce((sum:number,doctor:Any)=>{
      const {done,target}=progress(doctor);
      return sum+(target>0?Math.min(1,done/target):1);
    },0)/personalRows.length*100):0;
  const areaList=Array.isArray(assignedAreas)?assignedAreas:[];
  // V2 areaCoverage = arithmetic mean of the individual area coverages.
  // Each doctor counts once per linked area, even if assigned to several.
  const v2AreaCoverage=areaList.length?Math.round(
    areaList.reduce((sum:number,area:Any)=>{
      const doctors=personalRows.filter((doctor:Any)=>
        doctor.area?.id===area.id||
        doctor.doctorAreas?.some((link:Any)=>
          link.areaId===area.id||link.area?.id===area.id));
      const {credited,required}=doctors.reduce((totals:Any,doctor:Any)=>{
        const {done,target}=progress(doctor);
        return {credited:totals.credited+Math.min(done,target),
          required:totals.required+target};
      },{credited:0,required:0});
      return sum+(required?Math.round(credited/required*100):0);
    },0)/areaList.length):0;

  const groupKey=user.teamId?'team:'+user.teamId:'rep:'+user.id;
  const team=(coverage?.teamTotals||[]).find((row:Any)=>row.groupKey===groupKey);
  const allDoctors=(frequency?.items||[]).filter((row:Any)=>
    user.teamId?row.teamId===user.teamId:!row.teamId);
  const unvisited=allDoctors.filter((row:Any)=>row.done===0);
  const targetTotal=allDoctors.reduce((sum:number,row:Any)=>sum+row.target,0);
  const achieved=allDoctors.reduce((sum:number,row:Any)=>
    sum+Math.min(row.done,row.target),0);
  const compliance=targetTotal?Math.round(achieved/targetTotal*100):0;
  const panels=[
    {kind:'frequency',icon:'🔁',title:'Frequency',subtitle:'الملتزم والمتأخر حسب عدد الزيارات'},
    {kind:'unvisited',icon:'⚠️',title:'غير مزار',subtitle:'الأطباء غير المزارين حسب المنطقة والتصنيف'},
    {kind:'coverage',icon:'📍',title:'تغطية المناطق',subtitle:'مقارنة المناطق حسب نسبة التغطية'},
    {kind:'aDoctors',icon:'⭐',title:'أطباء A',subtitle:'تحليل أطباء A الخاص بالمندوب'},
    {kind:'products',icon:'💊',title:'أداء الأصناف',subtitle:'ترويج الأصناف ضمن الجولات'},
    {kind:'cycles',icon:'📈',title:'مقارنة السايكلات',subtitle:'مقارنة الدورات السابقة'}
  ];
  return <div className="rep-home rep-analytics-page">
    <div className="rep-hero rep-analytics-hero rep-v2-hero">
      <p>ملخص السايكل الحالي</p>
      <h2>التحليل والتقرير</h2>
      <div className="rep-hero-metrics">
        <div className="rep-dual-cycle-coverage">
          <strong>{personalReady?v2Compliance+'%':'—'}</strong>
          <span>التزام Frequency</span>
        </div>
        <div><strong>{workspace?workspace.doctors.unvisited:'—'}</strong>
          <span>طبيب غير مزار</span></div>
        <div><strong>{personalReady&&assignedAreas?v2AreaCoverage+'%':'—'}</strong>
          <span>تغطية المناطق</span></div>
        <div className="rep-dual-cycle-coverage">
          <strong>{workspace?workspace.doctors.unvisitedA:'—'}</strong>
          <span>أطباء A غير مزارين</span>
        </div>
      </div>
    </div>
    {(frequencyError||coverageError||planError||workspaceError)&&<Notice kind="error">
      تعذّر تحميل بعض التحليلات: {[frequencyError,coverageError,planError,workspaceError].filter(Boolean).join('، ')}
    </Notice>}
    <div className="rep-section-heading"><h2>اختر نوع التحليل</h2>
      <span className="muted">اضغط لعرض التفاصيل</span></div>
    <div className="rep-analysis-actions analysis-grid">{panels.map(item=>
      <button key={item.kind} type="button" className="rep-analysis-card action-card"
        onClick={()=>navigate('analysis-detail',{kind:item.kind})}>
        <span aria-hidden="true">{item.icon}</span><strong>{item.title}</strong>
        <small>{item.subtitle}</small>
      </button>)}</div>
    {plan&&<p className="muted">الأصناف المسندة إليك: {plan.products.length}. يتم احتساب أداء الأصناف من الأصناف المحددة فعلياً داخل الجولات الجديدة.</p>}
  </div>;
}

export {RepAnalytics};
