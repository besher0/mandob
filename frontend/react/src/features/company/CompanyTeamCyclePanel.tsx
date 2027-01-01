import {useEffect,useState} from 'react';
import {DoctorCycleDetails,Targets,type ManagerRepTarget} from '../../ManagerRepDetailsV2';
import {buildTeamCycle} from '../../teamCycle.mjs';
import {Notice,Empty} from '../../components/FormPrimitives';
import {useData} from '../../lib/dataHooks';
import type {Any} from '../../lib/legacyTypes';

export function CompanyTeamCyclePanel({team,refresh,initialCycle}:{team:Any;refresh:number;initialCycle:{start:string;end:string}}){
  const [from,setFrom]=useState(initialCycle.start),[to,setTo]=useState(initialCycle.end);
  const [range,setRange]=useState({from:'',to:''});
  const [bounds,setBounds]=useState(initialCycle);
  const query=new URLSearchParams();
  if(range.from)query.set('from',range.from);
  if(range.to)query.set('to',range.to);
  const {data,error}=useData('/company/teams/'+encodeURIComponent(team.id)+'/cycle-details'+
    (query.size?'?'+query.toString():''),refresh);
  useEffect(()=>{
    if(data?.cycle)setBounds(data.cycle);
  },[data]);
  const cycle=data?.cycle||bounds;
  const {teamCycleTargets,teamCycleSummary}=buildTeamCycle(data?.frequency?.items,team);
  const invalid=Boolean(from&&to&&(from>to||from<cycle.start||to>cycle.end));
  useEffect(()=>{
    if(!from||!to||invalid)return;
    const timer=setTimeout(()=>setRange({from,to}),350);
    return ()=>clearTimeout(timer);
  },[from,to,invalid]);
  return <section className="manager-v2-team-cycle-panel" dir="rtl">
    <div className="cycle-range-form">
      <label className="field">من<input required type="date" value={from} min={cycle.start} max={cycle.end}
        onChange={e=>setFrom(e.target.value)}/></label>
      <label className="field">إلى<input required type="date" value={to} min={cycle.start} max={cycle.end}
        onChange={e=>setTo(e.target.value)}/></label>
      <small>حدود السايكل {cycle.start||'—'} إلى {cycle.end||'—'}</small>
    </div>
    {invalid&&<Notice kind="error">تاريخ البداية يجب أن يسبق أو يساوي تاريخ النهاية</Notice>}
    {error?<Notice kind="error">{error}</Notice>:!data?<Empty text="جارٍ تحميل تفاصيل السايكل..."/>:<>
      <DoctorCycleDetails scope="team" items={teamCycleTargets as ManagerRepTarget[]}
        model={{cycle:data.cycle,doctorProgress:teamCycleSummary}}/>
      {(['PHARMACY','HOSPITAL'] as const).map(type=><section key={type}>
        <h3>{type==='PHARMACY'?'صيدليات السايكل':'مشافي السايكل'}</h3>
        <Targets items={(data.otherTargets||[]).filter((row:ManagerRepTarget)=>row.type===type)}/>
      </section>)}
    </>}
  </section>;
}
