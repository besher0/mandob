import {Notice} from '../../components/FormPrimitives';
import type {Any} from '../../lib/legacyTypes';
import {useData} from '../../lib/dataHooks';

const teamManagerPageMeta:Record<string,{title:string,subtitle:string,icon:string}>={
  users:{title:'إدارة الفريق',subtitle:'متابعة أعضاء الفريق وتوزيع المناطق والاختصاصات',icon:'👥'},
  doctors:{title:'الأطباء',subtitle:'كل الأطباء المسندين إلى فريقك ومناطق العمل التابعة له',icon:'🩺'},
  pharmacies:{title:'الصيدليات',subtitle:'متابعة الصيدليات التابعة لمناطق الفريق وحالتها الحالية',icon:'💊'},
  hospitals:{title:'المشافي والمراكز',subtitle:'متابعة المشافي والمراكز الطبية ضمن نطاق الفريق',icon:'🏥'},
  areas:{title:'المناطق',subtitle:'توزع مناطق الفريق والجهات الطبية المرتبطة بها',icon:'📍'},
  visits:{title:'الجولات',subtitle:'متابعة الجولات المسجلة من مندوبي الفريق',icon:'🚗'},
  reports:{title:'التقارير',subtitle:'مراجعة تقارير الفريق والجولات والأداء الأسبوعي',icon:'📄'},
  leaves:{title:'طلبات الإجازة',subtitle:'مراجعة طلبات إجازات المندوبين والموافقة عليها',icon:'🏖'},
  frequency:{title:'التحليلات',subtitle:'قراءة أداء الفريق وتحقيق أهداف الزيارات خلال الدورة',icon:'📊'},
  'area-coverage':{title:'تغطية المناطق',subtitle:'متابعة إنجاز الزيارات المطلوبة لكل منطقة ضمن الدورة',icon:'📍'}
};

function TeamManagerPageHead({section}:Any){
  const meta=teamManagerPageMeta[section]||{title:'لوحة مدير الفريق',subtitle:'',icon:'▦'};
  return <div className="tm-page-title">
    <div className="tm-page-title-copy">
      <span className="tm-page-title-icon" aria-hidden="true">{meta.icon}</span>
      <div><h2>{meta.title}</h2><p>{meta.subtitle}</p></div>
    </div>
  </div>;
}

function TeamManagerTeamSummary({refresh}:Any){
  const {data,error}=useData('/users',refresh);
  const reps=(data||[]).filter((row:Any)=>row.role==='REP');
  const active=reps.filter((row:Any)=>row.active).length;
  const areaIds=new Set<string>();
  reps.forEach((rep:Any)=>(rep.repAreas||[]).forEach((link:Any)=>{
    if(link.areaId)areaIds.add(link.areaId);
    else if(link.area?.id)areaIds.add(link.area.id);
  }));
  if(error)return <Notice kind="error">{error}</Notice>;
  return <div className="tm-legacy-stats">
    <div className="tm-card tm-small-stat"><span>إجمالي الفريق</span><strong>{reps.length}</strong></div>
    <div className="tm-card tm-small-stat"><span>المندوبون النشطون</span><strong>{active}</strong></div>
    <div className="tm-card tm-small-stat"><span>المناطق الموزعة</span><strong>{areaIds.size}</strong></div>
  </div>;
}

function TeamManagerAnalyticsSummary({refresh,user}:Any){
  const {data:analyticsSummary,error:analyticsError}=useData('/analytics/summary',refresh);
  const frequency=analyticsSummary?.frequency,coverage=analyticsSummary?.coverage;
  const frequencyError=analyticsError,coverageError=analyticsError;
  const {data:dashboard,error:dashboardError}=useData('/dashboard',refresh);
  const rows=frequency?.items||[];
  const done=rows.reduce((sum:number,row:Any)=>sum+Math.min(Number(row.done)||0,Number(row.target)||0),0);
  const target=rows.reduce((sum:number,row:Any)=>sum+(Number(row.target)||0),0);
  const plan=target?Math.min(100,Math.round(done/target*100)):0;
  const teamCoverage=(coverage?.teamTotals||[]).find((row:Any)=>
    row.groupKey==='team:'+user.teamId)||(coverage?.teamTotals||[])[0];
  const error=frequencyError||coverageError||dashboardError;
  return <>
    {error&&<Notice kind="error">{error}</Notice>}
    <div className="tm-analytics-summary">
      <div className="tm-card tm-analytics-card"><span>تحقيق الخطة</span><strong>{plan}%</strong>
        <small>{done} / {target||0} زيارة مطلوبة</small></div>
      <div className="tm-card tm-analytics-card"><span>تغطية المناطق</span>
        <strong>{teamCoverage?.coverage??0}%</strong><small>{teamCoverage?.doctors??0} طبيب</small></div>
      <div className="tm-card tm-analytics-card"><span>الجولات المسجلة</span>
        <strong>{dashboard?.visits??'—'}</strong><small>ضمن نطاق الفريق</small></div>
      <div className="tm-card tm-analytics-card"><span>المندوبون</span>
        <strong>{dashboard?.reps??'—'}</strong><small>أعضاء الفريق الحاليون</small></div>
    </div>
  </>;
}


function ManagerLegacyHead({title,subtitle,actions}:Any){
  return <div className="page-head manager-page-head">
    <div><h2>{title}</h2><p>{subtitle}</p></div>
    {actions&&<div className="page-actions">{actions}</div>}
  </div>;
}

function ManagerLegacyToolbar({search,setSearch,areas,areaId,setAreaId,grade,setGrade}:Any){
  return <div className="toolbar manager-toolbar">
    <input className="search" value={search} onChange={e=>setSearch(e.target.value)}
      placeholder="بحث..."/>
    {grade!==undefined&&<select className="select" value={grade}
      onChange={e=>setGrade(e.target.value)}>
      <option value="">كل التصنيفات</option><option value="A">A</option>
      <option value="B">B</option><option value="C">C</option>
    </select>}
    {areaId!==undefined&&<select className="select" value={areaId}
      onChange={e=>setAreaId(e.target.value)}>
      <option value="">كل المناطق</option>
      {(areas||[]).map((area:Any)=><option key={area.id} value={area.id}>{area.name}</option>)}
    </select>}
  </div>;
}

const managerInitials=(name:string)=>String(name||'').split(/\s+/).filter(Boolean)
  .slice(0,2).map(x=>x[0]).join('')||'م';

export {ManagerLegacyHead,ManagerLegacyToolbar,managerInitials};
