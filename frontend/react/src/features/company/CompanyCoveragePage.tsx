import {useState} from 'react';
import {Notice,Empty} from '../../components/FormPrimitives';
import {buildCompanyAreaStats} from '../../companyAreaCoverage.mjs';
import type {Any} from '../../lib/legacyTypes';
import {useData} from '../../lib/dataHooks';
import {CompanyLegacyHead,companyCity,companyCoverageTone,companyCoverageLabel} from './CompanyUi';
import {CompanyModal} from './CompanyModal';
import {Frequency} from '../analytics/Frequency';

function CompanyCoveragePage({refresh,done,user,governorate='all'}:Any){
  const {data:analyticsSummary,error:analyticsError}=useData('/analytics/summary',refresh);
  const frequency=analyticsSummary?.frequency,coverage=analyticsSummary?.coverage;
  const frequencyError=analyticsError,coverageError=analyticsError;
  const {data:areas,error:areasError}=useData('/areas',refresh);
  const {data:users,error:usersError}=useData('/users',refresh);
  const {data:teams,error:teamsError}=useData('/teams',refresh);
  const [goalsOpen,setGoalsOpen]=useState(false);
  const [areaSearch,setAreaSearch]=useState('');
  const [areaStatus,setAreaStatus]=useState('all');
  const [areaLimit,setAreaLimit]=useState(12);
  const areaById=new Map((areas||[]).map((area:Any)=>[area.id,area]));
  const reps=(users||[]).filter((row:Any)=>row.role==='REP');
  const teamTotals=coverage?.teamTotals||[];
  const companyTarget=teamTotals.reduce((sum:number,row:Any)=>sum+(Number(row.target)||0),0);
  const companyDone=teamTotals.reduce((sum:number,row:Any)=>sum+Math.min(Number(row.done)||0,Number(row.target)||0),0);
  const companyPct=companyTarget?Math.min(100,Math.round(companyDone/companyTarget*100)):0;
  // Each API row represents one team-area assignment. Do not silently
  // report those sums as company-wide unique doctor counts.
  const areaStats=buildCompanyAreaStats(areas||[],coverage?.areas||[],reps);
  const governorates:string[]=[...new Set<string>((areas||[]).map((area:Any)=>companyCity(area)))].sort((a,b)=>a.localeCompare(b,'ar'));
  const govRows=governorates.filter(city=>governorate==='all'||city===governorate).map(city=>{
    const ids=new Set((areas||[]).filter((area:Any)=>companyCity(area)===city).map((area:Any)=>area.id));
    const rows=(coverage?.areas||[]).filter((row:Any)=>ids.has(row.areaId));
    const target=rows.reduce((sum:number,row:Any)=>sum+(Number(row.target)||0),0);
    const done=rows.reduce((sum:number,row:Any)=>sum+Math.min(Number(row.done)||0,Number(row.target)||0),0);
    const cityReps=reps.filter((rep:Any)=>(rep.repAreas||[]).some((link:Any)=>ids.has(link.areaId||link.area?.id)));
    const teamIds=new Set(cityReps.map((rep:Any)=>rep.teamId).filter(Boolean));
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
  const errors=[coverageError,frequencyError,areasError,usersError,teamsError].filter(Boolean);
  return <div className="company-coverage-page company-coverage-legacy">
    <CompanyLegacyHead title="التغطية" subtitle="متابعة تحقيق الزيارات المطلوبة خلال السايكل الحالي"
      actions={<div className="cycle-badge"><span>السايكل الحالي</span>
        <strong>{coverage?.cycleStart||frequency?.cycleStart||'—'} — {coverage?.cycleEnd||frequency?.cycleEnd||'—'}</strong></div>}/>
    {errors.length>0&&<Notice kind="error">{errors[0]}</Notice>}
    <div className="coverage-overview">
      <article className="coverage-main-card"><div><span>تغطية الشركة</span><strong>{companyPct}%</strong>
        <small>إجمالي التغطية في جميع الفرق</small></div>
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
        <div className="coverage-row-progress"><span>التغطية</span><strong>{row.coverage}%</strong>
          <div className="progress-track"><div className="progress-value" style={{width:row.coverage+'%'}}/></div>
          <small className="company-coverage-targets">المنجز {row.done} / المطلوب {row.target} • المتبقي {row.remaining}</small></div>
        <span className={'performance-badge '+companyCoverageTone(row.coverage)}>{companyCoverageLabel(row.coverage)}</span>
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
      {!coverage||!areas?<Empty text="جارٍ تحميل إحصائيات المناطق..."/>:
        !shownAreaRows.length?<Empty text="لا توجد مناطق تطابق الفلاتر الحالية"/>:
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
      <p className="muted company-area-disclaimer">أعداد الأطباء وA وغير المزارين هنا تمثل
        تكليفات الفرق داخل المنطقة، وقد تتكرر الجهة عند ارتباطها بأكثر من فريق.
        إجمالي تغطية الشركة بالأعلى محسوب بصورة مستقلة لتجنّب تكرار الطبيب ضمن الفريق.</p>
    </section>
    <div className="coverage-bottom-grid">
      <section className="dashboard-card"><div className="card-heading"><div><h3>أداء الفرق</h3>
        <p>الفرق التي تحتاج متابعة أكبر</p></div>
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
    {coverage?.unattributedHistoricalVisits>0&&<Notice>
      يوجد {coverage.unattributedHistoricalVisits} زيارة تاريخية بلا منطقة محفوظة؛ بقيت ضمن إجمالي الفريق فقط.
    </Notice>}
    <CompanyModal open={goalsOpen} title="الأهداف والتكرار"
      onClose={()=>setGoalsOpen(false)} wide>
      <div className="company-embedded-v2"><Frequency refresh={refresh} user={user} done={done}/></div>
    </CompanyModal>
  </div>;
}

export {CompanyCoveragePage};
