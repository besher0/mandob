import {useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {Notice,Empty} from '../../components/FormPrimitives';
import {DoctorCycleDetails} from '../../ManagerRepDetailsV2';
import {ManagerV2TeamEditor,ManagerV2TeamMembers} from '../../ManagerV2Editors';
import managerV2Styles from '../../ManagerDashboardV2.module.css';
import type {Any} from '../../lib/legacyTypes';
import {post,patch} from '../../lib/appData';
import {useData} from '../../lib/dataHooks';
import {ManagerLegacyHead} from './ManagerUi';
import {useCloseOnEscape} from '../../hooks/useCloseOnEscape';

function LegacyManagerTeamsPage({refresh,done,navigateTo}:Any){
  const {data:assignments,error}=useData('/manager/assigned-teams',refresh);
  const teams=assignments?.teams;
  const [teamActionError,setTeamActionError]=useState('');
  const [teamSwitchBusy,setTeamSwitchBusy]=useState(false);
  const {data:users}=useData('/users',refresh);
  const {data:products}=useData('/products',refresh);
  const {data:specialties}=useData('/specialties',refresh);
  const [teamParams,setTeamParams]=useSearchParams();
  const detailedTeamId=teamParams.get('teamId');
  // Only load active-team analytics when its session-scoped selection is confirmed.
  const {data:detailedAnalytics,error:detailedError}=useData(
    detailedTeamId&&assignments?.activeTeamId===detailedTeamId?
      '/analytics/summary':null,refresh);
  const {data:cycleSettings}=useData(detailedTeamId?'/settings':null,refresh);
  const [creating,setCreating]=useState(false);
  const [editing,setEditing]=useState<string|null>(null);
  const [managing,setManaging]=useState<string|null>(null);
  useCloseOnEscape(Boolean(creating||editing||managing),()=>{
    if(managing)setManaging(null);
    else if(editing)setEditing(null);
    else setCreating(false);
  });
  const reps=(users||[]).filter((row:Any)=>row.role==='REP');
  const team=(teams||[]).find((row:Any)=>row.id===editing);
  async function chooseTeam(teamId:string,action:'edit'|'manage'|'detail'){
    if(teamSwitchBusy)return;
    setTeamActionError('');setTeamSwitchBusy(true);
    try{
      if(assignments?.activeTeamId!==teamId){
        await post('/manager/active-team',{teamId});
        done();
      }
      if(action==='edit')setEditing(teamId);
      else if(action==='manage')setManaging(teamId);
      else setTeamParams({teamId});
    }catch(e:Any){setTeamActionError(e.message||'تعذر اختيار الفريق');}
    finally{setTeamSwitchBusy(false);}
  }
  const detailedTeam=(teams||[]).find((row:Any)=>row.id===detailedTeamId);
  const detailedDoctorRows=assignments?.activeTeamId===detailedTeamId?
    (detailedAnalytics?.frequency?.items||[]).filter((row:Any)=>
      row.teamId===detailedTeamId):[];
  const teamCycleTargets=detailedDoctorRows.map((row:Any)=>{
    const requiredVisits=Math.max(0,Number(row.target)||0);
    const completedVisits=Math.max(0,Number(row.done)||0);
    const rawAreas=row.area&&typeof row.area==='object'?[row.area]:
      row.area?[{id:'area:'+row.area,name:row.area}]:[];
    const specialty=String(row.specialty||'بلا اختصاص');
    return {
      key:'DOCTOR:'+row.id,id:row.id,type:'DOCTOR',name:row.name,
      repId:'',repName:(row.representatives||[])
        .map((r:Any)=>r.name).filter(Boolean).join('، ')||'—',
      teamId:detailedTeamId,teamName:detailedTeam?.name||'—',
      classCode:row.grade||'—',specialtyId:specialty,
      specialties:[specialty],areas:rawAreas,
      requiredVisits,completedVisits,
      remainingVisits:Math.max(0,requiredVisits-completedVisits),
      coverage:requiredVisits?Math.min(100,Math.round(completedVisits/requiredVisits*100)):0,
      progressStatus:completedVisits===0?'UNVISITED':
        completedVisits>=requiredVisits?'COMPLETE':'INCOMPLETE',
      lastVisit:row.lastVisit||null
    };
  });
  const teamCycleSummary={
    uniqueDoctors:new Set(teamCycleTargets.map((row:Any)=>row.id)).size,
    assignments:teamCycleTargets.length,
    unvisited:teamCycleTargets.filter((row:Any)=>row.progressStatus==='UNVISITED').length,
    incomplete:teamCycleTargets.filter((row:Any)=>row.progressStatus==='INCOMPLETE').length,
    complete:teamCycleTargets.filter((row:Any)=>row.progressStatus==='COMPLETE').length
  };
  if(detailedTeamId){
    return <div className={'manager-legacy-page manager-v2-team-detail-page '+managerV2Styles.dashboardScope}>
      <button className="btn secondary manager-v2-team-back" type="button"
        onClick={()=>setTeamParams({})}>← العودة للفرق</button>
      {!detailedTeam?<Notice kind="error">هذا الفريق غير مسند لحسابك.</Notice>:<>
        <div className="manager-v2-team-detail-identity">
          <h2>{detailedTeam.name}</h2>
          <p>{detailedTeam.provinceNames?.join('، ')||'المحافظة غير محددة'}</p>
        </div>
        <div className={managerV2Styles.kpis} aria-label="ملخص أداء الفريق">
          {([
            [detailedTeam.users?.length??0,'المندوبون'],
            [(Number(detailedTeam.coverage)||0)+'%','التغطية'],
            [assignments?.activeTeamId===detailedTeamId&&detailedAnalytics?
              teamCycleSummary.uniqueDoctors:'—','الأطباء']
          ] as const).map(([value,label])=>
            <div className={`${managerV2Styles.card} ${managerV2Styles.kpi}`}
              key={label}><strong>{value}</strong><span>{label}</span></div>)}
        </div>
        {detailedError&&<Notice kind="error">{detailedError}</Notice>}
        {assignments?.activeTeamId!==detailedTeamId?
          <Empty text="جارٍ اختيار الفريق المصرّح به..."/>:
        !detailedAnalytics&&!detailedError?
          <Empty text="جارٍ تحميل بيانات السايكل..."/>:
        <section className="manager-v2-team-cycle-panel">
          <DoctorCycleDetails
            key={detailedTeamId}
            items={teamCycleTargets as Any}
            model={{
              cycle:{start:String(cycleSettings?.cycleStart||'—').slice(0,10),
                end:String(cycleSettings?.cycleEnd||'—').slice(0,10)},
              doctorProgress:teamCycleSummary
            } as Any}
            scope="team"/>
        </section>}
      </>}
    </div>;
  }
  return <div className="manager-legacy-page">
    <ManagerLegacyHead title="الفرق"
      subtitle="إدارة اختصاصات وأصناف الفرق المعينة لك ومتابعة مندوبيها"/>
    <div className={managerV2Styles.editorActions}>
      <button className={managerV2Styles.btn} type="button"
        onClick={()=>setCreating(true)}>+ إضافة فريق</button>
    </div>
    {error&&<Notice kind="error">{error}</Notice>}
    {teamActionError&&<Notice kind="error">{teamActionError}</Notice>}
    <section className="manager-v2-teams-panel" aria-label="فرقي">
      {!teams&&!error?<Empty text="جارٍ تحميل الفرق..."/>:!teams?.length?<Empty/>:
      <div className="manager-v2-team-card-grid">
        {teams.map((item:Any)=>{
          const members=item.users||reps.filter((rep:Any)=>rep.teamId===item.id);
          const specialtyText=item.specialties?.map((x:Any)=>x.specialty).filter(Boolean).join('، ')||'غير محددة';
          const productText=item.products?.map((x:Any)=>x.product?.name).filter(Boolean).join('، ')||'غير محددة';
          const province=item.provinceNames?.join('، ')||item.province?.name||'المحافظة غير محددة';
          return <article className="card manager-v2-team-card" key={item.id}>
            <h3>{item.name}</h3>
            <p className="muted">{province}</p>
            <p>الاختصاصات: {specialtyText}</p>
            <p>الأصناف: {productText}</p>
            <p>المندوبون: {members.length}</p>
            <button type="button" className="btn manager-v2-team-detail-link"
              disabled={teamSwitchBusy} onClick={()=>chooseTeam(item.id,'detail')}>
              تفاصيل الفريق والسايكل</button>
            <div className="manager-v2-team-coverage">
              <b>التغطية</b><b>{item.coverage??0}%</b></div>
            <progress max={100} value={item.coverage??0}/>
            <div className="manager-v2-team-actions">
              <button className="btn secondary" type="button" disabled={teamSwitchBusy}
                onClick={()=>chooseTeam(item.id,'edit')}>تعديل الفريق</button>
              <button className="btn secondary" type="button" disabled={teamSwitchBusy}
                onClick={()=>chooseTeam(item.id,'manage')}>إدارة المندوبين</button>
            </div>
          </article>;
        })}
      </div>}
    </section>
    {creating&&<ManagerV2TeamEditor key="create-team"
      products={products||[]} specialties={specialties||[]}
      onClose={()=>setCreating(false)}
      onSave={async payload=>{
        await post('/manager/teams',payload);
        setCreating(false);done();
      }}/>}
    {team&&<ManagerV2TeamEditor key={team.id} team={team}
      products={products||[]} specialties={specialties||[]}
      onClose={()=>setEditing(null)}
      onSave={async payload=>{
        await patch('/manager/team',payload);
        setEditing(null);done();
      }}/>}
    {managing&&<ManagerV2TeamMembers
      key={managing} team={(teams||[]).find((x:Any)=>x.id===managing)||{}}
      reps={reps.filter((rep:Any)=>rep.teamId===managing)}
      onClose={()=>setManaging(null)}
      onRep={id=>{
        setManaging(null);navigateTo('users',{repId:id});
      }}
      onAdd={()=>{
        setManaging(null);navigateTo('users',{create:'1'});
      }}/>}
  </div>;
}

export {LegacyManagerTeamsPage};
