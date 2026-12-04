import {useEffect,useState} from 'react';
import {DoctorExcelImport} from '../doctors/DoctorExcelImport';
import {Notice,Empty} from '../../components/FormPrimitives';
import {downloadFile} from '../../utils/downloadFile.mjs';
import type {Any} from '../../lib/legacyTypes';
import {api,post,patch} from '../../lib/appData';
import {val} from '../../lib/formValues';
import {useData,useCompleteMedicalDirectory} from '../../lib/dataHooks';
import {MedicalDetailsDialog,MedicalCreateDialog,MedicalEditDialog} from '../doctors/MedicalDialogs';
import {CompanyLegacyHead,companyCity} from './CompanyUi';
import {CompanyModal} from './CompanyModal';

function CompanyDataPage({refresh,done,user,kind,governorate='all'}:Any){
  const tab=kind as 'doctors'|'pharmacies'|'hospitals';
  const [search,setSearch]=useState('');
  const [city,setCity]=useState(governorate!=='all'?governorate:'all');
  const [areaId,setAreaId]=useState('all');
  const [specialtyFilter,setSpecialtyFilter]=useState('');
  const [gradeFilter,setGradeFilter]=useState('');
  const [categoryFilter,setCategoryFilter]=useState('');
  useEffect(()=>{
    setCity(governorate!=='all'?governorate:'all');
    setAreaId('all');
    setSpecialtyFilter('');setGradeFilter('');setCategoryFilter('');
  },[governorate,kind]);
  const [modal,setModal]=useState<'add'|'details'|'edit'|'import'|null>(null);
  const [selected,setSelected]=useState<Any>(null);
  const {data:detailStats,error:detailStatsError}=useData(
    modal==='details'&&selected?'/manager/medical-stats?kind='+encodeURIComponent(tab)+'&entityId='+encodeURIComponent(selected.id):null,refresh);
  const detailStat=detailStats?.find((row:Any)=>row.id===selected?.id);
  const detailCoverage=detailStats&&selected?(detailStat?.coverage??0):null;
  const [actionError,setActionError]=useState('');
  const [busy,setBusy]=useState(false);
  const [exportBusy,setExportBusy]=useState(false);
  const {data:areas,error:areasError}=useData('/areas',refresh);

  const {data:doctors,error:doctorError}=useCompleteMedicalDirectory(
    tab==='doctors'?'/doctors?includeArchived=true':null,refresh);
  const {data:pharmacies,error:pharmacyError}=useCompleteMedicalDirectory(
    tab==='pharmacies'?'/pharmacies?includeArchived=true':null,refresh);
  const {data:hospitals,error:hospitalError}=useCompleteMedicalDirectory(
    tab==='hospitals'?'/hospitals?includeArchived=true':null,refresh);
  const {data:specialtyOptions}=useData('/specialties',refresh);
  const {data:provinces}=useData('/provinces',refresh);
  const currentMedicalData=tab==='doctors'?doctors:tab==='pharmacies'?pharmacies:hospitals;
  const currentMedicalError=tab==='doctors'?doctorError:
    tab==='pharmacies'?pharmacyError:hospitalError;
  const medicalLoading=currentMedicalData===null&&!currentMedicalError;
  const cities:string[]=[...new Set<string>([
    ...(provinces||[]).map((row:Any)=>row.name),
    ...(areas||[]).map((area:Any)=>companyCity(area))
  ].filter((name:string)=>name&&name!=='غير محددة'))].sort((a,b)=>a.localeCompare(b,'ar'));
  const cityAreas=(areas||[]).filter((area:Any)=>
    city==='all'||companyCity(area)===city);
  const areaById=new Map<string,Any>((areas||[]).map((area:Any)=>[area.id,area]));
  const medicalAreas=(row:Any):Any[]=>{
    // Medical endpoints already include the area. Render their results even
    // when the separate /areas request is slow or unavailable.
    const directAreas=[row.area,...(row.doctorAreas||[]).map((link:Any)=>link.area)]
      .filter((area:Any)=>area?.id);
    const directById=new Map<string,Any>(directAreas.map((area:Any)=>[area.id,area]));
    const ids=[row.areaId,row.area?.id,...(row.doctorAreas||[])
      .map((link:Any)=>link.areaId||link.area?.id)].filter(Boolean);
    const matched=ids.map((id:string)=>areaById.get(id)||directById.get(id)).filter(Boolean);
    return [...new Map(matched.map((area:Any)=>[area.id,area])).values()];
  };
  useEffect(()=>{if(areaId!=='all'&&!cityAreas.some((area:Any)=>area.id===areaId))setAreaId('all');},[city,areas]);
  const allRows=tab==='doctors'?(doctors||[]):tab==='pharmacies'?(pharmacies||[]):(hospitals||[]);
  const doctorSpecialties:string[]=[...new Set<string>([
    ...(specialtyOptions||[]),...(doctors||[]).map((doctor:Any)=>doctor.specialty)
  ].map((name:Any)=>String(name||'').trim()).filter(Boolean))]
    .sort((a,b)=>a.localeCompare(b,'ar'));
  const normalized=search.trim().toLocaleLowerCase();
  const rows=allRows.filter((row:Any)=>{
    const assignedAreas=medicalAreas(row);
    if(city!=='all'&&!assignedAreas.some((area:Any)=>companyCity(area)===city))
      return false;
    if(areaId!=='all'&&!assignedAreas.some((area:Any)=>area.id===areaId))
      return false;
    if(tab==='doctors'&&specialtyFilter&&String(row.specialty||'').trim()!==specialtyFilter)
      return false;
    if(tab!=='hospitals'&&gradeFilter&&row.grade!==gradeFilter)return false;
    if(tab==='hospitals'&&categoryFilter&&row.category!==categoryFilter)return false;
    return !normalized||[
      row.name,row.specialty,row.kind,row.category,row.grade,row.city,
      ...assignedAreas.flatMap((area:Any)=>[area.name,companyCity(area),area.group?.name])
    ].some(value=>String(value||'').toLocaleLowerCase().includes(normalized));
  });
  const labelsMap:Any={doctors:['الأطباء','طبيب'],pharmacies:['الصيدليات','صيدلية'],
    hospitals:['المشافي','مشفى']};
  const currentLabel=labelsMap[tab][0],singleLabel=labelsMap[tab][1];
  const errors=[currentMedicalError,areasError].filter(Boolean);
  function openEdit(row:Any){setSelected(row);setModal('details');setActionError('');}
  async function toggleStatus(){
    if(!selected||busy)return;
    setBusy(true);setActionError('');
    try{await patch('/'+tab+'/'+selected.id+'/status',{active:!selected.active});
      setModal(null);setSelected(null);done();}
    catch(e:Any){setActionError(e.message||'تعذر تغيير حالة السجل');}
    finally{setBusy(false);}
  }
  async function exportCurrent(){
    if(exportBusy)return;
    setExportBusy(true);setActionError('');
    try{
      await downloadFile('/api/reports/medical.xlsx?kind='+encodeURIComponent(tab)+
        '&includeArchived=true','idm-'+tab+'.xlsx','تعذر تصدير القائمة');
    }catch(e:Any){setActionError(e.message);}finally{setExportBusy(false);}
  }
  return <div className="company-data-page company-data-legacy">
    <CompanyLegacyHead title={currentLabel} subtitle={'عرض وإدارة '+currentLabel+' ضمن المحافظة المختارة'}
      actions={<div className="company-data-head-actions">
        {tab==='doctors'&&<button className="outline-button" type="button" onClick={()=>setModal('import')}>استيراد Excel</button>}
        <button className="outline-button" type="button" disabled={exportBusy}
          onClick={exportCurrent}>{exportBusy?'جارٍ التصدير...':'تصدير Excel'}</button>
        <button className="primary-button" type="button"
          onClick={()=>{setSelected(null);setModal('add')}}>
          + إضافة {singleLabel}</button></div>}/>
    {errors.length>0&&<Notice kind="error">{errors[0]}</Notice>}
    {actionError&&<Notice kind="error">{actionError}</Notice>}
    <section className="company-v2-data-panel" aria-label={currentLabel}>
      <h3>{currentLabel} في المحافظات</h3>
    <div className="data-toolbar"><div className="data-search"><span>⌕</span>
      <input aria-label={'البحث في '+currentLabel} value={search} onChange={e=>setSearch(e.target.value)} placeholder={'البحث في '+currentLabel+'...'}/></div>
      <select aria-label="اختيار المحافظة" value={city}
        onChange={e=>{setCity(e.target.value);setAreaId('all');setSearch('')}}>
          <option value="all">كل المحافظات</option>
        {cities.map(item=><option key={item} value={item}>{item}</option>)}</select>
      <select aria-label="فلترة المنطقة" value={areaId} onChange={e=>setAreaId(e.target.value)}><option value="all">كل المناطق</option>
        {cityAreas.map((area:Any)=><option key={area.id} value={area.id}>{area.name}</option>)}</select>
      {tab==='doctors'&&<select aria-label="فلترة اختصاص الطبيب" value={specialtyFilter}
        onChange={e=>setSpecialtyFilter(e.target.value)}>
        <option value="">كل الاختصاصات</option>
        {doctorSpecialties.map(name=><option key={name} value={name}>{name}</option>)}
      </select>}
      {tab!=='hospitals'&&<select aria-label="فلترة التصنيف" value={gradeFilter}
        onChange={event=>setGradeFilter(event.target.value)}>
        <option value="">كل التصنيفات</option>
        {['A','B','C'].map(value=><option key={value} value={value}>{value}</option>)}
      </select>}
      {tab==='hospitals'&&<select aria-label="نوع المنشأة" value={categoryFilter}
        onChange={event=>setCategoryFilter(event.target.value)}>
        <option value="">كل أنواع المنشآت</option>
        {[...new Set<string>(['حكومي','خاص','تخصصي','مركز طبي',...allRows.map((row:Any)=>String(row.category||'')).filter(Boolean)])].map(value=>
          <option key={value} value={value}>{value}</option>)}
      </select>}
      {Boolean(search||areaId!=='all'||specialtyFilter||gradeFilter||categoryFilter)&&
        <button type="button" className="outline-button company-data-reset"
          onClick={()=>{setSearch('');setAreaId('all');setSpecialtyFilter('');setGradeFilter('');setCategoryFilter('')}}>↻ مسح الفلاتر</button>}
    </div>
    {Boolean(search||areaId!=='all'||specialtyFilter||gradeFilter||categoryFilter)&&<div className="company-data-active-filters"
      aria-label="الفلاتر النشطة">
      {search&&<button type="button" onClick={()=>setSearch('')}>بحث: {search} ×</button>}
      {areaId!=='all'&&<button type="button" onClick={()=>setAreaId('all')}>
        {(areas||[]).find((area:Any)=>area.id===areaId)?.name||'المنطقة'} ×</button>}
      {tab==='doctors'&&specialtyFilter&&<button type="button"
        onClick={()=>setSpecialtyFilter('')}>اختصاص: {specialtyFilter} ×</button>}
      {gradeFilter&&<button type="button" onClick={()=>setGradeFilter('')}>تصنيف: {gradeFilter} ×</button>}
      {categoryFilter&&<button type="button" onClick={()=>setCategoryFilter('')}>نوع المنشأة: {categoryFilter} ×</button>}
    </div>}
    <p className="company-data-results-count" aria-live="polite">
      {medicalLoading?'جارٍ تحميل '+currentLabel+'...':
        rows.length+' نتيجة معروضة من '+allRows.length+' سجل في '+currentLabel+
        (city==='all'?' — كل المحافظات':' — محافظة '+city)}</p>
    <div className="data-panel active">
      {medicalLoading?<Empty text={'جارٍ تحميل '+currentLabel+' من السيرفر...'}/>:
      currentMedicalError?<Empty text={'تعذر تحميل '+currentLabel+'. أعد المحاولة من زر التحديث.'}/>:
      rows.length===0?<div className="company-medical-empty-state">
        <Empty text={allRows.length?
          'توجد سجلات، لكن لا توجد نتائج مطابقة للفلاتر المحددة.':
          'لم يرجع السيرفر أي سجلات من '+currentLabel+'.'}/>
        {allRows.length>0&&<button type="button" className="outline-button" onClick={()=>{
          setSearch('');setCity('all');setAreaId('all');setSpecialtyFilter('');setGradeFilter('');setCategoryFilter('');
        }}>عرض كل {currentLabel}</button>}
        <button type="button" className="outline-button" onClick={done}>
          تحديث {currentLabel}</button>
      </div>:
      <div className="data-table">
        <div className={'data-table-head company-data-columns '+tab}>
          <span>{tab==='doctors'?'الطبيب':tab==='pharmacies'?'الصيدلية':'المشفى'}</span>
          <span>{tab==='doctors'?'الاختصاص':'النوع'}</span><span>المحافظة</span><span>المنطقة</span>
          <span>{tab==='hospitals'?'الهدف':'التصنيف'}</span><span>الإجراءات</span></div>
        <div className="doctors-grid">{rows.map((row:Any)=><div className={'data-table-row company-data-columns '+tab} key={row.id}>
          <span><b>{row.name}</b>{row.active===false&&<small className="archived-label">مؤرشف</small>}</span>
          <span>{row.specialty||row.kind||row.category||'—'}</span><span>{[...new Set<string>(medicalAreas(row).map((area:Any)=>
            companyCity(area)))].join('، ')||'غير محددة'}</span>
          <span>{medicalAreas(row).map((area:Any)=>area.name).join('، ')||'—'}</span>
          <span>{tab==='hospitals'?row.target:(row.grade?<i className={'grade-badge grade-'+String(row.grade).toLowerCase()}>{row.grade}</i>:'—')}</span>
          <button className="company-medical-details-button" type="button" onClick={()=>openEdit(row)}>التفاصيل</button>
        </div>)}</div>
      </div>}
    </div>

    </section>
    {modal==='add'&&<MedicalCreateDialog kind={tab} areas={cityAreas} specialties={specialtyOptions||[]}
      companyMode loading={!areas||!specialtyOptions} loadError={areasError}
      onClose={()=>setModal(null)} onSave={async(fd:FormData)=>{
        const area=cityAreas.find((item:Any)=>item.id===val(fd,'areaId'));
        if(!area)throw Error('اختر منطقة متاحة أولاً');
        const body:Any={name:val(fd,'name'),areaId:area.id};
        if(tab==='doctors'){
          body.specialty=val(fd,'specialty');body.grade=val(fd,'grade')||'C';
          body.city=companyCity(area);
        }else if(tab==='pharmacies'){
          body.grade=val(fd,'grade')||'A';body.kind=val(fd,'kind')||'مستقلة';
          body.target=Number(val(fd,'target'));
        }else{
          body.category=val(fd,'category')||'خاص';body.specialty=val(fd,'specialty')||'عام';
          body.target=Number(val(fd,'target'));
        }
        await post('/'+tab,body);setModal(null);done();
      }}/>}
    {modal==='details'&&selected&&<MedicalDetailsDialog entity={selected}
      areaLabel={medicalAreas(selected).map((area:Any)=>area.name).join('، ')}
      lastVisit={detailStatsError?'—':detailStat?.lastVisit||(detailStats?'لم تتم زيارته بعد':'جارٍ التحميل...')}
      total={detailStats?detailStat?.total??0:null} coverage={detailCoverage} error={detailStatsError}
      onClose={()=>{setModal(null);setSelected(null)}} onEdit={()=>setModal('edit')}/>}
    {modal==='edit'&&selected&&<MedicalEditDialog key={selected.id} kind={tab} entity={selected}
      specialties={specialtyOptions||[]} areaLabel={medicalAreas(selected).map((area:Any)=>area.name).join('، ')}
      onClose={()=>setModal('details')} onToggleStatus={toggleStatus} statusBusy={busy} statusError={actionError}
      onSave={async(fd:FormData)=>{
        const changes:Any={name:val(fd,'name')};
        if(tab==='doctors'){
          changes.specialty=val(fd,'specialty');changes.grade=val(fd,'grade');changes.city=val(fd,'city')||null;
        }else if(tab==='pharmacies'){
          changes.kind=val(fd,'kind');changes.grade=val(fd,'grade');changes.target=Number(val(fd,'target'));
        }else{
          changes.category=val(fd,'category');changes.specialty=val(fd,'specialty');changes.target=Number(val(fd,'target'));
        }
        await patch('/'+tab+'/'+selected.id,changes);
        setModal(null);setSelected(null);done();
      }}/>}
    <CompanyModal open={modal==='import'} title="استيراد الأطباء من Excel"
 onClose={()=>setModal(null)} wide>
      <div className="company-embedded-v2"><DoctorExcelImport done={()=>{done();setModal(null)}}/></div>
    </CompanyModal>
  </div>;
}

export {CompanyDataPage};
