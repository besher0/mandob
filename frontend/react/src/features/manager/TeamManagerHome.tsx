import {Notice,Empty} from '../../components/FormPrimitives';
import {ManagerDashboardV2} from '../../ManagerDashboardV2';
import type {Any} from '../../lib/legacyTypes';
import {today} from '../../lib/formValues';
import {useData} from '../../lib/dataHooks';

function TeamManagerHome({refresh,user,navigate}:Any){
  const {data:users,error:usersError}=useData('/users',refresh);
  const {data:teams,error:teamsError}=useData('/teams',refresh);
  const {data:visits,error:visitsError}=useData('/visits?limit=5&offset=0',refresh);
  const {data:dashboard,error:dashboardError}=useData('/dashboard',refresh);
  const {data:analyticsSummary,error:analyticsError}=useData('/analytics/summary',refresh);
  const {data:weekActivity,error:weekError}=useData(
    '/manager/team-weekly-activity?onDate='+today()+'&window=last7',refresh);
  const errors=[usersError,teamsError,visitsError,dashboardError,
    analyticsError,weekError].filter(Boolean);
  // These APIs are already authorized by the active team chosen in the
  // authenticated manager session. Never merge values from other teams.
  const reps=Array.isArray(users)?users.filter((r:Any)=>r.role==='REP'):[];
  const activeTeam=(Array.isArray(teams)?teams:[]).find((t:Any)=>t.id===user.teamId);
  const freq=analyticsSummary?.frequency;
  const coverage=analyticsSummary?.coverage;
  const teamFrequency=(freq?.items||[]).filter((r:Any)=>r.teamId===user.teamId);
  const targetTotal=teamFrequency.reduce((n:number,r:Any)=>n+(Number(r.target)||0),0);
  const completedTotal=teamFrequency.reduce((n:number,r:Any)=>
    n+Math.min(Number(r.done)||0,Number(r.target)||0),0);
  const areaRows=(coverage?.areas||[]).filter((r:Any)=>
    r.groupKey==='team:'+user.teamId);
  const cycleVisits=new Map<string,Any>((weekActivity?.cycleByRep||[]).map((r:Any)=>
    [r.repId,r]));
  const personalTotals=new Map<string,{required:number,done:number}>();
  for(const g of freq?.personalItems||[]){
    const totals=personalTotals.get(g.repId)||{required:0,done:0};
    totals.required+=Number(g.target)||0;
    totals.done+=Math.min(Number(g.done)||0,Number(g.target)||0);
    personalTotals.set(g.repId,totals);
  }
  const repCoverage=(repId:string)=>{
    const {required,done}=personalTotals.get(repId)||{required:0,done:0};
    return {configured:required>0,coverage:required?Math.round(done/required*100):0,required};
  };
  const model:Any={
    teams:activeTeam?[{
      id:activeTeam.id,name:activeTeam.name,
      province:{name:[...new Set(reps.flatMap((rep:Any)=>
        (rep.repAreas||[]).map((link:Any)=>String(link.area?.city||'').trim()))
        .filter(Boolean))].join('، ')||'—'}
    }]:[],
    today:today(),
    summary:{
      reps:reps.length,
      coverage:targetTotal?Math.round(completedTotal/targetTotal*100):0,
      areaCoverage:areaRows.length?Math.round(areaRows.reduce((sum:number,r:Any)=>
        sum+(Number(r.coverage)||0),0)/areaRows.length):0,
      visitsToday:(weekActivity?.days||[]).find((d:Any)=>d.date===today())?.count??0,
      pendingReports:null,
      overdueVisits:null,
      pendingLeaves:dashboard?.pendingLeaves??0
    },
    week:(weekActivity?.days||[]).map((d:Any)=>({
      date:d.date,count:Number(d.count)||0
    })),
    rounds:(visits||[]).slice(0,5).map((v:Any)=>({
      id:v.id,repName:v.repName||v.rep?.name||'—',
      type:v.type,date:String(v.visitDate||'').slice(0,10),
      visits:v.targets||[]
    })),
    reps:reps.map((r:Any)=>{
      const p=repCoverage(r.id);
      return {
        id:r.id,name:r.name,status:r.active?'ACTIVE':'INACTIVE',
        areas:(r.repAreas||[]).map((a:Any)=>a.area).filter(Boolean),
        completedVisits:Number(cycleVisits.get(r.id)?.count)||0,
        coverage:p.coverage,scopeConfigured:p.configured,
        lastVisit:cycleVisits.get(r.id)?.lastVisit||null
      };
    }),
    areas:areaRows.map((r:Any)=>({
      id:r.areaId,name:r.areaName,coverage:Number(r.coverage)||0
    }))
  };
  if(errors.length)return <Notice kind="error">{errors[0]}</Notice>;
  if(!users||!teams||!dashboard||!analyticsSummary||!weekActivity||!visits)
    return <Empty text="جارٍ تحميل لوحة مدير الفريق..."/>;
  return <ManagerDashboardV2 data={model} name={user.name}
    navigate={(page:string)=>navigate(({analytics:'frequency',tours:'visits',team:'users'} as Any)[page]||page)}
    openRep={(id:string)=>navigate('users',{repId:id,from:'dashboard'})}/>;
}

export {TeamManagerHome};
