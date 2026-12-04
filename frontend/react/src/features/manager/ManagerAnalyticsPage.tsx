import React,{useState} from 'react';
import {Notice,Empty} from '../../components/FormPrimitives';
import {downloadFile} from '../../utils/downloadFile.mjs';
import type {Any} from '../../lib/legacyTypes';
import {typeLabels} from '../../lib/appHelpers';
import {api} from '../../lib/appData';
import {today} from '../../lib/formValues';
import {useData} from '../../lib/dataHooks';
import {ManagerLegacyHead} from './ManagerUi';

function LegacyManagerAnalyticsPage({refresh,user}:Any){
  const [period,setPeriod]=useState<'cycle'|'week'|'month'>('cycle');
  const periodQuery='?period='+encodeURIComponent(period)+'&onDate='+today();
  const {data:analyticsSummary,error:analyticsError}=useData(
    '/analytics/summary'+periodQuery,refresh);
  const frequency=analyticsSummary?.frequency,coverage=analyticsSummary?.coverage;
  const frequencyError=analyticsError,coverageError=analyticsError;
  const {data:distribution,error:distributionError}=useData(
    '/manager/visit-distribution'+periodQuery,refresh);
  const [busy,setBusy]=useState(false),[downloadError,setDownloadError]=useState('');
  const rows=(frequency?.items||[]).filter((row:Any)=>!user.teamId||row.teamId===user.teamId);
  const target=rows.reduce((sum:number,row:Any)=>sum+(Number(row.target)||0),0);
  const done=rows.reduce((sum:number,row:Any)=>sum+
    Math.min(Number(row.done)||0,Number(row.target)||0),0);
  const plan=target?Math.min(100,Math.round(done/target*100)):0;
  // Use real all-history target visits for each rep, not only explicit goals.
  const reps=distribution?.byRep||[];
  const areaRows=(coverage?.areas||[]).filter((row:Any)=>!user.teamId||
    row.groupKey==='team:'+user.teamId);
  const typeCounts:Record<string,number>=distribution?.byType||
    {DOCTOR:0,PHARMACY:0,HOSPITAL:0};
  const totalVisits=Object.values(typeCounts).reduce((a:number,b:number)=>a+b,0);
  async function exportExcel(){
    if(busy)return;setBusy(true);setDownloadError('');
    try{
      await downloadFile('/api/analytics/frequency.xlsx'+periodQuery,'idm-team-analytics.xlsx','تعذر تصدير التحليلات');
    }catch(e:Any){setDownloadError(e.message);}finally{setBusy(false);}
  }
  const errors=[frequencyError,coverageError,distributionError].filter(Boolean);
  return <div className="manager-legacy-page">
    <ManagerLegacyHead title="التحليلات"
      subtitle="قراءة أداء الفريق والتغطية خلال الدورة"
      actions={<button className="btn" type="button" disabled={busy}
        onClick={exportExcel}>{busy?'جارٍ التصدير...':'تصدير Excel'}</button>}/>
    {errors.length>0&&<Notice kind="error">{errors[0]}</Notice>}
    {downloadError&&<Notice kind="error">{downloadError}</Notice>}
    <div className="manager-analytics-period-toolbar">
      <label className="field">الفترة
        <select value={period} onChange={e=>
          setPeriod(e.target.value as 'cycle'|'week'|'month')}>
          <option value="cycle">السايكل الحالي</option>
          <option value="week">هذا الأسبوع</option>
          <option value="month">هذا الشهر</option>
        </select>
      </label>
      <span className="muted">{distribution?.from||'—'} — {distribution?.to||'—'}</span>
      <small className="muted">الزيارات تخص الفترة المحددة، أما هدف تغطية الأطباء
        فهو هدف السايكل المعتمد.</small>
    </div>
    <div className="analytics-grid manager-analytics-grid">
      <div className="card section manager-analytics-card"><div className="section-head">
        <h3>تحقيق الخطة</h3></div>
        <div className="donut manager-donut" style={{'--manager-progress':plan+'%' } as React.CSSProperties}>
          <div><strong>{plan}%</strong><span>إنجاز</span></div></div>
        <p className="manager-centered-muted">تم إنجاز {done} زيارة من أصل {target} زيارة مستهدفة.</p>
      </div>
      <div className="card section manager-analytics-card"><div className="section-head">
        <h3>توزيع الجولات حسب النوع</h3></div>
        {Object.entries(typeLabels).map(([key,label])=>{
          const value=(typeCounts as Any)[key]||0;
          const percent=totalVisits?Math.round(value/totalVisits*100):0;
          return <div className="product-row" key={key}><b>{label}</b>
            <div className="progress"><i style={{width:percent+'%'}}/></div>
            <strong>{value}</strong></div>})}
      </div>
      <div className="card section manager-analytics-card"><div className="section-head">
        <h3>أداء المندوبين</h3></div>
        {reps.map((rep:Any)=>{
          const percent=rep.coverage??0;
          return <div className="product-row" key={rep.id}><b>{rep.name}</b>
            <div className="progress"><i style={{width:percent+'%'}}/></div>
            <strong>{percent}%</strong></div>})}
        {!reps.length&&<Empty text="لا يوجد مندوبون في الفريق"/>}
      </div>
      <div className="card section manager-analytics-card"><div className="section-head">
        <h3>تغطية المناطق</h3></div>
        {areaRows.map((area:Any)=><div className="product-row" key={area.areaId}><b>{area.areaName}</b>
          <div className="progress"><i style={{width:area.coverage+'%'}}/></div>
          <strong>{area.coverage}%</strong></div>)}
        {!areaRows.length&&<Empty text="لا توجد بيانات تغطية"/>}
      </div>
      <div className="card section manager-analytics-card"><div className="section-head">
        <h3>أداء المنتجات</h3></div>
        <p className="muted">عدد مرات ترويج كل صنف ضمن جولات الفريق في الفترة المحددة.</p>
        {(distribution?.byProduct||[]).map((product:Any)=>
          <div className="product-row" key={product.id}>
            <b>{product.name}</b>
            <span>{product.promotions} ترويج • {product.quantity} كمية</span>
          </div>)}
        {!distribution&&!distributionError&&<Empty text="جارٍ تحميل أداء المنتجات..."/>}
        {distribution&&!distribution.byProduct?.length&&<Empty text="لا يوجد ترويج أصناف خلال الفترة المحددة"/>}
      </div>
    </div>
  </div>;
}

export {LegacyManagerAnalyticsPage};
