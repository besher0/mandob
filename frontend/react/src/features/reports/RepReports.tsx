import {useEffect,useState,useRef} from 'react';
import {useSearchParams} from 'react-router-dom';
import {Section,Notice,Empty} from '../../components/FormPrimitives';
import {reportRange} from '../../repReport.mjs';
import type {Any} from '../../lib/legacyTypes';
import {typeLabels} from '../../lib/appHelpers';
import {api,post} from '../../lib/appData';
import {today} from '../../lib/formValues';
import {useData} from '../../lib/dataHooks';
import {printRepReport} from './printRepReport';
import {RepAccountHeader} from '../rep/RepAccountHeader';

function RepSavedReportDetails({report,onPrint}:Any){
  const snapshot=report?.snapshot||{};
  const rows=Array.isArray(snapshot.rows)?snapshot.rows:[];
  const [shown,setShown]=useState(15);
  return <div className="rep-legacy-saved-report rep-full-report-detail">
    <div className="rep-legacy-report-detail-title">
      <strong>تفاصيل التقرير المحفوظ</strong>
      <small>{snapshot.from||'—'} — {snapshot.to||'—'}</small>
    </div>
    <div className="rep-legacy-report-overview">
      <div><strong>{snapshot.totalTargets??0}</strong><small>الزيارات</small></div>
      <div><strong>{snapshot.tours??0}</strong><small>الجولات</small></div>
      <div><strong>{snapshot.averagePerWorkingDay??'—'}</strong><small>متوسط يوم العمل</small></div>
      <div><strong>{snapshot.cycleCoverage===undefined?'—':snapshot.cycleCoverage+'%'}</strong>
        <small>تغطية السايكل عند الإرسال</small></div>
    </div>
    <div className="rep-legacy-report-type-stats">
      <span>أطباء: <b>{snapshot.byType?.DOCTOR??0}</b></span>
      <span>صيدليات: <b>{snapshot.byType?.PHARMACY??0}</b></span>
      <span>مشافي: <b>{snapshot.byType?.HOSPITAL??0}</b></span>
    </div>
    <h4 className="rep-legacy-detail-subtitle">الجولات والجهات المزارة</h4>
    {!rows.length&&<Empty text="لا توجد جولات مسجلة ضمن هذا التقرير"/>}
    {rows.slice(0,shown).map((visit:Any,index:number)=>
      <div className="rep-legacy-report-visit" key={visit.id||index}>
        <div className="rep-legacy-activity-head">
          <strong>جولة {typeLabels[visit.type]||visit.type}</strong>
          <small>{visit.date||'—'}</small>
        </div>
        <div className="rep-legacy-visit-summary">
          {(visit.targets||[]).map((target:Any,i:number)=>
            <small key={i}>{target.name||'جهة غير مسجلة'} • {target.area||'منطقة غير مسجلة'}</small>)}
          {!visit.targets?.length&&<small>لا توجد جهات مسجلة</small>}
        </div>
        {visit.note&&<div className="visit-note-detail">
          <strong>ملاحظة الجولة</strong><p>{visit.note}</p>
        </div>}
      </div>)}
    {rows.length>shown&&<button className="btn outline rep-legacy-report-open"
      type="button" onClick={()=>setShown(value=>value+15)}>
      عرض المزيد ({rows.length-shown} جولة متبقية)
    </button>}
    <button type="button" className="btn primary rep-legacy-report-open" onClick={onPrint}>
      طباعة التقرير / حفظ PDF
    </button>
  </div>;
}

function RepReports({refresh,user,navigate}:Any){
  const [params]=useSearchParams();
  const historyMode=params.get('view')==='history';
  const [mode,setMode]=useState('weekly');
  const [range,setRange]=useState(()=>({
    from:reportRange(today(),'weekly').from,to:today()
  }));
  const [busy,setBusy]=useState(''),[actionError,setActionError]=useState('');
  const [success,setSuccess]=useState(''),[sentVersion,setSentVersion]=useState(0);
  const [selectedReportId,setSelectedReportId]=useState('');
  const [olderPage,setOlderPage]=useState<{items:Any[],nextCursor:string|null}|null>(null);
  const [olderBusy,setOlderBusy]=useState(false),[olderError,setOlderError]=useState('');
  const olderGeneration=useRef(0),olderInFlight=useRef(false);
  useEffect(()=>{
    // New user, session/refresh or view invalidates the in-flight cursor.
    olderGeneration.current+=1;
    olderInFlight.current=false;
    setOlderPage(null);setOlderError('');setOlderBusy(false);
  },[historyMode,refresh,user.id,sentVersion]);
  function changeMode(next:string){
    setMode(next);
    if(next!=='custom'){
      const anchor=range.to&&/^\d{4}-\d{2}-\d{2}$/.test(range.to)?range.to:today();
      setRange({from:reportRange(anchor,next).from,to:anchor});
    }
  }
  const valid=/^\d{4}-\d{2}-\d{2}$/.test(range.from)&&
    /^\d{4}-\d{2}-\d{2}$/.test(range.to)&&range.from<=range.to&&
    range.to<=today();
  const query=new URLSearchParams({from:range.from,to:range.to}).toString();
  const {data,error}=useData(!historyMode&&valid?'/rep-report?'+query:null,refresh);
  const {data:sent,error:sentError}=useData(
    historyMode?'/rep-reports?paginated=true':'/rep-reports',
    String(refresh)+':'+sentVersion);
  const {data:savedReport,error:savedError}=useData(
    historyMode&&selectedReportId?'/rep-reports/'+encodeURIComponent(selectedReportId):null,refresh);
  function printSavedReport(){
    if(!savedReport)return;
    setActionError('');
    const popup=window.open('','_blank');
    try{printRepReport(popup,savedReport.snapshot,savedReport.repName);}
    catch(err:Any){popup?.close();setActionError(err.message||'تعذرت طباعة التقرير المحفوظ');}
  }
  async function printDetailed(){
    if(!valid||busy||!data)return;
    setActionError('');setSuccess('');
    const popup=window.open('','_blank');
    if(!popup){setActionError('المتصفح منع نافذة الطباعة. اسمح بالنوافذ المنبثقة وحاول ثانية.');return;}
    setBusy('print');
    try{
      popup.document.write('<html lang="ar" dir="rtl"><meta charset="utf-8"><body>جارٍ إعداد التقرير...</body></html>');
      const report=await api('/rep-report?'+query+'&details=true');
      printRepReport(popup,report,user.name);
    }catch(err:Any){popup.close();setActionError(err.message||'تعذر تجهيز التقرير');}
    finally{setBusy('');}
  }
  async function sendReport(){
    if(!valid||busy)return;
    setBusy('send');setActionError('');setSuccess('');
    try{
      await post('/rep-reports',{from:range.from,to:range.to});
      setSuccess('تم حفظ التقرير في سجلك وإرساله إلى '+(user.teamId?'مدير الفريق':'إدارة الشركة')+'.');
      setSentVersion(v=>v+1);
    }catch(err:Any){setActionError(err.message||'فشل حفظ وإرسال التقرير');}
    finally{setBusy('');}
  }
  const firstReports=Array.isArray(sent)?sent:Array.isArray(sent?.items)?sent.items:[];
  const savedList=historyMode?[...firstReports,...(olderPage?.items||[])]:firstReports;
  const nextCursor=historyMode?
    (olderPage===null?sent?.nextCursor:olderPage.nextCursor):null;
  async function loadOlderReports(){
    if(!historyMode||!nextCursor||olderInFlight.current)return;
    olderInFlight.current=true;setOlderBusy(true);setOlderError('');
    const generation=olderGeneration.current;
    try{
      const next=await api('/rep-reports?paginated=true&cursor='+encodeURIComponent(nextCursor));
      if(generation!==olderGeneration.current)return;
      if(!Array.isArray(next?.items))throw Error('صيغة أرشيف التقارير غير صحيحة');
      setOlderPage(current=>{
        const seen=new Set([...firstReports,...(current?.items||[])].map((row:Any)=>row.id));
        return {items:[...(current?.items||[]),
          ...next.items.filter((row:Any)=>!seen.has(row.id))],
          nextCursor:next.nextCursor||null};
      });
    }catch(error:Any){
      if(generation===olderGeneration.current)
        setOlderError(error.message||'تعذر تحميل التقارير الأقدم');
    }finally{
      if(generation===olderGeneration.current){
        olderInFlight.current=false;setOlderBusy(false);
      }
    }
  }
  const latest=savedList[0]||null;
  const typeName=mode==='weekly'?'الأسبوعي':mode==='daily'?'اليومي':'المخصص';
  if(historyMode)return <div className="rep-home rep-report-page rep-legacy-report-history">
    <RepAccountHeader title="سجل التقارير" onBack={()=>navigate('profile')}
      backLabel="الرجوع إلى حسابي"/>
    {sentError&&<Notice kind="error">{sentError}</Notice>}
    {!sent&&!sentError&&<Empty text="جارٍ تحميل التقارير المحفوظة..."/>}
    {sent&&!savedList.length&&<Empty text="ما في تقارير محفوظة أو مرسلة بعد"/>}
    {savedList.map((item:Any)=><div className="rep-legacy-activity-card" key={item.id}>
      <div className="rep-legacy-activity-head">
        <div><strong>تقرير {item.from===item.to?'يومي':'زيارات'}</strong>
          <small>{item.from} — {item.to}</small></div>
        <span className="rep-legacy-sent-badge">مرسل للمدير</span>
      </div>
      <small>{item.totalTargets??'—'} زيارة • {item.tours??'—'} جولة</small>
      <small>تاريخ الإرسال: {new Date(item.createdAt).toLocaleString('ar')}</small>
      <button type="button" className="btn outline rep-legacy-report-open"
        onClick={()=>setSelectedReportId(selectedReportId===item.id?'':item.id)}>
        {selectedReportId===item.id?'إغلاق التقرير':'عرض التقرير'}
      </button>
      {selectedReportId===item.id&&<>
        {savedError&&<Notice kind="error">{savedError}</Notice>}
        {!savedReport&&!savedError&&<Empty text="جارٍ تحميل التقرير..."/>}
        {savedReport?.id===item.id&&
          <RepSavedReportDetails key={item.id} report={savedReport} onPrint={printSavedReport}/>} 
      </>}
    </div>)}
    {olderError&&<Notice kind="error">{olderError}</Notice>}
    {nextCursor&&<button type="button" className="btn outline rep-report-more"
      disabled={olderBusy} onClick={loadOlderReports}>
      {olderBusy?'جارٍ تحميل تقارير أقدم...':'عرض تقارير أقدم'}
    </button>}
    {actionError&&<Notice kind="error">{actionError}</Notice>}
  </div>;
  return <div className="rep-home rep-report-page rep-legacy-reports">
    <RepAccountHeader title="التقارير" onBack={()=>navigate('dashboard')}
      backLabel="الرجوع إلى الرئيسية"/>
    <div className="rep-report-tabs rep-legacy-tabs" role="group" aria-label="نوع التقرير">
      {[
        {id:'weekly',label:'أسبوعي'},
        {id:'daily',label:'يومي'},
        {id:'custom',label:'مخصص'}
      ].map(item=><button type="button" key={item.id}
        className={mode===item.id?'active':''} aria-pressed={mode===item.id}
        onClick={()=>changeMode(item.id)}>{item.label}</button>)}
    </div>
    <div className="rep-legacy-list-card rep-legacy-range">
      <label>من تاريخ<input type="date" value={range.from}
        onChange={event=>{setMode('custom');setRange(previous=>({...previous,from:event.target.value}));}}/></label>
      <label>إلى تاريخ<input type="date" value={range.to}
        onChange={event=>{setMode('custom');setRange(previous=>({...previous,to:event.target.value}));}}/></label>
      {!valid&&<Notice kind="error">اختر فترة بداية ونهاية صحيحة للتقرير.</Notice>}
      {error&&<Notice kind="error">{error}</Notice>}
    </div>
    <div className="rep-medical-stats rep-legacy-stats-row">
      {[
        {label:'أطباء',number:data?.byType?.DOCTOR},
        {label:'صيدليات',number:data?.byType?.PHARMACY},
        {label:'مشافي',number:data?.byType?.HOSPITAL}
      ].map(item=><div key={item.label}><strong>{data?item.number:'—'}</strong>
        <small>{item.label}</small></div>)}
    </div>
    <div className="rep-report-preview rep-legacy-report-preview">
      <div className="rep-legacy-activity-head">
        <strong>معاينة التقرير {typeName}</strong>
        <span className="rep-legacy-sent-badge">
          {data?'جاهز':'بانتظار البيانات'}</span>
      </div>
      <p>{data?data.totalTargets+' زيارة • متوسط '+(data.averagePerWorkingDay??0)+
        ' في يوم العمل • تغطية السايكل '+data.cycleCoverage+'% • '+
        data.tours+' جولة':'جارٍ تحميل التقرير...'}</p>
      <small>{range.from} — {range.to}</small>
    </div>
    <div className="rep-legacy-list-card rep-legacy-average-card">
      <div className="rep-legacy-activity-head">
        <strong>المتوسط {mode==='weekly'?'الأسبوعي':mode==='daily'?'اليومي':'للفترة'}</strong>
        <strong>{data?data.totalTargets+' زيارة':'—'}</strong>
      </div>
      <small>متوسط {data?.averagePerWorkingDay??'—'} زيارة يومياً خلال {data?.workingDays??'—'} يوم عمل.</small>
    </div>
    <div className="rep-report-actions rep-legacy-dual-actions">
      <button className="btn outline" type="button" disabled={!data||!valid||Boolean(busy)}
        onClick={printDetailed}>
        {busy==='print'?'جارٍ تجهيز التقرير...':'تنزيل PDF'}
      </button>
      <button className="btn primary" type="button" disabled={!data||!valid||Boolean(busy)}
        onClick={sendReport}>
        {busy==='send'?'جارٍ الإرسال...':'حفظ وإرسال للمدير'}
      </button>
    </div>
    <small className="muted">لتنزيل التقرير اختر «حفظ بتنسيق PDF» من نافذة الطباعة.</small>
    {actionError&&<Notice kind="error">{actionError}</Notice>}
    {success&&<Notice kind="success">{success}</Notice>}
    <div className="rep-legacy-section-title">
      <h3>آخر التقارير المحفوظة</h3>
      <button type="button" onClick={()=>navigate('reports',{view:'history'})}>عرض السجل</button>
    </div>
    {sentError&&<Notice kind="error">{sentError}</Notice>}
    {!sent&&!sentError&&<Empty text="جارٍ تحميل التقارير..."/>}
    {sent&&!latest&&<Empty text="لم يتم حفظ أي تقارير بعد"/>}
    {latest&&<div className="rep-legacy-activity-card">
      <div className="rep-legacy-activity-head">
        <div><strong>تقرير زيارات محفوظ</strong>
          <small>{latest.from} — {latest.to}</small></div>
        <span className="rep-legacy-sent-badge">مرسل</span>
      </div>
      <small>{latest.totalTargets??'—'} زيارة • {latest.tours??'—'} جولة</small>
      <small>أُرسل بتاريخ {new Date(latest.createdAt).toLocaleString('ar')}</small>
      <button type="button" className="btn outline rep-legacy-report-open"
        onClick={()=>navigate('reports',{view:'history'})}>عرض التقرير</button>
    </div>}
  </div>;
}

function SubmittedRepReports({refresh}:Any){
  const {data,error}=useData('/rep-reports',refresh);
  const [selected,setSelected]=useState('');
  const {data:details,error:detailsError}=useData(
    selected?'/rep-reports/'+encodeURIComponent(selected):null,refresh);
  const [printError,setPrintError]=useState('');
  function printSubmitted(){
    if(!details)return;
    setPrintError('');
    const popup=window.open('','_blank');
    try{printRepReport(popup,details.snapshot,details.repName);}
    catch(err:Any){popup?.close();setPrintError(err.message||'تعذر طباعة التقرير');}
  }
  return <Section title="تقارير المندوبين المستلمة">
    
    {error&&<Notice kind="error">{error}</Notice>}
    {!data&&!error&&<Empty text="جارٍ تحميل التقارير..."/>}
    {data&&!data.length&&<Empty text="لم يتم إرسال تقارير بعد"/>}
    {data?.map((item:Any)=><button className="rep-submitted-item rep-submitted-button"
      type="button" key={item.id} onClick={()=>setSelected(item.id===selected?'':item.id)}>
      <span><strong>{item.repName}</strong><small>{item.from} — {item.to}</small></span>
      <small>{new Date(item.createdAt).toLocaleString('ar')}</small>
    </button>)}
    {selected&&detailsError&&<Notice kind="error">{detailsError}</Notice>}
    {selected&&details&&<div className="rep-report-preview rep-submitted-details">
      <div className="rep-entry-heading"><strong>تقرير {details.repName}</strong>
        <span>{details.snapshot.from} — {details.snapshot.to}</span></div>
      <p>{details.snapshot.totalTargets} زيارة لجهات طبية في {details.snapshot.tours} جولة</p>
      <small>أطباء: {details.snapshot.byType?.DOCTOR||0} • صيدليات: {details.snapshot.byType?.PHARMACY||0}
        {' '}• مشافي: {details.snapshot.byType?.HOSPITAL||0} • تغطية السايكل:
        {' '}{details.snapshot.cycleCoverage===undefined?'—':details.snapshot.cycleCoverage+'%'}</small>
      <button type="button" className="btn primary" onClick={printSubmitted}>
        طباعة التقرير / حفظ PDF</button>
      {printError&&<Notice kind="error">{printError}</Notice>}
    </div>}
  </Section>;
}

export {RepReports,SubmittedRepReports};
