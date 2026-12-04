import {useState} from 'react';
import {Notice} from '../../components/FormPrimitives';
import {escapeHtml} from '../../utils/escapeHtml.mjs';
import {RefAnalysisHead,RefAnalysisKpis,RefProductAnalysisCard,RefAnalysisEmpty} from '../../RepAnalysisV2Cards';
import type {Any} from '../../lib/legacyTypes';
import {today} from '../../lib/formValues';
import {useData} from '../../lib/dataHooks';

function RepProductAnalysis({refresh,navigate}:Any){
  const [period,setPeriod]=useState<'cycle'|'week'|'month'>('cycle');
  const periodQuery='?period='+encodeURIComponent(period)+'&onDate='+today();
  const {data,error}=useData('/analytics/product-performance'+periodQuery,refresh);
  const [query,setQuery]=useState('');
  const [selectedProductId,setSelectedProductId]=useState<string|null>(null);
  const {data:detail,error:detailError}=useData(
    selectedProductId?'/analytics/product-performance/'+selectedProductId+periodQuery:null,refresh);
  const {data:stockPlan,error:stockError}=useData(selectedProductId?'/rep-plan':null,refresh);
  const stockProduct=stockPlan?.products?.find((product:Any)=>product.id===selectedProductId);
  const distributionDates=Array.from(new Set<string>((detail?.rows||[])
    .filter((row:Any)=>Number(row.quantity)>0&&row.visitDate)
    .map((row:Any)=>String(row.visitDate)))).sort((a,b)=>b.localeCompare(a));
  const items=(data?.items||[]).filter((item:Any)=>
    item.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const promoted=(data?.items||[]).filter((item:Any)=>item.promotions>0);
  function savePdf(){
    if(!data)return;
    const popup=window.open('','_blank');
    if(!popup){window.alert('المتصفح منع نافذة التقرير. اسمح بالنوافذ المنبثقة ثم حاول مرة ثانية.');return;}
    const rows=(data.items||[]).map((item:Any,index:number)=>'<tr><td>'+String(index+1)+
      '</td><td>'+escapeHtml(item.name)+'</td><td>'+escapeHtml(item.promotions)+'</td><td>'+
      escapeHtml(item.quantity)+'</td><td>'+escapeHtml(item.lastPromotedAt||'—')+'</td></tr>').join('');
    popup.document.open();
    popup.document.write('<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">'+
      '<title>idm - أداء الأصناف</title><style>@page{size:A4;margin:12mm}*{box-sizing:border-box}'+
      'body{font-family:Tahoma,Arial,sans-serif;color:#182746;direction:rtl;line-height:1.5}'+
      'h1{color:#0F245F;margin-bottom:4px}p{color:#596981}.metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:16px 0}'+
      '.metric{border:1px solid #dbe3f4;border-radius:8px;padding:10px}.metric b{display:block;font-size:20px;color:#0F245F}.metric span{font-size:11px}'+
      'table{width:100%;border-collapse:collapse;font-size:10px}th,td{border:1px solid #dbe3f4;padding:7px;text-align:right}th{background:#edf1fa}</style></head><body>'+
      '<h1>أداء الأصناف</h1><p>السايكل: '+escapeHtml(data.cycleStart)+' — '+escapeHtml(data.cycleEnd)+'</p>'+
      '<p>الفترة: '+escapeHtml(data.periodStart||'—')+' — '+escapeHtml(data.periodEnd||'—')+'</p>'+
      '<div class="metrics"><div class="metric"><b>'+escapeHtml(data.totalPromotions)+'</b><span>جولات ترويج</span></div>'+
      '<div class="metric"><b>'+escapeHtml(data.totalQuantity)+'</b><span>إجمالي الكمية الموزعة</span></div>'+
      '<div class="metric"><b>'+escapeHtml(promoted.length)+'</b><span>أصناف تم ترويجها</span></div></div>'+
      '<table><thead><tr><th>#</th><th>الصنف</th><th>جولات الترويج</th><th>الكمية الموزعة</th><th>آخر ترويج</th></tr></thead>'+
      '<tbody>'+(rows||'<tr><td colspan="5">لا توجد أصناف مسندة</td></tr>')+'</tbody></table>'+
      '<script>window.onload=function(){window.focus();window.print();}<\/script></body></html>');
    popup.document.close();
  }
  return <div className="rep-home rep-analysis-detail rep-analysis-v2-ref">
    <RefAnalysisHead title="أداء الأصناف" onBack={()=>navigate('analytics')}/>
    <div className="list-card ref-analysis-filter">
      <div className="row"><div><strong>فلاتر التحليل</strong>
        <div className="meta">عدّل الفترة وابحث عن الصنف</div></div>
        <button className="secondary" type="button"
          onClick={()=>{setSelectedProductId(null);setPeriod('cycle');setQuery('');}}>
          إعادة ضبط</button>
      </div>
      <div className="date-pair">
        <select className="field" aria-label="فترة التحليل" value={period}
          onChange={event=>{setSelectedProductId(null);
            setPeriod(event.target.value as 'cycle'|'week'|'month');}}>
          <option value="cycle">السايكل الحالي</option>
          <option value="week">هذا الأسبوع</option>
          <option value="month">هذا الشهر</option>
        </select>
        <input className="field" type="search" aria-label="بحث عن صنف"
          value={query} placeholder="بحث باسم الصنف"
          onChange={event=>setQuery(event.target.value)}/>
      </div>
    </div>
    {error&&<Notice kind="error">{error}</Notice>}
    <p className="meta ref-analysis-period">
      <bdi>{data?.periodStart||'—'} — {data?.periodEnd||'—'}</bdi>
      {period!=='cycle'&&' • ترويج الفترة المحددة فقط.'}
    </p>
    <RefAnalysisKpis items={[
      {label:'جولات ترويج',value:data?data.totalPromotions:'—'},
      {label:'الكمية الموزعة',value:data?data.totalQuantity:'—'},
      {label:'أصناف تم ترويجها',value:data?promoted.length:'—'}
    ]}/>
    {!data&&!error?<RefAnalysisEmpty>جارٍ تحميل أداء الأصناف...</RefAnalysisEmpty>:
      <div className="ref-analysis-products">
        {items.map((item:Any)=><RefProductAnalysisCard key={item.id}
          item={item} onClick={()=>setSelectedProductId(item.id)}/>)}
        {data&&!items.length&&<RefAnalysisEmpty>لا توجد أصناف مطابقة.</RefAnalysisEmpty>}
      </div>}
    {detailError&&<Notice kind="error">{detailError}</Notice>}
    {selectedProductId&&!detail&&!detailError&&
      <RefAnalysisEmpty>جارٍ تحميل تفاصيل الصنف...</RefAnalysisEmpty>}
    {selectedProductId&&detail&&<div className="list-card ref-analysis-list-card ref-analysis-detail-panel">
      <div className="row">
        <strong>تفاصيل الصنف: {detail.name}</strong>
        <button type="button" className="btn small outline"
          onClick={()=>setSelectedProductId(null)}>إغلاق</button>
      </div>
      <RefAnalysisKpis items={[
        {label:'الكمية المتبقية عندك',value:stockProduct?.stockQuantity??'—'},
        {label:'الكمية الموزعة',value:detail.quantity}
      ]}/>
      {stockError&&<Notice kind="error">{stockError}</Notice>}
      <strong>سجل التوزيع</strong>
      {!distributionDates.length?<RefAnalysisEmpty>لا يوجد توزيع لهذا الصنف خلال الفترة المحددة.</RefAnalysisEmpty>:
        distributionDates.map(date=><article className="list-card ref-analysis-list-card" key={date}>
          <div className="row"><strong><bdi>{date}</bdi></strong></div>
        </article>)}
    </div>}
    <button className="ref-analysis-pdf" type="button" onClick={savePdf}
      disabled={!data}>تنزيل تقرير التحليل PDF</button>
  </div>;
}

export {RepProductAnalysis};
