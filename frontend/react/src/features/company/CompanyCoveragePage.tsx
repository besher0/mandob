import {lazy,useState} from 'react';
import {Notice,Empty} from '../../components/FormPrimitives';
import {companyAreaScope} from '../../companyAreaCoverage.mjs';
import type {Any} from '../../lib/legacyTypes';
import {useData} from '../../lib/dataHooks';
import {CompanyLegacyHead,companyCity,companyCoverageTone,companyCoverageLabel} from './CompanyUi';
import {CompanyModal} from './CompanyModal';
import {Frequency} from '../analytics/Frequency';

const Directory=lazy(()=>import('../directory/Directory').then(module=>({default:module.Directory})));

function CompanyCoveragePage({refresh,done,user,governorate='all'}:Any){
  const [managing,setManaging]=useState(false);
  const [teamId,setTeamId]=useState('');
  const {data:analyticsSummary,error:analyticsError}=useData('/analytics/summary'+
    (teamId?'?teamId='+encodeURIComponent(teamId):''),refresh);
  const frequency=analyticsSummary?.frequency,coverage=analyticsSummary?.coverage;
  const {data:areas,error:areasError}=useData('/areas',refresh);
  const {data:users,error:usersError}=useData('/users',refresh);
  const {data:teams,error:teamsError}=useData('/teams',refresh);
  const [goalsOpen,setGoalsOpen]=useState(false);
  const [areaSearch,setAreaSearch]=useState('');
  const [areaStatus,setAreaStatus]=useState('all');
  const [areaLimit,setAreaLimit]=useState(12);
  const areaById=new Map((areas||[]).map((area:Any)=>[area.id,area]));
  const {teamTotals,rows:areaRows,members:reps,visible,stats:areaStats,unattributed}=companyAreaScope(
    areas||[],coverage,(users||[]).filter((row:Any)=>row.role==='REP'),teamId);
  const selectedTeam=teams?.find((team:Any)=>team.id===teamId);
  const companyTarget=teamTotals.reduce((sum:number,row:Any)=>sum+(Number(row.target)||0),0);
  const companyDone=teamTotals.reduce((sum:number,row:Any)=>sum+Math.min(Number(row.done)||0,Number(row.target)||0),0);
  const companyPct=companyTarget?Math.min(100,Math.round(companyDone/companyTarget*100)):0;
  const governorates:string[]=[...new Set<string>(visible.map((area:Any)=>companyCity(area)))].sort((a,b)=>a.localeCompare(b,'ar'));
  const govRows=governorates.filter(city=>governorate==='all'||city===governorate).map(city=>{
    const ids=new Set(visible.filter((area:Any)=>companyCity(area)===city).map((area:Any)=>area.id));
    const rows=areaRows.filter((row:Any)=>ids.has(row.areaId));
    const target=rows.reduce((sum:number,row:Any)=>sum+(Number(row.target)||0),0);
    const done=rows.reduce((sum:number,row:Any)=>sum+Math.min(Number(row.done)||0,Number(row.target)||0),0);
    const cityReps=reps.filter((rep:Any)=>(rep.repAreas||[]).some((link:Any)=>ids.has(link.areaId||link.area?.id)));
    const teamIds=new Set([...cityReps.map((rep:Any)=>rep.teamId),
      ...rows.map((row:Any)=>row.teamId)].filter(Boolean));
    return {city,reps:cityReps.length,teams:teamIds.size,target,done,
      remaining:Math.max(0,target-done),
      coverage:target?Math.min(100,Math.round(done/target*100)):0};
  });
  const allLowAreaRows=areaStats.filter((row:Any)=>
    row.target>0&&row.coverage<60&&
    (governorate==='all'||row.city===governorate))
    .sort((a:Any,b:Any)=>a.coverage-b.coverage);
  const lowAreaRows=allLowAreaRows.slice(0,8);
  const query=areaSearch.trim().toLocaleLowerCase('ar');
  const filteredAreaRows=areaStats.filter((row:Any)=>{
    if(governorate!=='all'&&row.city!==governorate)return false;
    if(areaStatus==='low'&&!(row.target>0&&row.coverage<60))return false;
    if(areaStatus==='complete'&&!(row.target>0&&row.coverage===100))return false;
    if(areaStatus==='unassigned'&&row.target!==0)return false;
    if(query&&!([row.areaName,row.city,...row.groups.map((group:Any)=>group.name)]
      .join(' ').toLocaleLowerCase('ar').includes(query)))return false;
    return true;
  });
  const shownAreaRows=filteredAreaRows.slice(0,areaLimit);
  const errors=[analyticsError,areasError,usersError,teamsError].filter(Boolean);
  return <div className="company-coverage-page company-coverage-legacy">
    <div className="workspace-tabs" role="group" aria-label="المناطق">
      <button type="button" aria-pressed={!managing} onClick={()=>setManaging(false)}>تغطية المناطق</button>
      <button type="button" aria-pressed={managing} onClick={()=>setManaging(true)}>إدارة المناطق ومجموعاتها</button>
    </div>
    {managing?<div className="company-embedded-v2">
      <Directory kind="areas" refresh={refresh} done={done} user={user}/>
    </div>:<>
    <CompanyLegacyHead title="تغطية المناطق" subtitle="إنجاز الزيارات المطلوبة في السايكل الحالي"
      actions={<div className="cycle-badge"><span>السايكل الحالي</span>
        <strong>{coverage?.cycleStart||frequency?.cycleStart||'—'} — {coverage?.cycleEnd||frequency?.cycleEnd||'—'}</strong></div>}/>
    {errors.length>0&&<Notice kind="error">{errors[0]}</Notice>}
    <label className="field company-coverage-team-filter">الفريق
      <select value={teamId} onChange={event=>{setTeamId(event.target.value);setAreaLimit(12);}}>
        <option value="">كل الفرق</option>
        {(teams||[]).map((team:Any)=><option key={team.id} value={team.id}>{team.name}</option>)}
      </select>
    </label>
    {!coverage||!areas||!users?(!errors.length&&<Empty text="جارٍ تحميل إحصائيات المناطق..."/>):<>
    <div className="coverage-overview">
      <article className="coverage-main-card"><div><span>{teamId?'تغطية '+(selectedTeam?.name||'الفريق'):'تغطية الشركة'}</span>
        <strong>{companyTarget?companyPct+'%':'دون هدف'}</strong>
        <small>إجمالي التغطية في كل المحافظات</small></div>
        <div className="coverage-main-progress"><div className="progress-track">
          <div className="progress-value" style={{width:companyPct+'%'}}/></div></div></article>
      <article className="coverage-summary-card"><span>الزيارات المنجزة</span><strong>{companyDone}</strong>
        <small>من أصل {companyTarget} زيارة مطلوبة</small></article>
      <article className="coverage-summary-card"><span>بحاجة للمتابعة</span><strong>{allLowAreaRows.length}</strong>
        <small>مناطق تغطيتها أقل من 60%</small></article>
    </div>
    <div className="section-heading"><div><h3>التغطية حسب المحافظة</h3>
      <p>مقارنة أداء المحافظات في السايكل الحالي</p></div></div>
    <div className="coverage-governorates">{govRows.map((row:Any)=>
      <div className="coverage-row-card" key={row.city}><div className="coverage-row-name">
        <div className="governorate-icon">{row.city.slice(0,1)}</div><div><strong>{row.city}</strong>
          <span>{row.reps} مندوب • {row.teams} فرق</span></div></div>
        <div className="coverage-row-progress"><span>التغطية</span><strong>{row.target?row.coverage+'%':'دون هدف'}</strong>
          <div className="progress-track"><div className="progress-value" style={{width:row.coverage+'%'}}/></div>
          <small className="company-coverage-targets">المنجز {row.done} / المطلوب {row.target} • المتبقي {row.remaining}</small></div>
        <span className={'performance-badge '+companyCoverageTone(row.coverage)}>{row.target?companyCoverageLabel(row.coverage):'دون هدف'}</span>
      </div>)}</div>
    
    <section className="company-area-coverage-section" aria-label="إحصائيات كل منطقة">
      <div className="section-heading company-area-heading"><div>
        <h3>إحصائيات كل منطقة</h3>
        
      </div><span className="company-area-count">{filteredAreaRows.length} منطقة</span></div>
      <div className="company-area-coverage-toolbar" role="search"
        aria-label="فلاتر إحصائيات المناطق">
        <label>بحث عن المنطقة أو الفريق
          <input type="search" value={areaSearch} placeholder="اسم المنطقة أو المحافظة أو الفريق"
            onChange={event=>{setAreaSearch(event.target.value);setAreaLimit(12);}}/>
        </label>
        <label>حالة التغطية
          <select value={areaStatus} onChange={event=>{
            setAreaStatus(event.target.value);setAreaLimit(12);
          }}>
            <option value="all">جميع المناطق</option>
            <option value="low">بحاجة للمتابعة (أقل من 60%)</option>
            <option value="complete">مكتملة (100%)</option>
            <option value="unassigned">دون هدف في السايكل</option>
          </select>
        </label>
        {(areaSearch||areaStatus!=='all')&&<button type="button" className="btn secondary"
          onClick={()=>{setAreaSearch('');setAreaStatus('all');setAreaLimit(12);}}>
          إعادة ضبط
        </button>}
      </div>
      {!shownAreaRows.length?<Empty text="لا توجد مناطق تطابق الفلاتر الحالية"/>:
        <div className="company-area-coverage-grid">
          {shownAreaRows.map((row:Any)=><article className="company-area-coverage-card"
            key={row.areaId}>
            <div className="company-area-card-head">
              <div><strong>{row.areaName}</strong>
                <small>{row.city} • {row.reps} مندوب • {row.groupCount} تكليف فريق</small>
              </div>
              <span className={row.coverage===null?'company-area-no-goal':
                'performance-badge '+companyCoverageTone(row.coverage)}>
                {row.coverage===null?'لا يوجد هدف':row.coverage+'%'}
              </span>
            </div>
            <div className="company-area-stats-grid" role="group"
              aria-label={'إحصائيات منطقة '+row.areaName}>
              {[
                ['تكليفات الأطباء',row.doctors],
                ['أطباء A ضمن التكليفات',row.gradeA],
                ['غير مزار ضمن التكليفات',row.unvisited],
                ['المنجز',row.done],
                ['المطلوب',row.target],
                ['المتبقي',row.remaining]
              ].map(([label,value])=><div className="company-area-stat" key={String(label)}>
                <span>{label}</span><strong>{value}</strong>
              </div>)}
            </div>
            <div className="company-area-progress">
              <div className="company-area-progress-label">
                <span>تحقيق خطة المنطقة</span>
                <strong>{row.coverage===null?'—':row.coverage+'%'}</strong>
              </div>
              <div className="progress-track" role="progressbar"
                aria-label={'تغطية '+row.areaName} aria-valuemin={0} aria-valuemax={100}
                aria-valuenow={row.coverage??0}>
                <div className="progress-value" style={{width:(row.coverage??0)+'%'}}/>
              </div>
            </div>
            {row.groups.length>0?<details className="company-area-teams-details">
              <summary>تفصيل الأداء حسب الفريق ({row.groupCount})</summary>
              <div className="company-area-teams-list">
                {row.groups.map((group:Any)=><div className="company-area-team-row"
                  key={group.key}>
                  <strong>{group.name}</strong>
                  <span>{group.doctors} تكليف طبيب • {group.gradeA} أطباء A • {group.unvisited} غير مزار</span>
                  <small>المنجز {group.done} / المطلوب {group.target} • المتبقي {group.remaining}
                    {' • '}{group.coverage===null?'دون هدف':group.coverage+'%'}</small>
                </div>)}
              </div>
            </details>:<p className="company-area-empty-target">ما في أهداف زيارات مسندة لهذه المنطقة بالسايكل الحالي.</p>}
          </article>)}
        </div>}
      {shownAreaRows.length<filteredAreaRows.length&&
        <button type="button" className="btn secondary company-area-load-more"
          onClick={()=>setAreaLimit((limit:number)=>limit+12)}>
          عرض المزيد ({filteredAreaRows.length-shownAreaRows.length} منطقة متبقية)
        </button>}
      <p className="muted company-area-disclaimer">يُحتسب الطبيب مرة واحدة في إجمالي الفريق، حتى لو عمل في أكثر من منطقة.</p>
    </section>
    <div className="coverage-bottom-grid">
      <section className="dashboard-card"><div className="card-heading"><div><h3>أداء الفرق</h3>
  </div>
        <button className="text-button" type="button" onClick={()=>setGoalsOpen(true)}>إدارة الأهداف</button></div>
        <div className="coverage-team-list">{teamTotals.slice().sort((a:Any,b:Any)=>a.coverage-b.coverage)
          .map((row:Any)=><div className="coverage-team-item" key={row.groupKey}>
            <div className="team-info"><div className="team-avatar">{row.teamName.slice(0,2)}</div>
              <div><strong>{row.teamName}</strong><span>{row.doctors} طبيب</span></div></div>
            <strong>{row.coverage}%</strong></div>)}</div>
      </section>
      <section className="dashboard-card"><div className="card-heading"><div><h3>مناطق تحتاج متابعة</h3>
        <p>أقل المناطق تحقيقاً للتغطية المطلوبة</p></div></div>
        <div className="area-performance-list">{lowAreaRows.map((row:Any)=>
          <div className="area-performance-item" key={row.areaId}><div className="area-performance-head">
            <strong>{row.areaName}</strong><span>{companyCity(areaById.get(row.areaId))} • {row.coverage}%</span></div>
            <div className="progress-track"><div className="progress-value" style={{width:row.coverage+'%'}}/></div>
          </div>)}
          {!lowAreaRows.length&&<Empty text="لا توجد مناطق منخفضة التغطية حالياً"/>}</div>
      </section>
    </div>
    {unattributed>0&&<Notice>
      يوجد {unattributed} زيارة بلا منطقة مسجّلة. تُحتسب ضمن إجمالي الفريق فقط.
    </Notice>}
    </>}
    <CompanyModal open={goalsOpen} title="الأهداف والتكرار"
      onClose={()=>setGoalsOpen(false)} wide>
      <div className="company-embedded-v2"><Frequency refresh={refresh} user={user} done={done}/></div>
    </CompanyModal>
    </>}
  </div>;
}

export {CompanyCoveragePage};
