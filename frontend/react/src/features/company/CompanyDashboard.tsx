import {Section,Notice,Empty} from '../../components/FormPrimitives';
import type {Any} from '../../lib/legacyTypes';
import {useData} from '../../lib/dataHooks';
import {companyWeekBounds,companyCity} from './CompanyUi';

function CompanyAdminDashboard({refresh,user,navigate,governorate}:Any){
  const {from,to}=companyWeekBounds();
  const {data:dashboard,error:dashboardError}=useData('/dashboard',refresh);
  const {data:users,error:usersError}=useData('/users',refresh);
  const {data:teams,error:teamsError}=useData('/teams',refresh);
  const {data:areas,error:areasError}=useData('/areas',refresh);
  const {data:analyticsSummary,error:analyticsError}=useData('/analytics/summary',refresh);
  const frequency=analyticsSummary?.frequency,coverage=analyticsSummary?.coverage;
  const frequencyError=analyticsError,coverageError=analyticsError;
  const {data:settings,error:settingsError}=useData('/settings',refresh);
  const {data:companyProducts,error:companyProductsError}=useData('/products',refresh);
  const {data:visitReport,error:visitError}=useData(
    '/reports/visits?from='+encodeURIComponent(from)+'&to='+encodeURIComponent(to),refresh);
  const areaById=new Map((areas||[]).map((area:Any)=>[area.id,area]));
  const governorates:string[]=[...new Set<string>((areas||[]).map((area:Any)=>companyCity(area)))].sort((a,b)=>a.localeCompare(b,'ar'));
  const repRows=(users||[]).filter((row:Any)=>row.role==='REP');
  const managerRows=(users||[]).filter((row:Any)=>row.role==='TEAM_MANAGER');
  const repMatches=(rep:Any,gov:string)=>gov==='all'||(rep.repAreas||[])
    .some((link:Any)=>companyCity(link.area)===gov);
  const visibleReps=repRows.filter((rep:Any)=>repMatches(rep,governorate));
  const visibleTeamIds=new Set(visibleReps.map((rep:Any)=>rep.teamId).filter(Boolean));
  const visibleTeams=(teams||[]).filter((team:Any)=>governorate==='all'||visibleTeamIds.has(team.id));
  const coverageRows=(coverage?.areas||[]).filter((row:Any)=>{
    const area=areaById.get(row.areaId);
    return governorate==='all'||companyCity(area)===governorate;
  });
  const target=coverageRows.reduce((sum:number,row:Any)=>sum+(Number(row.target)||0),0);
  const done=coverageRows.reduce((sum:number,row:Any)=>sum+
    Math.min(Number(row.done)||0,Number(row.target)||0),0);
  const coveragePct=target?Math.min(100,Math.round(done/target*100)):0;
  const weeklyRows=(visitReport?.rows||[]).filter((row:Any)=>governorate==='all'||
    (row.targetDetails||[]).some((target:Any)=>companyCity(areaById.get(target.areaIdAtVisit))===governorate));
  const weeklyTargets=weeklyRows.reduce((sum:number,row:Any)=>sum+(row.targetDetails?.length||row.targets?.length||0),0);
  const attention=coverageRows.filter((row:Any)=>row.target>0&&row.coverage<60).length;
  const teamCoverage=(teamId:string)=>{
    const row=(coverage?.teamTotals||[]).find((item:Any)=>item.groupKey==='team:'+teamId);
    return row?.coverage??0;
  };
  const errors=[dashboardError,usersError,teamsError,areasError,coverageError,
    settingsError,frequencyError,visitError,companyProductsError].filter(Boolean);
  const governorateStats=governorates.map(gov=>{
    const govAreas=(areas||[]).filter((area:Any)=>companyCity(area)===gov);
    const ids=new Set(govAreas.map((area:Any)=>area.id));
    const govCoverage=(coverage?.areas||[]).filter((row:Any)=>ids.has(row.areaId));
    const govTarget=govCoverage.reduce((sum:number,row:Any)=>sum+(Number(row.target)||0),0);
    const govDone=govCoverage.reduce((sum:number,row:Any)=>sum+
      Math.min(Number(row.done)||0,Number(row.target)||0),0);
    const reps=repRows.filter((rep:Any)=>repMatches(rep,gov));
    const teamIds=new Set(reps.map((rep:Any)=>rep.teamId).filter(Boolean));
    const visits=(visitReport?.rows||[]).filter((row:Any)=>
      (row.targetDetails||[]).some((target:Any)=>ids.has(target.areaIdAtVisit)));
    return {name:gov,areas:govAreas.length,reps:reps.length,teams:teamIds.size,
      visits:visits.reduce((sum:number,row:Any)=>sum+(row.targetDetails?.length||0),0),
      coverage:govTarget?Math.min(100,Math.round(govDone/govTarget*100)):0,
      remaining:Math.max(0,govTarget-govDone),
      attention:govCoverage.filter((row:Any)=>row.target>0&&row.coverage<60).length};
  }).filter((item:Any)=>governorate==='all'||item.name===governorate);
  return <div className="company-dashboard company-v2-dashboard">
    {errors.length>0&&<Notice kind="error">{errors[0]}</Notice>}
    <Section title="نظرة عامة على الشركة">
      <div className="stats">
        {[
          ['المندوبون',visibleReps.length],
          ['الفرق',visibleTeams.length],
          ['مدراء الفرق',managerRows.length],
          ['المحافظات',governorateStats.length],
          ['الأصناف',Array.isArray(companyProducts)?companyProducts.length:'—']
        ].map(([label,value])=><div className="stat" key={String(label)}>
          <span>{label}</span><strong>{value}</strong>
        </div>)}
      </div>
    </Section>
    <Section title="تغطية المحافظات">
      {!governorateStats.length?<Empty text="لا توجد بيانات"/>:
        <div className="table-wrap"><table className="company-v2-table">
          <thead><tr><th>المحافظة</th><th>المندوبون</th>
            <th>الزيارات</th><th>التغطية</th><th>المتبقي</th></tr></thead>
          <tbody>{governorateStats.map((item:Any)=><tr key={item.name}>
            <td>{item.name}</td><td>{item.reps}</td>
            <td>{item.visits}</td><td>{item.coverage}%</td>
            <td>{item.remaining}</td>
          </tr>)}</tbody>
        </table></div>}
      
    </Section>
  </div>;
}

export {CompanyAdminDashboard};
