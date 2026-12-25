import {DoctorCycleDetails} from '../../ManagerRepDetailsV2';
import {buildTeamCycle} from '../../teamCycle.mjs';
import styles from '../../ManagerDashboardV2.module.css';
import {useEffect,useState} from 'react';
import {Notice,Empty} from '../../components/FormPrimitives';
import {CompanyV2ManagerEditor} from '../../ManagerV2Editors';
import type {Any} from '../../lib/legacyTypes';
import {post,patch} from '../../lib/appData';
import {useData} from '../../lib/dataHooks';
import {CompanyLegacyHead,companyWeekBounds,companyCity,companyCoverageTone,companyCoverageLabel,companyInitials} from './CompanyUi';
import {CompanyModal} from './CompanyModal';
import {CompanyRepresentativesTable} from './CompanyRepresentativesTable';
import {Teams} from '../teams/Teams';
import {CompanyEditRep,CompanyCreateUser} from '../users/Users';

function CompanyTeamsPage({refresh,done,user,governorate,mode='teams'}:Any){
  const {from,to}=companyWeekBounds();
  const [cityFilter,setCityFilter]=useState(governorate||'all');
  const [selectedTeamId,setSelectedTeamId]=useState<string|null>(null);
  const [cycleTeamId,setCycleTeamId]=useState('');
  const [addManager,setAddManager]=useState(false);
  const [existingManagerId,setExistingManagerId]=useState('');
  const [managerTeamIds,setManagerTeamIds]=useState<string[]>([]);
  const [assignTargetId,setAssignTargetId]=useState<string|null>(null);
  const [pendingManagerIds,setPendingManagerIds]=useState<Record<string,string>>({});
  const [managerChangeBusy,setManagerChangeBusy]=useState(false);
  const [managerChangeError,setManagerChangeError]=useState('');
  const [advanced,setAdvanced]=useState<'teams'|'users'|null>(null);
  const [editingRepId,setEditingRepId]=useState<string|null>(null);
  const {data:provinces}=useData('/provinces',refresh);
  const {data:teams,error:teamsError}=useData('/teams',refresh);
  const {data:users,error:usersError}=useData('/users',refresh);
  const {data:areas}=useData('/areas',refresh);
  const {data:analyticsSummary,error:analyticsError}=useData('/analytics/summary'+
    (cycleTeamId?'?teamId='+encodeURIComponent(cycleTeamId):''),refresh);
  const frequency=analyticsSummary?.frequency,coverage=analyticsSummary?.coverage;
  const {data:visits}=useData('/reports/visits?from='+from+'&to='+to,refresh);
  useEffect(()=>setCityFilter(governorate||'all'),[governorate]);
  const reps=(users||[]).filter((row:Any)=>row.role==='REP');
  const managers=(users||[]).filter((row:Any)=>row.role==='TEAM_MANAGER');
  const assignedIds=(manager:Any):string[]=>(manager.managedTeams?.length?
    manager.managedTeams.map((link:Any)=>link.teamId):
    manager.teamId?[manager.teamId]:[]);
  const managersFor=(teamId:string)=>managers.filter((manager:Any)=>
    assignedIds(manager).includes(teamId));
  const cities:string[]=[...new Set<string>([
    ...(provinces||[]).map((p:Any)=>p.name),
    ...(areas||[]).map((area:Any)=>companyCity(area))
  ].filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar'));
  // One legacy team may have representatives covering multiple cities.
  // Filtering by its FIRST city drops real teams from other city views.
  const teamCoverage=(teamId:string)=>(coverage?.teamTotals||[])
    .find((row:Any)=>row.groupKey==='team:'+teamId)?.coverage??0;
  const teamCities=(teamId:string):string[]=>[...new Set<string>(
    reps.filter((rep:Any)=>rep.teamId===teamId)
      .flatMap((rep:Any)=>(rep.repAreas||[]).map((link:Any)=>companyCity(link.area)))
      .filter((value:string)=>Boolean(value)&&value!=='غير محددة')
  )].sort((a,b)=>a.localeCompare(b,'ar'));
  const teamCity=(teamId:string)=>{
    const team=(teams||[]).find((row:Any)=>row.id===teamId);
    return team?.province?.name||teamCities(teamId).join('، ')||'غير محددة';
  };
  const visibleTeams=(teams||[]).filter((team:Any)=>
    cityFilter==='all'||team.province?.name===cityFilter||
      teamCities(team.id).includes(cityFilter));
  const repCoverage=(repId:string)=>{
    const rows=(frequency?.personalItems||[]).filter((row:Any)=>row.repId===repId);
    if(!rows.length)return null;
    const target=rows.reduce((sum:number,row:Any)=>sum+(Number(row.target)||0),0);
    const done=rows.reduce((sum:number,row:Any)=>sum+Math.min(Number(row.done)||0,Number(row.target)||0),0);
    return target?Math.min(100,Math.round(done/target*100)):0;
  };
  const selectedTeam=(teams||[]).find((team:Any)=>team.id===selectedTeamId);
  const selectedReps=reps.filter((rep:Any)=>rep.teamId===selectedTeamId);
  const selectedManagers=selectedTeamId?managersFor(selectedTeamId):[];
  const selectedManager=selectedManagers[0];
  const selectedVisits=(visits?.rows||[]).filter((visit:Any)=>visit.teamIdAtVisit===selectedTeamId);
  const selectedAttention=selectedReps.filter((rep:Any)=>{
    const pct=repCoverage(rep.id);return pct!==null&&pct<100;
  }).length;
  const [managerCity,setManagerCity]=useState('');
  const managerTeams=(teams||[]).filter((team:Any)=>
    !managerCity||team.province?.name===managerCity||teamCities(team.id).includes(managerCity));
  const displayManagerName=(teamId:string)=>managersFor(teamId).map((manager:Any)=>manager.name).join('، ')||'غير معيّن';
  async function replaceTeamManager(teamId:string){
    const managerId=pendingManagerIds[teamId];
    if(!managerId||managerChangeBusy)return;
    setManagerChangeBusy(true);setManagerChangeError('');
    try{
      await patch('/teams/'+teamId+'/manager',{
        managerId,expectedManagerIds:managersFor(teamId).map((manager:Any)=>manager.id)
      });
      setPendingManagerIds(previous=>{
        const next={...previous};delete next[teamId];return next;
      });
      done();
    }catch(error:Any){setManagerChangeError(error.message||'تعذر تغيير مدير الفريق');}
    finally{setManagerChangeBusy(false);}
  }
  const showAssignment=(teamId:string|null=null)=>{
    setAssignTargetId(teamId);setExistingManagerId('');
    setManagerTeamIds(teamId?[teamId]:[]);
    setAddManager(true);
  };
  const errors=[teamsError,usersError,analyticsError].filter(Boolean);

  if(cycleTeamId){
    const team=teams?.find((item:Any)=>item.id===cycleTeamId);
    const {teamCycleTargets,teamCycleSummary}=buildTeamCycle(frequency?.items,team||{id:cycleTeamId});
    return <div className="company-manager-parity">
      <div className={'manager-legacy-page manager-v2-team-detail-page '+styles.dashboardScope}>
        <button type="button" className="btn secondary manager-v2-team-back"
          onClick={()=>setCycleTeamId('')}>← العودة للفرق</button>
        {analyticsError||teamsError?<Notice kind="error">{analyticsError||teamsError}</Notice>:
          !frequency||!teams?<Empty text="جارٍ تحميل بيانات السايكل..."/>:
          !team?<Empty text="الفريق غير متاح"/>:<>
            <div className="manager-v2-team-detail-identity">
              <h2>{team.name}</h2><p>{teamCity(team.id)}</p>
            </div>
            <div className={styles.kpis} aria-label="ملخص أداء الفريق">
              {[[reps.filter((rep:Any)=>rep.teamId===team.id).length,'المندوبون'],
                [teamCoverage(team.id)+'%','التغطية'],[teamCycleSummary.uniqueDoctors,'الأطباء']]
                .map(([value,label])=><div key={label} className={styles.card+' '+styles.kpi}>
                  <strong>{value}</strong><span>{label}</span></div>)}
            </div>
            <section className="manager-v2-team-cycle-panel">
              <DoctorCycleDetails key={team.id} scope="team" items={teamCycleTargets}
                model={{cycle:{start:frequency.cycleStart||'—',end:frequency.cycleEnd||'—'},
                  doctorProgress:teamCycleSummary}}/>
            </section>
          </>}
      </div>
    </div>;
  }
  if(selectedTeam)return <div className="company-team-details-page">
    <button className="back-button" type="button" onClick={()=>setSelectedTeamId(null)}>→ العودة للفرق</button>
    <div className="team-details-head"><div className="team-details-title">
      <div className="team-avatar team-details-avatar">{selectedTeam.name.slice(0,2)}</div>
      <div><span>{teamCity(selectedTeam.id)}</span><h2>{selectedTeam.name}</h2>
        <p>مدير الفريق: {displayManagerName(selectedTeam.id)}</p></div></div></div>
    <div className="stats-grid team-details-stats">
      <article className="stat-card"><div className="stat-head"><span>التغطية</span></div>
        <strong>{teamCoverage(selectedTeam.id)}%</strong><div className="progress-track">
          <div className="progress-value" style={{width:teamCoverage(selectedTeam.id)+'%'}}/></div>
        <small>السايكل الحالي</small></article>
      <article className="stat-card"><div className="stat-head"><span>المندوبون</span></div>
        <strong>{selectedReps.length}</strong><small>ضمن الفريق</small></article>
      <article className="stat-card"><div className="stat-head"><span>زيارات الأسبوع</span></div>
        <strong>{selectedVisits.reduce((sum:number,row:Any)=>sum+(row.targetDetails?.length||0),0)}</strong>
        <small>جميع مندوبي الفريق</small></article>
      <article className="stat-card"><div className="stat-head"><span>بحاجة للمتابعة</span></div>
        <strong>{selectedAttention}</strong><small>أهداف فردية متأخرة إن وجدت</small></article>
    </div>
    <div className="team-details-grid">
      <section className="dashboard-card"><div className="card-heading"><div><h3>مدير الفريق</h3>
        <p>المسؤول عن متابعة الفريق</p></div></div>
        <div className="team-details-manager"><div className="manager-avatar">{companyInitials(selectedManager?.name||'TM')}</div>
          <div><strong>{displayManagerName(selectedTeam.id)}</strong><span>Team Manager</span></div></div>
      </section>
      <section className="dashboard-card"><div className="card-heading"><div><h3>الاختصاصات المستهدفة</h3>
        <p>الاختصاصات التابعة لخطة الفريق</p></div></div>
        <div className="team-specialties">{selectedTeam.specialties?.length?
          selectedTeam.specialties.map((item:Any)=><span className="team-specialty-chip" key={item.specialty}>{item.specialty}</span>):
          <span className="team-specialty-chip">لا توجد اختصاصات محددة</span>}</div>
      </section>
    </div>
    <section className="dashboard-card team-details-reps"><div className="card-heading"><div>
      <h3>مندوبي الفريق</h3><p>متابعة أداء المندوبين ضمن الفريق</p></div></div>
      <div className="simple-table company-team-reps-table"><div className="simple-table-head">
        <span>المندوب</span><span>المناطق</span><span>التغطية</span><span>الحالة</span></div>
        <div className="simple-table-body">{selectedReps.map((rep:Any)=>{
          const pct=repCoverage(rep.id);
          return <div className="simple-table-row" key={rep.id}>
            <span className="rep-table-user"><i className="rep-table-avatar">{rep.name.slice(0,1)}</i>
              <span><b>{rep.name}</b><small>{rep.username}</small></span></span>
            <span>{rep.repAreas?.map((link:Any)=>link.area?.name).filter(Boolean).join('، ')||'—'}</span>
            <strong>{pct===null?'—':pct+'%'}</strong>
            <span className={pct===null?'rep-status neutral':'rep-status '+companyCoverageTone(pct)}>
              {pct===null?(rep.active?'نشط':'موقوف'):companyCoverageLabel(pct)}</span>
          </div>})}</div></div>
    </section>
  </div>;

  return <div className="company-teams-page">
    <CompanyLegacyHead title={mode==='users'?'المندوبين':'الفرق ومدراء الفرق'} subtitle={mode==='users'?'إدارة مندوبي الشركة حسب المحافظة':'متابعة الفرق ومدراء الفرق حسب المحافظة'}
      actions={<>
        {mode==='users'?<button className="primary-button" type="button" onClick={()=>setAdvanced('users')}>+ إضافة مندوب</button>:<><button className="outline-button" type="button" onClick={()=>setAdvanced('teams')}>إدارة الفرق</button><button className="primary-button" type="button" onClick={()=>showAssignment()}>+ إضافة مدير فريق</button></>}
      </>}/>
    {errors.length>0&&<Notice kind="error">{errors[0]}</Notice>}
    {managerChangeError&&<Notice kind="error">{managerChangeError}</Notice>}
    <div className="teams-toolbar"><label className="simple-filter"><span>المحافظة</span>
      <select value={cityFilter} onChange={e=>setCityFilter(e.target.value)}>
        <option value="all">كل المحافظات</option>{cities.map(city=><option key={city} value={city}>{city}</option>)}
      </select></label></div>
    {mode==='teams'&&(!teams&&!teamsError?<Empty text="جارٍ تحميل الفرق..."/>:
      !visibleTeams.length?<Empty text="لا توجد فرق ضمن الفلتر الحالي"/>:
      <section className="company-v2-teams-panel" aria-label="الفرق ومدراء الفرق">
        <h3>الفرق ومدراء الفرق</h3>
        
        <div className="v2-table-wrap company-v2-team-table-wrap">
          <table className="v2-table company-v2-team-table">
            <thead><tr>
              <th scope="col">الفريق</th>
              <th scope="col">المحافظة</th>
              <th scope="col">المدير الحالي</th>
              <th scope="col">المندوبون</th>
              <th scope="col">تغيير المدير</th>
            </tr></thead>
            <tbody>{visibleTeams.map((team:Any)=>{
              const teamReps=reps.filter((rep:Any)=>rep.teamId===team.id);
              return <tr key={team.id}>
                <td><strong>{team.name}</strong><small>التغطية: {teamCoverage(team.id)}%</small>
                  <button className="text-button company-cycle-link" type="button"
                    onClick={()=>setCycleTeamId(team.id)}>تفاصيل السايكل</button></td>
                <td>{team.province?.name||team.governorate?.name||teamCity(team.id)}</td>
                <td>{displayManagerName(team.id)}</td>
                <td>{teamReps.length}</td>
                <td><div className="v2-inline-controls company-v2-row-actions">
                  <select aria-label={'تغيير مدير '+team.name}
                    value={pendingManagerIds[team.id]||''}
                    onChange={event=>setPendingManagerIds(previous=>({
                      ...previous,[team.id]:event.target.value
                    }))}>
                    <option value="">اختر مديراً</option>
                    {managers.filter((manager:Any)=>manager.active!==false).map((manager:Any)=>
                      <option key={manager.id} value={manager.id}>{manager.name}</option>)}
                  </select>
                  <button type="button" className="outline-button"
                    disabled={!pendingManagerIds[team.id]||managerChangeBusy}
                    onClick={()=>replaceTeamManager(team.id)}>
                    {managerChangeBusy?'جارٍ الحفظ...':'حفظ'}
                  </button>
                  <button type="button" className="outline-button"
                    onClick={()=>setSelectedTeamId(team.id)}>عرض الفريق</button>
                </div></td>
              </tr>;
            })}</tbody>
          </table>
        </div>
      </section>)}
    {mode==='users'&&<CompanyRepresentativesTable refresh={refresh} cityFilter={cityFilter}
      provinces={provinces} onEdit={(repId:string)=>{
        setEditingRepId(repId);setAdvanced('users');
      }}/>}

    {addManager&&<CompanyV2ManagerEditor
      managers={managers} cities={cities} city={managerCity} onCityChange={setManagerCity}
      existingManagerId={existingManagerId} onManagerChange={id=>{
        setExistingManagerId(id);
        const existing=managers.find((manager:Any)=>manager.id===id);
        setManagerTeamIds([...new Set([...assignedIds(existing||{}),
          ...(assignTargetId?[assignTargetId]:[])])]);
      }}
      teams={managerTeams.map((team:Any)=>({id:team.id,name:team.name,
        subtitle:team.province?.name||teamCity(team.id)}))}
      selectedTeamIds={managerTeamIds} onTeamsChange={setManagerTeamIds}
      onClose={()=>{setAddManager(false);setManagerCity('');setExistingManagerId('');setAssignTargetId(null)}}
      onSave={async values=>{
        if(!managerTeamIds.length)throw Error('اختر فريقاً واحداً على الأقل');
        if(existingManagerId){
          await patch('/users/'+existingManagerId+'/manager-teams',{teamIds:managerTeamIds});
        }else{
          await post('/users',{...values,role:'TEAM_MANAGER',teamIds:managerTeamIds,areaIds:[]});
        }
        setAddManager(false);setManagerCity('');setExistingManagerId('');
        setManagerTeamIds([]);setAssignTargetId(null);done();
      }}/>}
    {advanced==='users'&&!editingRepId&&<CompanyCreateUser refresh={refresh}
      onClose={()=>{setAdvanced(null);setEditingRepId(null)}}
      done={()=>{setAdvanced(null);setEditingRepId(null);done();}}/>}
    {advanced==='users'&&editingRepId&&<CompanyEditRep key={editingRepId} repId={editingRepId} refresh={refresh}
      onClose={()=>{setAdvanced(null);setEditingRepId(null)}}
      done={()=>{setAdvanced(null);setEditingRepId(null);done();}}/>}
    <CompanyModal open={advanced==='teams'} title="إدارة الفرق"

      onClose={()=>{setAdvanced(null);setEditingRepId(null)}} wide
      variant={advanced==='teams'?'company-team-management-modal':''}>
      <div className="company-embedded-v2">
        <Teams refresh={refresh} done={done} onCreated={()=>setAdvanced(null)} managementModal/></div>
    </CompanyModal>
  </div>;
}

export {CompanyTeamsPage};
