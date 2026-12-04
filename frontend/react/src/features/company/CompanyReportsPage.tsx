import {useState} from 'react';
import {Notice} from '../../components/FormPrimitives';
import {escapeHtml} from '../../utils/escapeHtml.mjs';
import type {Any} from '../../lib/legacyTypes';
import {typeLabels} from '../../lib/appHelpers';
import {today} from '../../lib/formValues';
import {useData} from '../../lib/dataHooks';
import {SubmittedRepReports} from '../reports/RepReports';
import {CompanyLegacyHead,companyWeekBounds,companyMonthBounds,companyCity} from './CompanyUi';
import {CompanyModal} from './CompanyModal';
import {Records} from '../records/Records';
import {WeeklyVisits} from '../reports/WeeklyVisits';

function companyPrintReport(title:string,subtitle:string,content:string){
  const popup=window.open('','_blank');
  if(!popup)throw Error('المتصفح منع فتح نافذة الطباعة');
  popup.document.write('<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>'+
    escapeHtml(title)+'</title><style>body{font-family:Arial,sans-serif;padding:28px;color:#17211f}'+
    'h1{font-size:22px;margin:0 0 6px}p{color:#596981}.summary{display:flex;gap:10px;flex-wrap:wrap;margin:18px 0}'+
    '.summary span{border:1px solid #e5eae8;border-radius:10px;padding:10px 14px}table{width:100%;border-collapse:collapse;margin-top:16px}'+
    'th,td{padding:9px;border-bottom:1px solid #e5eae8;text-align:right;font-size:12px}th{color:#596981;background:#f8faf9}'+
    '@media print{button{display:none}}</style></head><body><h1>'+escapeHtml(title)+'</h1><p>'+
    escapeHtml(subtitle)+'</p>'+content+'<script>window.onload=function(){window.print()}<\/script></body></html>');
  popup.document.close();
}

function CompanyReportsPage({refresh,user}:Any){
  const [governorate,setGovernorate]=useState('all');
  const [teamId,setTeamId]=useState('all');
  const [period,setPeriod]=useState<'cycle'|'week'|'month'>('cycle');
  const [extras,setExtras]=useState<'submitted'|'leaves'|'weekly'|null>(null);
  const {data:settings,error:settingsError}=useData('/settings',refresh);
  const {data:areas,error:areasError}=useData('/areas',refresh);
  const {data:teams,error:teamsError}=useData('/teams',refresh);
  const {data:users,error:usersError}=useData('/users',refresh);
  const {data:analyticsSummary,error:analyticsError}=useData('/analytics/summary',refresh);
  const frequency=analyticsSummary?.frequency,coverage=analyticsSummary?.coverage;
  const frequencyError=analyticsError,coverageError=analyticsError;
  const bounds=period==='week'?companyWeekBounds():period==='month'?companyMonthBounds():{
    from:settings?.cycleStart?.slice(0,10)||today().slice(0,8)+'01',
    to:settings?.cycleEnd?.slice(0,10)||today()
  };
  const valid=bounds.from&&bounds.to&&bounds.from<=bounds.to;
  const {data:visitReport,error:visitError}=useData(valid?
    '/reports/visits?from='+encodeURIComponent(bounds.from)+'&to='+encodeURIComponent(bounds.to):null,refresh);
  const areaById=new Map((areas||[]).map((area:Any)=>[area.id,area]));
  const cities:string[]=[...new Set<string>((areas||[]).map((area:Any)=>companyCity(area)))].sort((a,b)=>a.localeCompare(b,'ar'));
  const eligibleReps=(users||[]).filter((row:Any)=>row.role==='REP'&&
    (governorate==='all'||row.repAreas?.some((link:Any)=>companyCity(link.area)===governorate)));
  const eligibleRepIds=new Set<string>(eligibleReps.map((row:Any)=>row.id));
  const eligibleTeamIds=new Set<string>(eligibleReps.map((row:Any)=>row.teamId).filter(Boolean) as string[]);
  const teamRows=(teams||[]).filter((team:Any)=>
    (teamId==='all'||team.id===teamId)&&(governorate==='all'||eligibleTeamIds.has(team.id)));
  const filteredVisits=(visitReport?.rows||[]).filter((row:Any)=>{
    if(teamId!=='all'&&row.teamIdAtVisit!==teamId)return false;
    if(governorate!=='all'&&!(row.targetDetails||[]).some((target:Any)=>
      companyCity(areaById.get(target.areaIdAtVisit))===governorate))return false;
    return true;
  });
  const filteredTeamIds=new Set(teamRows.map((team:Any)=>team.id));
  const coverageRows=(coverage?.areas||[]).filter((row:Any)=>{
    if(teamId!=='all'&&row.teamId!==teamId)return false;
    if(governorate!=='all'&&companyCity(areaById.get(row.areaId))!==governorate)return false;
    return true;
  });
  const coverageTarget=coverageRows.reduce((sum:number,row:Any)=>sum+(Number(row.target)||0),0);
  const coverageDone=coverageRows.reduce((sum:number,row:Any)=>sum+Math.min(Number(row.done)||0,Number(row.target)||0),0);
  const coveragePct=coverageTarget?Math.min(100,Math.round(coverageDone/coverageTarget*100)):0;
  const repRows=(frequency?.personalItems||[]).filter((row:Any)=>
    (teamId==='all'||row.teamId===teamId)&&(governorate==='all'||eligibleRepIds.has(row.repId)));
  const visitTargets=filteredVisits.reduce((sum:number,row:Any)=>sum+(row.targetDetails?.length||0),0);
  const reports=[
    {id:'coverage',icon:'%',title:'تقرير التغطية',desc:'التغطية حسب المحافظة والفريق والمنطقة والمندوب',
      meta:coveragePct+'%'},
    {id:'visits',icon:'✓',title:'تقرير الزيارات',desc:'تفاصيل الزيارات المنفذة خلال الفترة',
      meta:visitTargets+' زيارة'},
    {id:'reps',icon:'👤',title:'تقرير أداء المندوبين',desc:'أداء كل مندوب ونسبة تحقيق أهدافه الفردية',
      meta:eligibleReps.filter((row:Any)=>teamId==='all'||row.teamId===teamId).length+' مندوباً'},
    {id:'teams',icon:'RX',title:'تقرير أداء الفرق',desc:'مقارنة أداء الفرق ومدراء الفرق ضمن الشركة',
      meta:teamRows.length+' فرق'},
    {id:'areas',icon:'◎',title:'تقرير المناطق',desc:'التغطية والزيارات والأهداف حسب المناطق',
      meta:new Set(coverageRows.map((row:Any)=>row.areaId)).size+' منطقة'}
  ];
  function printReport(id:string){
    if(id==='coverage'){
      const rows=coverageRows.map((row:Any)=>'<tr><td>'+escapeHtml(row.teamName)+'</td><td>'+
        escapeHtml(row.areaName)+'</td><td>'+escapeHtml(row.done)+' / '+escapeHtml(row.target)+'</td><td>'+escapeHtml(row.coverage)+'%</td></tr>').join('');
      companyPrintReport('تقرير التغطية',bounds.from+' — '+bounds.to,
        '<div class="summary"><span>التغطية: '+coveragePct+'%</span><span>المنجز: '+coverageDone+
        ' / '+coverageTarget+'</span></div><table><thead><tr><th>الفريق</th><th>المنطقة</th><th>المنجز / المطلوب</th><th>التغطية</th></tr></thead><tbody>'+rows+'</tbody></table>');
      return;
    }
    if(id==='visits'){
      const rows=filteredVisits.map((row:Any)=>'<tr><td>'+escapeHtml(row.date)+'</td><td>'+
        escapeHtml(row.repName)+'</td><td>'+escapeHtml(row.teamName)+'</td><td>'+
        escapeHtml(typeLabels[row.type]||row.type)+'</td><td>'+escapeHtml((row.targets||[]).join('، '))+
        '</td></tr>').join('');
      companyPrintReport('تقرير الزيارات',bounds.from+' — '+bounds.to,
        '<div class="summary"><span>الجولات: '+filteredVisits.length+'</span><span>الجهات: '+visitTargets+
        '</span></div><table><thead><tr><th>التاريخ</th><th>المندوب</th><th>الفريق</th><th>النوع</th><th>الجهات</th></tr></thead><tbody>'+rows+'</tbody></table>');
      return;
    }
    if(id==='reps'){
      const groups=new Map<string,Any>();
      for(const row of repRows){
        const current=groups.get(row.repId)||{name:row.repName,done:0,target:0};
        current.done+=Number(row.done)||0;current.target+=Number(row.target)||0;groups.set(row.repId,current);
      }
      const rows=[...groups.values()].map((row:Any)=>{
        const pct=row.target?Math.min(100,Math.round(row.done/row.target*100)):0;
        return '<tr><td>'+escapeHtml(row.name)+'</td><td>'+row.done+' / '+row.target+'</td><td>'+pct+'%</td></tr>';
      }).join('');
      companyPrintReport('تقرير أداء المندوبين',bounds.from+' — '+bounds.to,
        '<table><thead><tr><th>المندوب</th><th>المنجز / المطلوب</th><th>الإنجاز</th></tr></thead><tbody>'+rows+'</tbody></table>');
      return;
    }
    if(id==='teams'){
      const rows=(coverage?.teamTotals||[]).filter((row:Any)=>filteredTeamIds.has(row.teamId))
        .map((row:Any)=>'<tr><td>'+escapeHtml(row.teamName)+'</td><td>'+escapeHtml(row.doctors)+'</td><td>'+
          escapeHtml(row.done)+' / '+escapeHtml(row.target)+'</td><td>'+escapeHtml(row.coverage)+'%</td></tr>').join('');
      companyPrintReport('تقرير أداء الفرق',bounds.from+' — '+bounds.to,
        '<table><thead><tr><th>الفريق</th><th>الأطباء</th><th>المنجز / المطلوب</th><th>التغطية</th></tr></thead><tbody>'+rows+'</tbody></table>');
      return;
    }
    const grouped=new Map<string,Any>();
    for(const row of coverageRows){
      const current=grouped.get(row.areaId)||{name:row.areaName,done:0,target:0};
      current.done+=Number(row.done)||0;current.target+=Number(row.target)||0;grouped.set(row.areaId,current);
    }
    const rows=[...grouped.values()].map((row:Any)=>{
      const pct=row.target?Math.min(100,Math.round(row.done/row.target*100)):0;
      return '<tr><td>'+escapeHtml(row.name)+'</td><td>'+row.done+' / '+row.target+'</td><td>'+pct+'%</td></tr>';
    }).join('');
    companyPrintReport('تقرير المناطق',bounds.from+' — '+bounds.to,
      '<table><thead><tr><th>المنطقة</th><th>المنجز / المطلوب</th><th>التغطية</th></tr></thead><tbody>'+rows+'</tbody></table>');
  }
  const errors=[settingsError,areasError,teamsError,usersError,coverageError,frequencyError,visitError].filter(Boolean);
  return <div className="company-reports-page company-reports-legacy">
    <CompanyLegacyHead title="التقارير" subtitle="عرض وتصدير تقارير الأداء والزيارات والتغطية"
      actions={<div className="company-report-extra-actions">
        <button className="outline-button" type="button" onClick={()=>setExtras('submitted')}>تقارير المندوبين</button>
        <button className="outline-button" type="button" onClick={()=>setExtras('leaves')}>طلبات الإجازة</button>
      </div>}/>
    {errors.length>0&&<Notice kind="error">{errors[0]}</Notice>}
    <div className="report-filters">
      <label className="report-filter-field"><span>المحافظة</span><select value={governorate}
        onChange={e=>setGovernorate(e.target.value)}><option value="all">كل المحافظات</option>
        {cities.map(city=><option key={city} value={city}>{city}</option>)}</select></label>
      <label className="report-filter-field"><span>الفريق</span><select value={teamId}
        onChange={e=>setTeamId(e.target.value)}><option value="all">كل الفرق</option>
        {(teams||[]).map((team:Any)=><option key={team.id} value={team.id}>{team.name}</option>)}</select></label>
      <label className="report-filter-field"><span>الفترة</span><select value={period}
        onChange={e=>setPeriod(e.target.value as Any)}>
        <option value="cycle">السايكل الحالي</option><option value="week">هذا الأسبوع</option>
        <option value="month">هذا الشهر</option></select></label>
    </div>
    <div className="reports-list">{reports.map(report=>
      <article className="report-card" key={report.id}><div className="report-card-icon">{report.icon}</div>
        <div className="report-card-content"><strong>{report.title}</strong><p>{report.desc}</p>
          <span className="report-card-meta">{report.meta}</span></div>
        <button className="report-export-button" type="button" onClick={()=>printReport(report.id)}>
          تصدير PDF</button></article>)}</div>
    <div className="company-report-tools">
      <button className="text-button" type="button" onClick={()=>setExtras('weekly')}>أداة الزيارات الأسبوعية للمندوبين</button>
      
    </div>
    <CompanyModal open={extras!==null}
      title={extras==='submitted'?'تقارير المندوبين المرسلة':extras==='leaves'?'طلبات الإجازة':'الزيارات الأسبوعية'}
 onClose={()=>setExtras(null)} wide>
      <div className="company-embedded-v2">{extras==='submitted'?<SubmittedRepReports refresh={refresh}/>:
        extras==='leaves'?<Records kind="leaves" refresh={refresh} user={user}/>:<WeeklyVisits refresh={refresh} user={user}/>}</div>
    </CompanyModal>
  </div>;
}

export {CompanyReportsPage};
