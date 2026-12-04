import {useState} from 'react';
import {Section,Notice,Empty} from '../../components/FormPrimitives';
import {escapeHtml} from '../../utils/escapeHtml.mjs';
import {RefAnalysisHead,RefAnalysisKpis,RefDoctorAnalysisCard,RefDistribution,RefAreaAnalysisCard,RefAnalysisEmpty} from '../../RepAnalysisV2Cards';
import type {Any} from '../../lib/legacyTypes';
import {today} from '../../lib/formValues';
import {useData,useCompleteMedicalDirectory} from '../../lib/dataHooks';
import {Frequency} from '../analytics/Frequency';

function RepAnalysisDetail({refresh,user,navigate,kind}:Any){
  const [grade,setGrade]=useState('all');
  const [areaId,setAreaId]=useState('all');
  const [period,setPeriod]=useState<'cycle'|'week'|'month'>('cycle');
  const periodQuery='?period='+encodeURIComponent(period)+'&onDate='+today();
  const {data:personalWorkspace,error:personalError}=useData(
    kind==='aDoctors'?'/rep-workspace-summary'+periodQuery:null,refresh);
  const {data:personalDoctors,error:personalDoctorsError}=useCompleteMedicalDirectory(
    kind==='aDoctors'?'/reps/'+encodeURIComponent(user.id)+'/doctors':null,refresh);
  const {data:overview,error:overviewError}=useData('/analytics/rep-overview'+periodQuery,refresh);
  const frequency=overview?.frequency,coverage=overview?.coverage;
  const frequencyError=overviewError,coverageError=overviewError;
  const {data:areas,error:areasError}=useData('/areas',refresh);
  const groupKey=user.teamId?'team:'+user.teamId:'rep:'+user.id;
  const analysisMeta:Record<string,{title:string;subtitle:string;icon:string}>={
    frequency:{title:'تحليل Frequency',subtitle:'متابعة الالتزام بعدد الزيارات خلال السايكل',icon:'🔁'},
    unvisited:{title:'الأطباء غير المزارين',subtitle:'متابعة الأطباء الذين لم تتم زيارتهم بعد',icon:'⚠️'},
    coverage:{title:'تغطية المناطق',subtitle:'مقارنة التغطية الفعلية مع أهداف كل منطقة',icon:'📍'},
    aDoctors:{title:'أطباء A',subtitle:'متابعة أطباء الأولوية الأعلى ضمن السايكل',icon:'⭐'}
  };
  const meta=analysisMeta[kind];
  if(!meta)return <Section title="التحليل"><Empty text="نوع التحليل غير متاح"/>
    <button className="btn outline" type="button" onClick={()=>navigate('analytics')}>العودة للتحليل</button>
  </Section>;
  const title=meta.title;
  const selectedArea=(areas||[]).find((row:Any)=>row.id===areaId);
  const allDoctors=(frequency?.items||[]).filter((row:Any)=>
    user.teamId?row.teamId===user.teamId:!row.teamId);
  // API frequency rows expose area names; do not pretend they contain exact
  // per-area visit attribution. Coverage view uses the recorded area IDs.
  const matchesArea=(row:Any)=>areaId==='all'||
    (kind==='aDoctors'?Array.isArray(row.areaIds)&&row.areaIds.includes(areaId):
      String(row.area||'').split('،')
        .map((v:string)=>v.trim()).includes(selectedArea?.name||''));
  const personalRows=(Array.isArray(personalDoctors)?personalDoctors:[])
    .filter((doctor:Any)=>doctor.grade==='A')
    .map((doctor:Any)=>{
      const done=Number(personalWorkspace?.visitCounts?.doctors?.[doctor.id]||0);
      const target=Number(personalWorkspace?.visitTargets?.doctors?.[doctor.id]||0);
      const names=doctor.doctorAreas?.length?
        doctor.doctorAreas.map((link:Any)=>link.area?.name).filter(Boolean):
        [doctor.area?.name].filter(Boolean);
      const doctorAreaIds=doctor.doctorAreas?.length?
        doctor.doctorAreas.map((link:Any)=>link.area?.id).filter(Boolean):
        [doctor.area?.id].filter(Boolean);
      return {id:doctor.id,teamId:'personal',name:doctor.name,
        specialty:doctor.specialty,grade:doctor.grade,areaIds:[...new Set(doctorAreaIds)],
        area:[...new Set(names)].join('، ')||'منطقة غير محددة',
        done,target,coverage:target?Math.min(100,Math.round(done/target*100)):0,
        last:personalWorkspace?.lastVisitDates?.doctors?.[doctor.id]||'ما تم الزيارة'};
    });
  const rows=(kind==='aDoctors'?personalRows:allDoctors)
    .filter((row:Any)=>(kind==='aDoctors'||grade==='all'||row.grade===grade)&&
      matchesArea(row));
  const doctors=kind==='unvisited'?rows.filter((row:Any)=>row.done===0):
    kind==='aDoctors'?rows.filter((row:Any)=>row.grade==='A'):rows;
  const areaIds=new Set((areas||[]).map((area:Any)=>area.id));
  const coverageRows=(coverage?.areas||[]).filter((row:Any)=>
    row.groupKey===groupKey&&areaIds.has(row.areaId)&&
    (areaId==='all'||row.areaId===areaId)).sort((a:Any,b:Any)=>a.coverage-b.coverage);
  const done=doctors.filter((row:Any)=>row.done>=row.target).length;
  const unvisited=doctors.filter((row:Any)=>row.done===0).length;
  const behind=doctors.filter((row:Any)=>row.done>0&&row.done<row.target).length;
  const targetTotal=doctors.reduce((sum:number,row:Any)=>sum+row.target,0);
  const achievedTotal=doctors.reduce((sum:number,row:Any)=>
    sum+Math.min(row.done,row.target),0);
  const compliance=targetTotal?Math.min(100,Math.round(achievedTotal/targetTotal*100)):0;
  const unvisitedAreas=new Set(doctors.flatMap((row:Any)=>String(row.area||'').split('،')
    .map((name:string)=>name.trim()).filter(Boolean)));
  const averageCoverage=coverageRows.length?Math.round(
    coverageRows.reduce((sum:number,row:Any)=>sum+Number(row.coverage||0),0)/coverageRows.length):0;
  const lowCoverage=coverageRows.filter((row:Any)=>Number(row.coverage)<50).length;
  const highCoverage=coverageRows.filter((row:Any)=>Number(row.coverage)>70).length;
  const personalReady=Boolean(personalWorkspace&&personalDoctors);
  const kpis=kind==='coverage'?
    [{label:'متوسط التغطية',value:averageCoverage+'%'},
      {label:'مناطق أقل من 50%',value:lowCoverage},
      {label:'مناطق أكثر من 70%',value:highCoverage}]:
    kind==='unvisited'?
    [{label:'أطباء بحاجة زيارة',value:doctors.length},
      {label:'منهم أطباء A',value:doctors.filter((row:Any)=>row.grade==='A').length},
      {label:'عدد المناطق',value:unvisitedAreas.size}]:
    kind==='frequency'?
    [{label:'نسبة الالتزام',value:compliance+'%'},{label:'مكتمل',value:done},
      {label:'ناقص / غير مزار',value:behind+unvisited}]:
    [{label:'أطباء A',value:personalReady?doctors.length:'—'},
      {label:'مكتمل',value:personalReady?done:'—'},
      {label:'ناقص / غير مزار',value:personalReady?behind+unvisited:'—'}];

  function saveAnalysisPdf(){
    const popup=window.open('','_blank');
    if(!popup){window.alert('المتصفح منع نافذة التقرير. اسمح بالنوافذ المنبثقة ثم حاول مرة ثانية.');return;}
    const metricHtml=kpis.map((stat:Any)=>'<div class="metric"><b>'+
      escapeHtml(stat.value)+'</b><span>'+escapeHtml(stat.label)+'</span></div>').join('');
    const bodyRows=kind==='coverage'
      ?coverageRows.map((row:Any,index:number)=>'<tr><td>'+String(index+1)+'</td><td>'+
        escapeHtml(row.areaName)+'</td><td>'+escapeHtml(row.doctors)+'</td><td>'+
        escapeHtml(row.unvisited)+'</td><td>'+escapeHtml(row.gradeA??row.aCount??'—')+
        '</td><td>'+escapeHtml(row.done)+' / '+
        escapeHtml(row.target)+'</td><td>'+escapeHtml(row.coverage)+'%</td></tr>').join('')
      :doctors.map((row:Any,index:number)=>'<tr><td>'+String(index+1)+'</td><td>'+
        escapeHtml(row.name)+'</td><td>'+escapeHtml(row.grade)+'</td><td>'+
        escapeHtml(row.specialty||'غير محدد')+'</td><td>'+escapeHtml(row.area)+'</td><td>'+
        escapeHtml(row.done)+' / '+
        escapeHtml(row.target)+'</td><td>'+escapeHtml(row.coverage)+'%</td></tr>').join('');
    const headers=kind==='coverage'
      ?'<tr><th>#</th><th>المنطقة</th><th>الأطباء</th><th>غير مزار</th><th>أطباء A</th><th>الزيارات</th><th>التغطية</th></tr>'
      :'<tr><th>#</th><th>الطبيب</th><th>التصنيف</th><th>الاختصاص</th><th>المنطقة</th><th>الزيارات</th><th>الالتزام</th></tr>';
    const cycleLabel=escapeHtml((frequency?.cycleStart||'')+' — '+(frequency?.cycleEnd||''));
    const periodLabel=escapeHtml((period==='cycle'?'السايكل الحالي':
      period==='week'?'هذا الأسبوع':'هذا الشهر')+' ('+
      (frequency?.periodStart||'—')+' — '+(frequency?.periodEnd||'—')+')');
    const fileTitle='idm - '+title;
    popup.document.open();
    popup.document.write('<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">'+
      '<title>'+escapeHtml(fileTitle)+'</title><style>'+
      '@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font-family:Tahoma,Arial,sans-serif;color:#182746;direction:rtl;margin:0;line-height:1.6}'+
      '.head{border-bottom:3px solid #0F245F;padding-bottom:12px;margin-bottom:18px}.head h1{margin:0;color:#0F245F;font-size:22px}.head p{margin:4px 0 0;color:#596981;font-size:12px}'+
      '.metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:9px;margin:16px 0 22px}.metric{border:1px solid #dbe3f4;border-radius:9px;padding:12px;background:#f7fbf8}.metric b{display:block;color:#0F245F;font-size:21px}.metric span{font-size:11px;color:#596981}'+
      'table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:10px}th,td{border:1px solid #dbe3f4;padding:7px;text-align:right;vertical-align:top;overflow-wrap:anywhere}th{background:#edf1fa;color:#182746}tr{break-inside:avoid}'+
      '.foot{margin-top:16px;color:#65748e;font-size:10px}@media print{button{display:none}}'+
      '</style></head><body><div class="head"><h1>'+escapeHtml(title)+'</h1><p>'+
      escapeHtml(meta.subtitle)+'</p><p>السايكل: '+cycleLabel+'</p><p>الفترة المحددة: '+periodLabel+'</p></div>'+
      '<div class="metrics">'+metricHtml+'</div><table><thead>'+headers+'</thead><tbody>'+
      (bodyRows||'<tr><td colspan="7">لا توجد نتائج ضمن الفلاتر الحالية</td></tr>')+
      '</tbody></table><p class="foot">تم إنشاء التقرير من بيانات idm الحالية والفلاتر المختارة.</p>'+
      '<script>window.onload=function(){window.focus();window.print();}<\/script></body></html>');
    popup.document.close();
  }

  return <div className="rep-home rep-analysis-detail rep-analysis-v2-ref">
    <RefAnalysisHead title={title} onBack={()=>navigate('analytics')}/>
    <div className="list-card ref-analysis-filter">
      <div className="row">
        <div><strong>فلاتر التحليل</strong>
          <div className="meta">عدّل الفترة والمنطقة والتقييم</div></div>
        <button type="button" className="secondary"
          onClick={()=>{setGrade('all');setAreaId('all');setPeriod('cycle');}}>إعادة ضبط</button>
      </div>
      <div className="date-pair">
        <select className="field" aria-label="فترة التحليل" value={period}
          onChange={event=>setPeriod(event.target.value as 'cycle'|'week'|'month')}>
          <option value="cycle">السايكل الحالي</option>
          <option value="week">هذا الأسبوع</option>
          <option value="month">هذا الشهر</option>
        </select>
        <select className="field" aria-label="منطقة التحليل" value={areaId}
          onChange={event=>setAreaId(event.target.value)}>
          <option value="all">كل المناطق</option>
          {(areas||[]).map((area:Any)=><option key={area.id} value={area.id}>
            {area.name}</option>)}
        </select>
      </div>
      {kind!=='coverage'&&kind!=='aDoctors'&&<div className="filter-options" aria-label="فلترة تصنيف الأطباء">
        {['all','A','B','C'].map(value=><button key={value} type="button"
          className={'chip'+(grade===value?' selected':'')} aria-pressed={grade===value}
          onClick={()=>setGrade(value)}>{value==='all'?'الكل':value}</button>)}
      </div>}
    </div>
    {(frequencyError||coverageError||areasError||personalError||personalDoctorsError)&&<Notice kind="error">
      {[frequencyError,coverageError,areasError,personalError,personalDoctorsError]
        .filter(Boolean).join('، ')}</Notice>}
    {kind==='aDoctors'&&(!personalWorkspace||!personalDoctors)&&
      !personalError&&!personalDoctorsError&&
      <RefAnalysisEmpty>جارٍ تحميل زيارات أطباء A الخاصة بالمندوب...</RefAnalysisEmpty>}
    <div className="ref-analysis-period meta">
      <bdi>{frequency?.periodStart||'—'} — {frequency?.periodEnd||'—'}</bdi>
      {period!=='cycle'&&' • زيارات الفترة المحددة، مقارنة بأهداف السايكل دون تغييرها.'}
    </div>
    <RefAnalysisKpis items={kpis}/>
    {kind==='frequency'&&<RefDistribution total={doctors.length}
      completed={done} behind={behind} unvisited={unvisited}/>}
    {kind==='unvisited'&&doctors.some((row:Any)=>row.grade==='A')&&
      <div className="ref-analysis-priority">
        <span className="dot" aria-hidden="true"/>
        <div><strong>الأولوية لأطباء A</strong>
          <p>ابدأ بالمناطق التي تحتوي أعلى عدد من أطباء A غير المكتملين.</p></div>
      </div>}
    {kind==='coverage'?<div className="ref-analysis-areas">
      {coverageRows.map((row:Any)=><RefAreaAnalysisCard key={row.groupKey+':'+row.areaId} row={row}/>)}
      {coverage&&!coverageRows.length&&<RefAnalysisEmpty>لا توجد مناطق مطابقة.</RefAnalysisEmpty>}
    </div>:<div className="ref-analysis-doctors">
      {doctors.map((row:Any)=><RefDoctorAnalysisCard
        key={row.teamId+':'+row.id} row={row}/>)}
      {(kind==='aDoctors'?Boolean(personalWorkspace&&personalDoctors):Boolean(frequency))&&
        !doctors.length&&<RefAnalysisEmpty>لا توجد نتائج ضمن الفلاتر المحددة.</RefAnalysisEmpty>}
    </div>}
    <button className="ref-analysis-pdf" type="button" onClick={saveAnalysisPdf}
      disabled={kind==='aDoctors'?!personalWorkspace||!personalDoctors:
        !frequency||!coverage}>تنزيل تقرير التحليل PDF</button>
  </div>;
}

export {RepAnalysisDetail};
