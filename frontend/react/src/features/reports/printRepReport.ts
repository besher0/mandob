import {escapeHtml} from '../../utils/escapeHtml.mjs';
import type {Any} from '../../lib/legacyTypes';
import {typeLabels} from '../../lib/appHelpers';

function printRepReport(popup:Window|null,report:Any,repName:string){
  if(!popup)throw Error('المتصفح منع نافذة الطباعة. اسمح بالنوافذ المنبثقة لهذا الموقع.');
  const typeName=(type:string)=>typeLabels[type]||type;
  const rows=Array.isArray(report.rows)?report.rows:[];
  const details=rows.map((item:Any,index:number)=>
    '<tr><td>'+String(index+1)+'</td><td>'+escapeHtml(item.date)+
    '</td><td>'+escapeHtml(typeName(item.type))+'</td><td>'+
    escapeHtml((item.targets||[]).map((target:Any)=>target.name+
      ' ('+target.area+')').join('، ')||'—')+'</td><td>'+
    escapeHtml(item.note||'—')+'</td></tr>').join('');
  const content='<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">'+
    '<title>تقرير زيارات المندوب - idm</title>'+
    '<style>@page{size:A4;margin:16mm}body{font-family:Tahoma,Arial,sans-serif;color:#182746;direction:rtl;line-height:1.65;margin:0}'+
    'h1{font-size:22px;color:#0F245F;margin:0 0 4px}h2{font-size:16px;margin-top:26px}'+
    '.meta{color:#596981;font-size:12px}.metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:9px;margin:22px 0}'+
    '.metric{border:1px solid #dbe3f4;padding:12px;border-radius:8px}.metric b{display:block;font-size:21px;color:#0F245F}'+
    'table{width:100%;border-collapse:collapse;font-size:11px;table-layout:fixed}th,td{border:1px solid #dbe3f4;padding:8px;vertical-align:top;overflow-wrap:anywhere;text-align:right}'+
    'th{background:#edf1fa}tr{break-inside:avoid}th:nth-child(1){width:7%}th:nth-child(2){width:18%}th:nth-child(3){width:16%}'+
    '.foot{font-size:11px;color:#596981;margin-top:25px}'+
    '</style></head><body>'+
    '<h1>تقرير زيارات المندوب</h1><div class="meta">نظام idm — التقرير من السجلات المحفوظة</div>'+
    '<p><b>المندوب:</b> '+escapeHtml(repName)+'<br><b>الفترة:</b> '+
    escapeHtml(report.from)+' — '+escapeHtml(report.to)+'</p>'+
    '<div class="metrics">'+[
      ['الجولات',report.tours],['الجهات الطبية',report.totalTargets],
      ['الأطباء',report.byType?.DOCTOR],['الصيدليات',report.byType?.PHARMACY],
      ['المشافي',report.byType?.HOSPITAL],['متوسط يوم العمل',report.averagePerWorkingDay??'—'],
      ['تغطية السايكل',report.cycleCoverage===undefined?'—':report.cycleCoverage+'%']
    ].map(([name,value])=>'<div class="metric"><span>'+escapeHtml(name)+
      '</span><b>'+escapeHtml(value)+'</b></div>').join('')+'</div>'+
    '<p class="meta">أيام العمل في الفترة: '+escapeHtml(report.workingDays)+'</p>'+
    '<h2>تفاصيل الجولات والجهات المزارة</h2>'+
    '<table><thead><tr><th>#</th><th>التاريخ</th><th>نوع الجولة</th><th>الجهات والمنطقة وقت الزيارة</th><th>ملاحظة الجولة</th></tr></thead>'+
    '<tbody>'+(details||'<tr><td colspan="5">لم تُسجّل جولات في هذه الفترة</td></tr>')+
    '</tbody></table><p class="foot">تم إنشاء هذا التقرير من قاعدة بيانات idm وقت الطلب.</p></body></html>';
  popup.document.open();
  popup.onload=()=>{popup.focus();popup.print();};
  popup.document.write(content);
  popup.document.close();
}

export {printRepReport};
