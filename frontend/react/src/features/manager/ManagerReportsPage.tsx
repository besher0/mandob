import {useState} from 'react';
import {Notice,Empty} from '../../components/FormPrimitives';
import {downloadFile} from '../../utils/downloadFile.mjs';
import type {Any} from '../../lib/legacyTypes';
import {typeLabels} from '../../lib/appHelpers';
import './manager-workspace.css';
import {today} from '../../lib/formValues';
import {useData} from '../../lib/dataHooks';
import {printRepReport} from '../reports/printRepReport';
import {managerInitials} from './ManagerUi';
import {useCloseOnEscape} from '../../hooks/useCloseOnEscape';

function LegacyManagerReportsPage({refresh,user,governorate='all'}:Any){
  const companyAdmin=user?.role==='COMPANY_ADMIN';
  const [teamId,setTeamId]=useState(''),[repId,setRepId]=useState('');
  const {data:teams}=useData(companyAdmin?'/teams':null,refresh);
  const {data:users}=useData(companyAdmin?'/users':null,refresh);
  const [cursors,setCursors]=useState<string[]>([]);
  const filters=new URLSearchParams();
  if(companyAdmin&&teamId)filters.set('teamId',teamId);
  if(companyAdmin&&repId)filters.set('repId',repId);
  if(companyAdmin&&governorate!=='all')filters.set('governorate',governorate);
  const [search,setSearch]=useState(''),[selected,setSelected]=useState('');
  const [submittedFrom,setSubmittedFrom]=useState(''),[submittedTo,setSubmittedTo]=useState('');
  const query=new URLSearchParams(filters);
  if(search.trim())query.set('repName',search.trim());
  if(submittedFrom)query.set('submittedFrom',submittedFrom);
  if(submittedTo)query.set('submittedTo',submittedTo);
  const invalidRange=submittedFrom&&submittedTo&&submittedFrom>submittedTo;
  query.set('paginated','true');
  query.set('limit','50');
  if(cursors.length)query.set('cursor',cursors[cursors.length-1]);
  const {data:response,error}=useData(invalidRange?null:'/rep-reports?'+query.toString(),refresh);
  const data=Array.isArray(response)?response:response?.items;
  useCloseOnEscape(Boolean(selected),()=>setSelected(''));
  const {data:details,error:detailsError}=useData(
    selected?'/rep-reports/'+encodeURIComponent(selected):null,refresh);
  const shown=data||[];
  const [printError,setPrintError]=useState('');
  const initialStart=new Date(today()+'T00:00:00Z');
  initialStart.setUTCDate(initialStart.getUTCDate()-6);
  const [exportFrom,setExportFrom]=useState(initialStart.toISOString().slice(0,10));
  const [exportTo,setExportTo]=useState(today());
  const [exportBusy,setExportBusy]=useState(false),[exportError,setExportError]=useState('');
  async function exportUnified(){
    if(exportBusy)return;
    setExportBusy(true);setExportError('');
    try{
      const params=new URLSearchParams(filters);
      params.set('from',exportFrom);params.set('to',exportTo);
      await downloadFile('/api/reports/visits.xlsx?'+params.toString(),'idm-team-unified-report.xlsx','تعذر تنزيل التقرير');
    }catch(err:Any){setExportError(err.message||'تعذر تنزيل التقرير');}
    finally{setExportBusy(false);}
  }
  function printSubmitted(){
    if(!details)return;setPrintError('');
    const popup=window.open('','_blank');
    try{printRepReport(popup,details.snapshot,details.repName);}
    catch(err:Any){popup?.close();setPrintError(err.message||'تعذر طباعة التقرير');}
  }
  const snapshot=details?.snapshot;
  const rows=Array.isArray(snapshot?.rows)?snapshot.rows:[];
  const areas=[...new Set(rows.flatMap((row:Any)=>
    (row.targets||[]).map((target:Any)=>target.area).filter(Boolean)))];
  return <div className="manager-legacy-page manager-reports-page">
    <div className="manager-reports-filter-toolbar manager-filter-grid" role="search" aria-label="فلترة التقارير">
      <label className="filter-search">بحث
        <input type="search" maxLength={120} placeholder="اسم المندوب" value={search}
          onChange={event=>{setSearch(event.target.value);setCursors([])}}/>
      </label>
      {companyAdmin&&<>
        <label>الفريق<select value={teamId} onChange={event=>{
          setTeamId(event.target.value);setRepId('');setCursors([]);
        }}>
          <option value="">كل الفرق</option>
          {(teams||[]).map((team:Any)=><option key={team.id} value={team.id}>{team.name}</option>)}
        </select></label>
        <label>المندوب<select value={repId} onChange={event=>{
          setRepId(event.target.value);setCursors([]);
        }}>
          <option value="">كل المندوبين</option>
          {(users||[]).filter((u:Any)=>u.role==='REP').map((u:Any)=>
            <option key={u.id} value={u.id}>{u.name}</option>)}
        </select></label>
      </>}
      <label>رُفع من<input type="date" value={submittedFrom} onChange={e=>{setSubmittedFrom(e.target.value);setCursors([])}}/></label>
      <label>رُفع إلى<input type="date" value={submittedTo} onChange={e=>{setSubmittedTo(e.target.value);setCursors([])}}/></label>
      <button className="btn secondary" type="button" onClick={()=>{
        setSubmittedFrom('');setSubmittedTo('');setSearch('');setTeamId('');setRepId('');setCursors([]);
      }}>إعادة الضبط</button>
    </div>
    <div className="report-export-row">
      <strong role="status">{shown.length} تقرير في الصفحة</strong>
      <details><summary>تنزيل تقرير موحد</summary>
        <div className="manager-filter-grid">
          <label>الزيارات من<input type="date" value={exportFrom} onChange={e=>setExportFrom(e.target.value)}/></label>
          <label>الزيارات إلى<input type="date" value={exportTo} onChange={e=>setExportTo(e.target.value)}/></label>
          <button className="btn" type="button" onClick={exportUnified}
            disabled={exportBusy||!exportFrom||!exportTo||exportFrom>exportTo}>
            {exportBusy?'جارٍ التصدير...':'تنزيل Excel'}</button>
        </div>
      </details>
    </div>
    {exportError&&<Notice kind="error">{exportError}</Notice>}
      {invalidRange&&
        <Notice kind="error">تاريخ البداية يجب ألا يكون بعد تاريخ النهاية.</Notice>}
      {error&&<Notice kind="error">{error}</Notice>}
      <div className="card table-card manager-table-card manager-report-table">
        <table><thead><tr><th>المندوب</th><th>نوع التقرير</th><th>المحتوى</th>
          <th>الحالة</th><th>تاريخ الرفع</th><th></th></tr></thead>
          <tbody>{shown.map((item:Any)=><tr key={item.id}>
            <td><div className="rep"><div className="avatar">{managerInitials(item.repName)}</div>
              <div><b>{item.repName}</b><small>{teams?.find((team:Any)=>team.id===item.teamIdAtSubmission)?.name||'تقرير محفوظ'}</small></div></div></td>
            <td>تقرير زيارات</td><td>{item.totalTargets??0} زيارة</td>
            <td><span className="badge">مستلم</span></td>
            <td>{new Date(item.createdAt).toLocaleString('ar')}</td>
            <td><button className="btn" type="button"
              onClick={()=>setSelected(item.id)}>مراجعة التقرير</button></td>
          </tr>)}</tbody></table>
        {data&&shown.length===0&&<Empty text="لا توجد تقارير مطابقة للفلاتر الحالية"/>}
        {!data&&!error&&!invalidRange&&<Empty text="جارٍ تحميل التقارير..."/>}
      </div>
    {(cursors.length>0||response?.nextCursor)&&<div className="manager-pagination"><button className="btn secondary" type="button" disabled={!cursors.length} onClick={()=>setCursors(old=>old.slice(0,-1))}>السابق</button><span>الصفحة {cursors.length+1}</span><button className="btn secondary" type="button" disabled={!response?.nextCursor} onClick={()=>setCursors(old=>[...old,response.nextCursor])}>التالي</button></div>}
    {selected&&<div className="modal-backdrop show manager-inline-modal manager-report-review-backdrop"
      onMouseDown={e=>{if(e.currentTarget===e.target)setSelected('')}}>
      <div className="modal manager-report-review-modal" role="dialog" aria-modal="true" aria-label="مراجعة تقرير الزيارات">
        <div className="modal-head"><div><h3>مراجعة تقرير الزيارات</h3>
          <p>{details?.repName||''}{snapshot?' • '+snapshot.from+' — '+snapshot.to:''}</p></div>
          <button className="close-btn" type="button" aria-label="إغلاق التقرير" onClick={()=>setSelected('')}>✕</button>
        </div>
        {detailsError&&<Notice kind="error">{detailsError}</Notice>}
        {!details&&!detailsError?<Empty text="جارٍ تحميل التقرير..."/>:details&&<>
          <div className="manager-report-review-summary">
            <div><span>الفترة</span><strong>{snapshot.from} — {snapshot.to}</strong></div>
            <div><span>أيام العمل</span><strong>{snapshot.workingDays??'—'}</strong></div>
            <div><span>متوسط الزيارات / يوم عمل</span><strong>{snapshot.averagePerWorkingDay??'—'}</strong></div>
            <div><span>تغطية السايكل عند الإرسال</span>
              <strong>{snapshot.cycleCoverage===undefined?'—':snapshot.cycleCoverage+'%'}</strong></div>
            <div><span>المناطق التي ظهرت بالتقرير</span><strong>{areas.length}</strong></div>
          </div>
          <div className="stats-row manager-report-stats manager-report-main-stats">
            <div className="card small-stat"><span>الجولات</span><strong>{snapshot.tours??0}</strong></div>
            <div className="card small-stat"><span>الجهات المزارة</span><strong>{snapshot.totalTargets??0}</strong></div>
            <div className="card small-stat"><span>الأطباء</span><strong>{snapshot.byType?.DOCTOR||0}</strong></div>
            <div className="card small-stat"><span>الصيدليات</span><strong>{snapshot.byType?.PHARMACY||0}</strong></div>
            <div className="card small-stat"><span>المشافي</span><strong>{snapshot.byType?.HOSPITAL||0}</strong></div>
          </div>

          <div className="manager-report-review-section">
            <div className="manager-report-review-section-head">
              <div><h4>تفاصيل الجولات</h4><p>البيانات المحفوظة وقت إرسال التقرير.</p></div>
              <span className="badge">{rows.length} جولة</span>
            </div>
            {!rows.length?<Empty text="لا توجد جولات ضمن هذا التقرير"/>:
              <div className="manager-report-tour-list">{rows.map((row:Any,index:number)=>
                <div className="manager-report-tour" key={row.id||index}>
                  <div className="manager-report-tour-head">
                    <div><strong>جولة {index+1}</strong><small>{row.date}</small></div>
                    <span className="badge blue">{typeLabels[row.type]||row.type}</span>
                  </div>
                  <div className="manager-report-tour-meta">
                    <span>{row.targets?.length||0} جهة</span>
                    <span>{[...new Set((row.targets||[]).map((target:Any)=>target.area).filter(Boolean))].join('، ')||'منطقة غير مسجلة'}</span>
                  </div>
                  <div className="manager-report-targets">{(row.targets||[]).map((target:Any,targetIndex:number)=>
                    <div key={targetIndex}>
                      <b>{target.name||'—'}</b><small>{target.area||'منطقة غير مسجلة'}</small>
                    </div>)}</div>
                </div>)}</div>}
          </div>

          <div className="manager-report-review-actions">
            <button className="btn" type="button" onClick={printSubmitted}>طباعة التقرير / حفظ PDF</button>
            <button className="btn secondary" type="button" onClick={()=>setSelected('')}>إغلاق</button>
          </div>
          {printError&&<Notice kind="error">{printError}</Notice>}
        </>}
      </div>
    </div>}
  </div>;
}

export {LegacyManagerReportsPage};
