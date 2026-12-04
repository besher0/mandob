import {useEffect,useState} from 'react';
import {useNavigate,useSearchParams} from 'react-router-dom';
import {Notice,Empty,Form} from '../../components/FormPrimitives';
import {ManagerRepDetailsV2} from '../../ManagerRepDetailsV2';
import {ManagerV2RepEditor} from '../../ManagerV2Editors';
import {routePath} from '../../routing.mjs';
import type {Any} from '../../lib/legacyTypes';
import {post,patch} from '../../lib/appData';
import {today} from '../../lib/formValues';
import {useData} from '../../lib/dataHooks';
import {ManagerLegacyHead,managerInitials} from './ManagerUi';
import {ManagerVisitDetailsModal} from './ManagerVisitsPage';
import {useCloseOnEscape} from '../../hooks/useCloseOnEscape';

function LegacyManagerTeamPage({refresh,user,done}:Any){
  const navigate=useNavigate();
  const {data:users,error:usersError}=useData('/users',refresh);
  const {data:activity,error:activityError}=useData(
    '/manager/team-weekly-activity?onDate='+today(),refresh);
  const {data:areas}=useData('/areas',refresh);
  const {data:settings}=useData('/settings',refresh);
  const {data:specialties}=useData('/specialties',refresh);
  const {data:teamAssignments,error:teamOptionsError}=useData('/manager/assigned-teams',refresh);
  const availableTeams=teamAssignments?.teams;
  const [urlParams,setUrlParams]=useSearchParams();
  const selected=urlParams.get('repId');
  const fromDashboard=urlParams.get('from')==='dashboard';
  const [search,setSearch]=useState(''),[areaFilter,setAreaFilter]=useState('');
  const [statusFilter,setStatusFilter]=useState('all');
  const [statusBusy,setStatusBusy]=useState<string|null>(null);
  const [statusError,setStatusError]=useState('');
  const [statusOverrides,setStatusOverrides]=useState<Record<string,boolean>>({});
  useEffect(()=>{setStatusOverrides({});},[users]);
  const toggleRepStatus=async(rep:Any)=>{
    if(statusBusy)return;
    setStatusBusy(rep.id);setStatusError('');
    try{
      await patch('/manager/reps/'+encodeURIComponent(rep.id),{active:!rep.active});
      setStatusOverrides(prev=>({...prev,[rep.id]:!rep.active}));
      done();
    }catch(error:unknown){setStatusError(error instanceof Error?error.message:'تعذر تغيير حالة المندوب');}
    finally{setStatusBusy(null);}
  };
  const [createOpen,setCreateOpen]=useState(urlParams.get('create')==='1'),
    [editOpen,setEditOpen]=useState(urlParams.get('edit')==='1');
  const [createMode,setCreateMode]=useState<'TEAM'|'CUSTOM'>('TEAM');
  const [editMode,setEditMode]=useState<'TEAM'|'CUSTOM'>('TEAM');
  const [areasOpen,setAreasOpen]=useState(false),[visitPeriod,setVisitPeriod]=useState('cycle');
  const [visitType,setVisitType]=useState('all');
  useCloseOnEscape(Boolean(editOpen||areasOpen||createOpen),()=>{
    if(editOpen)setEditOpen(false);
    else if(areasOpen)setAreasOpen(false);
    else setCreateOpen(false);
  });
  const {data:detail,error:detailError}=useData(
    selected?'/manager/reps/'+encodeURIComponent(selected)+'/detail?period='+
      visitPeriod+'&onDate='+today():null,refresh);
  const {data:v2Targets,error:v2TargetsError}=useData(
    selected?'/manager/reps/'+encodeURIComponent(selected)+'/v2-targets':null,refresh);
  const reps=(users||[]).filter((rep:Any)=>rep.role==='REP').map((rep:Any)=>({...rep,active:statusOverrides[rep.id]??rep.active}));
  const weekCounts=new Map<string,number>((activity?.perRep||[]).map((row:Any)=>[
    row.repId,Number(row.count)||0]));
  const lastDates=new Map<string,string>((activity?.lastByRep||[]).map((row:Any)=>[
    row.repId,row.lastVisit]));
  const workingDays=new Set<number>(Array.isArray(settings?.workingDays)?
    settings.workingDays:[0,1,2,3,4,6]);
  let elapsedWorkingDays=0;
  if(activity?.start){
    const startDate=new Date(activity.start+'T00:00:00Z');
    const endDate=new Date(today()+'T00:00:00Z');
    for(let i=0;i<7;i++){
      const date=new Date(startDate);date.setUTCDate(startDate.getUTCDate()+i);
      if(date>endDate)break;
      if(workingDays.has(date.getUTCDay()))elapsedWorkingDays++;
    }
  }
  const targetFor=(rep:Any)=>Number(rep.dailyTarget||8)*elapsedWorkingDays;
  const progressFor=(rep:Any)=>{
    if(!activity||!elapsedWorkingDays)return null;
    const target=targetFor(rep),done=weekCounts.get(rep.id)||0;
    return target?Math.min(100,Math.round(done/target*100)):0;
  };
  const shown=reps.filter((rep:Any)=>{
    const q=search.trim().toLocaleLowerCase();
    if(q&&![rep.name,rep.username,...(rep.repAreas||[]).map((x:Any)=>x.area?.name)]
      .join(' ').toLocaleLowerCase().includes(q))return false;
    if(areaFilter&&!(rep.repAreas||[]).some((link:Any)=>link.areaId===areaFilter))return false;
    if(statusFilter==='active'&&!rep.active)return false;
    if(statusFilter==='inactive'&&rep.active)return false;
    if(statusFilter==='attention'&&(progressFor(rep)===null||
      (progressFor(rep)||0)>=100))return false;
    return true;
  });
  const average=shown.length&&activity?Math.round(shown.reduce((sum:number,rep:Any)=>
    sum+(progressFor(rep)||0),0)/shown.length):null;
  const selectedRep=reps.find((rep:Any)=>rep.id===selected);
  const activeRepTeam=(availableTeams||[]).find((item:Any)=>item.id===user.teamId)||availableTeams?.[0]||null;
  const selectRep=(id:string|null)=>{
    setEditOpen(false);setAreasOpen(false);setVisitPeriod('cycle');setVisitType('all');
    setUrlParams(id?{repId:id}:{});
  };
  const allAreas=areas||[];
  const scopedAreaCheckboxes=(values:string[])=><div className="manager-check-grid">
    {allAreas.length?allAreas.map((area:Any)=><label key={area.id} className="manager-check-row">
      <input type="checkbox" name="areaId" value={area.id}
        defaultChecked={values.includes(area.id)}/>{area.name}
    </label>):<Empty text="لم يتم توزيع مناطق على الفريق بعد"/>}
  </div>;
  const chooseAreaIds=(fd:FormData)=>fd.getAll('areaId').map(String);
  if(selected){
    return <div className="manager-legacy-page manager-rep-full-page manager-rep-v2-detail" data-source={fromDashboard?'dashboard':'team'}>
      {detailError&&<Notice kind="error">{detailError}</Notice>}
      {v2TargetsError&&<Notice kind="error">{v2TargetsError}</Notice>}
      {!selectedRep&&!detail?.rep&&!usersError&&
        <Empty text="هذا المندوب غير موجود ضمن فريقك"/>}
      {(selectedRep||detail?.rep)&&<>
        <ManagerRepDetailsV2
          key={selected}
          rep={selectedRep||detail.rep}
          targets={v2Targets}
          detail={detail}
          onBack={()=>fromDashboard?
            navigate(routePath('TEAM_MANAGER','dashboard')):selectRep(null)}
          backLabel={fromDashboard?'العودة للوحة التحكم':'العودة للفريق'}
          onEdit={()=>{
            setEditMode((selectedRep?.specialtyMode||'TEAM')==='CUSTOM'?'CUSTOM':'TEAM');
            setEditOpen(true);
          }}
          onManageAreas={()=>setAreasOpen(true)}
          renderVisitDetails={(visit,onClose)=><ManagerVisitDetailsModal selected={visit} onClose={onClose}/>}
        />
        {editOpen&&!activeRepTeam&&<Notice kind={teamOptionsError?'error':'info'}>
          {teamOptionsError||'جارٍ تحميل بيانات الفريق المحدد...'}</Notice>}
        {editOpen&&activeRepTeam&&<ManagerV2RepEditor key={selected} rep={selectedRep||detail?.rep}
          team={activeRepTeam} managerTeams={availableTeams} areas={allAreas} specialties={specialties||[]}
          onClose={()=>setEditOpen(false)}
          onSave={async payload=>{
            await patch('/manager/reps/'+encodeURIComponent(selected),payload);
            setEditOpen(false);
            if(payload.teamId&&payload.teamId!==activeRepTeam.id)selectRep(null);
            done();
          }}/>}
        {areasOpen&&<div className="modal-backdrop show manager-inline-modal">
          <div className="modal" role="dialog" aria-modal="true" aria-label="توزيع مناطق المندوب"><div className="modal-head"><h3>توزيع مناطق المندوب</h3>
            <button className="close-btn" type="button" onClick={()=>setAreasOpen(false)}>✕</button></div>
            
            <Form onSave={async(fd:FormData)=>{
              await patch('/manager/reps/'+encodeURIComponent(selected),
                {areaIds:chooseAreaIds(fd)});
              setAreasOpen(false);done();
            }}>{scopedAreaCheckboxes((selectedRep?.repAreas||detail?.rep?.repAreas||[])
                .map((link:Any)=>link.areaId))}
            </Form>
          </div>
        </div>}
      </>}
    </div>;
  }
  return <div className="manager-legacy-page">
    <ManagerLegacyHead title="إدارة الفريق"
      subtitle="متابعة أعضاء الفريق وتوزيع المناطق والاختصاصات"
      actions={<button className="btn" type="button"
        onClick={()=>{setCreateMode('TEAM');setCreateOpen(true)}}>+ إضافة مندوب</button>}/>
    <div className="manager-v2-roster-toolbar" role="search">
      <input className="manager-v2-roster-search" value={search}
        aria-label="بحث في قائمة المندوبين" placeholder="ابحث بالاسم أو الاختصاص…"
        onChange={event=>setSearch(event.target.value)}/>
      <details className="manager-v2-roster-more">
        <summary>الفلاتر{areaFilter||statusFilter!=='all'?' •':''}</summary>
        <div className="manager-v2-roster-filter-menu">
          <label>المنطقة
            <select value={areaFilter} aria-label="فلتر المنطقة"
              onChange={e=>setAreaFilter(e.target.value)}>
              <option value="">كل المناطق</option>{allAreas.map((area:Any)=>
                <option value={area.id} key={area.id}>{area.name}</option>)}
            </select>
          </label>
          <label>الحالة
            <select value={statusFilter} aria-label="فلتر الحالة"
              onChange={e=>setStatusFilter(e.target.value)}>
              <option value="all">كل الحالات</option><option value="active">نشط</option>
              <option value="inactive">موقوف</option><option value="attention">يحتاج متابعة</option>
            </select>
          </label>
          {(areaFilter||statusFilter!=='all')&&<button className="btn secondary"
            type="button" onClick={()=>{setAreaFilter('');setStatusFilter('all')}}>
            إلغاء الفلاتر</button>}
        </div>
      </details>
    </div>
    {(usersError||activityError||statusError)&&<Notice kind="error">{usersError||activityError||statusError}</Notice>}
    <div className="stats-row manager-two-stats">
      <div className="card small-stat"><span>إجمالي الفريق</span><strong>{reps.length}</strong></div>
      <div className="card small-stat"><span>متوسط الإنجاز الأسبوعي</span>
        <strong>{average===null?'—':average+'%'}</strong></div>
    </div>
    <div className="card table-card manager-table-card manager-v2-roster-table">
      {!users&&!usersError?<Empty text="جارٍ تحميل الفريق..."/>:!shown.length?<Empty/>:
      <table><thead><tr><th>المندوب</th><th>المناطق</th>
        <th title="عدد زيارات الأسبوع">الزيارات</th>
        <th title="تحقيق هدف الزيارات الأسبوعي">تحقيق الخطة</th>
        <th>آخر نشاط</th><th>الحالة</th><th>التفاصيل</th></tr></thead>
        <tbody>{shown.map((rep:Any)=><tr key={rep.id}>
          <td><div className="rep manager-rep-cell"><div className="avatar">
            {managerInitials(rep.name)}</div><div><b>{rep.name}</b><small>{rep.username}</small></div></div></td>
          <td>{rep.repAreas?.map((link:Any)=>link.area?.name).filter(Boolean).join('، ')||'—'}</td>
          <td>{activity?weekCounts.get(rep.id)||0:'—'}</td>
          <td><div className="manager-progress-cell"><div className="progress">
            <i style={{width:(progressFor(rep)||0)+'%'}}/></div>
            <strong>{progressFor(rep)===null?'—':progressFor(rep)+'%'}</strong></div></td>
          <td>{lastDates.get(rep.id)||'لا يوجد نشاط'}</td>
          <td className="manager-roster-status-cell">
            <button type="button" disabled={statusBusy!==null} onClick={()=>void toggleRepStatus(rep)}
              style={{cursor:statusBusy?'wait':'pointer',fontFamily:'inherit'}}
              className={'manager-roster-status '+(rep.active?
              'manager-roster-status-active':'manager-roster-status-inactive')}
              aria-label={'حالة المندوب: '+(rep.active?'نشط':'غير نشط')}>
              {rep.active?'نشط':'غير نشط'}
            </button>
          </td>
          <td><div className="manager-card-actions">
            <button className="btn secondary" type="button" onClick={()=>{
              selectRep(rep.id);setEditOpen(true);}}>تعديل</button>
            <button className="btn" type="button"
              onClick={()=>selectRep(rep.id)}>عرض التفاصيل</button></div></td>
        </tr>)}</tbody></table>}
    </div>
    {createOpen&&!activeRepTeam&&<Notice kind={teamOptionsError?'error':'info'}>
      {teamOptionsError||'جارٍ تحميل الفريق المحدد قبل إنشاء المندوب...'}</Notice>}
    {createOpen&&activeRepTeam&&<ManagerV2RepEditor key="new-rep" rep={null}
      team={activeRepTeam} managerTeams={availableTeams} areas={allAreas} specialties={specialties||[]}
      onClose={()=>{
        setCreateOpen(false);
        if(urlParams.get('create'))setUrlParams({});
      }}
      onSave={async payload=>{
        await post('/manager/reps',payload);
        setCreateOpen(false);
        if(urlParams.get('create'))setUrlParams({});
        done();
      }}/>}
  </div>;
}

export {LegacyManagerTeamPage};
