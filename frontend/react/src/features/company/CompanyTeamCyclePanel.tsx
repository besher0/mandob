import {useState} from 'react';
import {DoctorCycleDetails,Targets,type ManagerRepTarget} from '../../ManagerRepDetailsV2';
import {buildTeamCycle} from '../../teamCycle.mjs';
import {Notice,Empty} from '../../components/FormPrimitives';
import {useData} from '../../lib/dataHooks';
import type {Any} from '../../lib/legacyTypes';

export function CompanyTeamCyclePanel({team,refresh}:{team:Any;refresh:number}){
  const [from,setFrom]=useState(''),[to,setTo]=useState('');
  const [range,setRange]=useState({from:'',to:''});
  const [bounds,setBounds]=useState({start:'',end:''});
  const query=new URLSearchParams();
  if(range.from)query.set('from',range.from);
  if(range.to)query.set('to',range.to);
  const {data,error}=useData('/company/teams/'+encodeURIComponent(team.id)+'/cycle-details'+
    (query.size?'?'+query.toString():''),refresh);
  // Retain cycle bounds while a new filtered request is loading.
  const cycle=data?.cycle||bounds;
  const {teamCycleTargets,teamCycleSummary}=buildTeamCycle(data?.frequency?.items,team);
  const invalid=Boolean(from&&to&&from>to);
  function apply(reset=false){
    if(invalid&&!reset)return;
    if(data?.cycle)setBounds(data.cycle);
    if(reset){setFrom('');setTo('');setRange({from:'',to:''});}
    else setRange({from,to});
  }
  return <section className="manager-v2-team-cycle-panel" dir="rtl">
    <form className="toolbar" onSubmit={e=>{e.preventDefault();apply()}}>
      <label className="field">من<input type="date" value={from||cycle.start} min={cycle.start} max={to||cycle.end}
        onChange={e=>setFrom(e.target.value)}/></label>
      <label className="field">إلى<input type="date" value={to||cycle.end} min={from||cycle.start} max={cycle.end}
        onChange={e=>setTo(e.target.value)}/></label>
      <button className="btn" type="submit" disabled={invalid||!cycle.start}>عرض الفترة</button>
      <button className="btn secondary" type="button" onClick={()=>apply(true)}>السايكل كامل</button>
    </form>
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
