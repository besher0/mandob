import {DoctorRow,doctorHeaders,doctorTextValues} from '../doctors/DoctorTextFields';
import React,{useEffect,useState} from 'react';
import {DoctorExcelImport} from '../doctors/DoctorExcelImport';
import {Notice,Empty} from '../../components/FormPrimitives';
import {downloadFile} from '../../utils/downloadFile.mjs';
import type {Any} from '../../lib/legacyTypes';
import {post,patch} from '../../lib/appData';
import {val} from '../../lib/formValues';
import {useData,useCompleteMedicalDirectory} from '../../lib/dataHooks';
import {MedicalDetailsDialog,MedicalCreateDialog,MedicalEditDialog} from '../doctors/MedicalDialogs';
import {companyCity} from './CompanyUi';
import {ManagerLegacyHead} from '../manager/ManagerUi';
import {CompanyModal} from './CompanyModal';

function CompanyDataPage({refresh,done,user,kind,governorate='all'}:Any){
  const tab=kind as 'doctors'|'pharmacies'|'hospitals';
  const [search,setSearch]=useState('');
  const [city,setCity]=useState(governorate!=='all'?governorate:'all');
  const [areaId,setAreaId]=useState('all');
  const [specialtyFilter,setSpecialtyFilter]=useState('');
  const [gradeFilter,setGradeFilter]=useState('');
  const [categoryFilter,setCategoryFilter]=useState('');
  const [teamId,setTeamId]=useState('');
  const [status,setStatus]=useState('all');
  const [includeArchived,setIncludeArchived]=useState(false);
  const [page,setPage]=useState(0),pageSize=100;
  const [collapsedSpecialties,setCollapsedSpecialties]=useState<string[]>([]);
  const [hiddenSpecialties,setHiddenSpecialties]=useState<string[]>([]);
  const [specialtyOrder,setSpecialtyOrder]=useState<string[]>([]);
  useEffect(()=>setPage(0),[search,city,areaId,specialtyFilter,gradeFilter,categoryFilter,
    teamId,status,includeArchived,kind]);
  useEffect(()=>{
    setCity(governorate!=='all'?governorate:'all');
    setAreaId('all');setTeamId('');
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
  const {data:teams,error:teamsError}=useData('/teams',refresh);
  const {data:teamAreas,error:teamAreasError}=useData(teamId?
    '/areas?teamId='+encodeURIComponent(teamId):null,refresh);
  const teamAreaIds=new Set((teamAreas||[]).map((area:Any)=>area.id));
  const archiveQuery='includeArchived='+String(includeArchived);
  const {data:medicalStats,error:statsError}=useCompleteMedicalDirectory(
    '/manager/medical-stats?directory=true&kind='+encodeURIComponent(tab)+'&'+archiveQuery,refresh);
  const statsById=new Map<string,Any>((medicalStats||[]).map((row:Any)=>[row.id,row]));

  const {data:doctors,error:doctorError}=useCompleteMedicalDirectory(
    tab==='doctors'?'/doctors?'+archiveQuery:null,refresh);
  const {data:pharmacies,error:pharmacyError}=useCompleteMedicalDirectory(
    tab==='pharmacies'?'/pharmacies?'+archiveQuery:null,refresh);
  const {data:hospitals,error:hospitalError}=useCompleteMedicalDirectory(
    tab==='hospitals'?'/hospitals?'+archiveQuery:null,refresh);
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
    // Combined filters must match the same assigned area for multi-area doctors.
    if(teamId&&!assignedAreas.some((area:Any)=>teamAreaIds.has(area.id)&&
      (city==='all'||companyCity(area)===city)&&(areaId==='all'||area.id===areaId)))return false;
    if(status==='attention'&&!(statsById.has(row.id)&&statsById.get(row.id).coverage<50))return false;
    if(tab==='doctors'&&specialtyFilter&&String(row.specialty||'').trim()!==specialtyFilter)
      return false;
    if(tab!=='hospitals'&&gradeFilter&&row.grade!==gradeFilter)return false;
    if(tab==='hospitals'&&categoryFilter&&row.category!==categoryFilter)return false;
    return !normalized||[
      row.name,row.specialty,row.kind,row.category,row.grade,row.city,
      ...assignedAreas.flatMap((area:Any)=>[area.name,companyCity(area),area.group?.name])
    ].some(value=>String(value||'').toLocaleLowerCase().includes(normalized));
  });
  const filtersLoading=Boolean((teamId&&!teamAreas&&!teamAreasError)||
    (status==='attention'&&!medicalStats&&!statsError)||(city!=='all'&&!areas&&!areasError));
  const filterError=Boolean((teamId&&teamAreasError)||(status==='attention'&&statsError)||
    (city!=='all'&&areasError));
  const maxPage=Math.max(0,Math.ceil(rows.length/pageSize)-1);
  const currentPage=Math.min(page,maxPage);
  const shown=rows.slice(currentPage*pageSize,(currentPage+1)*pageSize);
  const specialtyGroups=new Map<string,Any[]>();
  if(tab==='doctors')for(const item of shown){
    const name=String(item.specialty||'بلا اختصاص').trim()||'بلا اختصاص';
    if(!specialtyGroups.has(name))specialtyGroups.set(name,[]);
    specialtyGroups.get(name)!.push(item);
  }
  const compareSpecialty=(a:string,b:string)=>{
    const ai=specialtyOrder.indexOf(a),bi=specialtyOrder.indexOf(b);
    return (ai<0?Number.MAX_SAFE_INTEGER:ai)-(bi<0?Number.MAX_SAFE_INTEGER:bi)||
      a.localeCompare(b,'ar');
  };
  const orderedSpecialties=[...new Set([...doctorSpecialties,...specialtyGroups.keys()])].sort(compareSpecialty);
  const doctorGroups=[...specialtyGroups].sort(([a],[b])=>compareSpecialty(a,b))
    .filter(([name])=>!hiddenSpecialties.includes(name));
  function moveSpecialty(name:string,nextIndex:number){
    const order=[...orderedSpecialties],current=order.indexOf(name);
    if(current<0||nextIndex<0||nextIndex>=order.length)return;
    order.splice(current,1);order.splice(nextIndex,0,name);setSpecialtyOrder(order);
  }
  const reset=()=>{
    setSearch('');setCity(governorate!=='all'?governorate:'all');setAreaId('all');
    setSpecialtyFilter('');setGradeFilter('');setCategoryFilter('');setTeamId('');
    setStatus('all');setPage(0);
  };
  const hasFilters=Boolean(search||city!=='all'||areaId!=='all'||specialtyFilter||
    gradeFilter||categoryFilter||teamId||status!=='all');
  const labelsMap:Any={doctors:['الأطباء','طبيب'],pharmacies:['الصيدليات','صيدلية'],
    hospitals:['المشافي والمراكز','مشفى']};
  const currentLabel=labelsMap[tab][0],singleLabel=labelsMap[tab][1];
  const errors=[currentMedicalError,areasError,teamsError,teamAreasError,statsError].filter(Boolean);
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
  const lastVisit=(row:Any)=>statsError?'—':statsById.get(row.id)?.lastVisit||
    (statsById.has(row.id)?'لم تتم زيارته بعد':medicalStats?'—':'جارٍ التحميل...');
  function renderMedicalRow(row:Any){
    const stat=statsById.get(row.id);
    const score=stat?.coverage;
    return <tr key={row.id}><td><b>{row.name}</b>{row.active===false&&
      <small className="archived-label"> مؤرشف</small>}</td>
      <td>{row.specialty||row.kind||row.category||'—'}</td>
      <td>{row.grade?<span className={'badge '+(row.grade==='B'?'blue':row.grade==='C'?'warn':'')}>
        {row.grade}</span>:'—'}</td>
      <td>{medicalAreas(row).map((area:Any)=>area.name).join('، ')||'—'}</td>
      <td>{lastVisit(row)}</td><td><b>{stat?.total??'—'}</b></td>
      <td className="coverage-cell"><b>{score==null?'—':score+'%'}</b>
        <div className="progress"><i style={{width:(score??0)+'%'}}/></div></td>
      <td><button className="btn" type="button" onClick={()=>openEdit(row)}>التفاصيل</button></td>
    </tr>;
  }
  return <div className="company-data-page company-manager-parity">
    <div className="manager-legacy-page">
    <ManagerLegacyHead title={currentLabel}
      subtitle={'متابعة '+currentLabel+' وزيارات جميع فرق الشركة'}
      actions={<div className="manager-card-actions">
        <button className="btn" type="button" onClick={()=>{setSelected(null);setModal('add')}}>
          + إضافة {singleLabel}</button>
        {tab==='doctors'&&<button className="btn secondary" type="button"
          onClick={()=>setModal('import')}>استيراد Excel</button>}
        <button className="btn secondary" type="button" disabled={exportBusy}
          onClick={exportCurrent}>{exportBusy?'جارٍ التصدير...':'تصدير Excel'}</button>
      </div>}/>
    <div className="toolbar manager-toolbar">
      <input className="search" aria-label={'البحث في '+currentLabel} value={search}
        placeholder={tab==='doctors'?'ابحث باسم الطبيب أو الاختصاص...':
          tab==='pharmacies'?'ابحث عن صيدلية...':'ابحث عن مشفى أو مركز...'}
        onChange={e=>setSearch(e.target.value)}/>
      <select className="select" aria-label="حالة المتابعة" value={status}
        onChange={e=>setStatus(e.target.value)}>
        <option value="all">كل الحالات</option>
        <option value="attention">يحتاج متابعة (التغطية أقل من 50%)</option>
      </select>
      <select className="select" aria-label="اختيار المحافظة" value={city}
        onChange={e=>{setCity(e.target.value);setAreaId('all')}}>
        <option value="all">كل المحافظات</option>
        {cities.map(item=><option key={item} value={item}>{item}</option>)}
      </select>
      <select className="select" aria-label="فلترة المنطقة" value={areaId}
        onChange={e=>setAreaId(e.target.value)}>
        <option value="all">كل المناطق</option>
        {cityAreas.map((area:Any)=><option key={area.id} value={area.id}>{area.name}</option>)}
      </select>
      <select className="select" aria-label="فلترة الفريق" value={teamId}
        onChange={e=>setTeamId(e.target.value)}>
        <option value="">كل الفرق</option>
        {(teams||[]).map((team:Any)=><option key={team.id} value={team.id}>{team.name}</option>)}
      </select>
      {tab!=='hospitals'&&<select className="select" aria-label="فلترة التصنيف" value={gradeFilter}
        onChange={e=>setGradeFilter(e.target.value)}>
        <option value="">كل التصنيفات</option>
        {['A','B','C'].map(value=><option key={value} value={value}>{value}</option>)}
      </select>}
      {tab==='doctors'&&<select className="select" aria-label="فلترة اختصاص الطبيب" value={specialtyFilter}
        onChange={e=>setSpecialtyFilter(e.target.value)}>
        <option value="">كل الاختصاصات</option>
        {doctorSpecialties.map(name=><option key={name} value={name}>{name}</option>)}
      </select>}
      {tab==='hospitals'&&<select className="select" aria-label="نوع المنشأة" value={categoryFilter}
        onChange={e=>setCategoryFilter(e.target.value)}>
        <option value="">كل أنواع المنشآت</option>
        {[...new Set<string>(['حكومي','خاص','تخصصي','مركز طبي',...allRows.map((row:Any)=>
          String(row.category||'')).filter(Boolean)])].map(value=><option key={value} value={value}>{value}</option>)}
      </select>}
      <label className="check-item company-medical-archive-filter">
        <input type="checkbox" checked={includeArchived} onChange={e=>setIncludeArchived(e.target.checked)}/>
        عرض المؤرشفين
      </label>
      {hasFilters&&<button className="btn secondary company-data-reset" type="button" onClick={reset}>↻ مسح الفلاتر</button>}
    </div>
    {hasFilters&&<div className="company-data-active-filters" aria-label="الفلاتر النشطة">
      {search&&<button type="button" onClick={()=>setSearch('')}>بحث: {search} ×</button>}
      {city!=='all'&&<button type="button" onClick={()=>{setCity('all');setAreaId('all')}}>{city} ×</button>}
      {areaId!=='all'&&<button type="button" onClick={()=>setAreaId('all')}>
        {(areas||[]).find((area:Any)=>area.id===areaId)?.name||'المنطقة'} ×</button>}
      {teamId&&<button type="button" onClick={()=>setTeamId('')}>
        {(teams||[]).find((team:Any)=>team.id===teamId)?.name||'الفريق'} ×</button>}
      {specialtyFilter&&<button type="button" onClick={()=>setSpecialtyFilter('')}>اختصاص: {specialtyFilter} ×</button>}
      {gradeFilter&&<button type="button" onClick={()=>setGradeFilter('')}>تصنيف: {gradeFilter} ×</button>}
      {categoryFilter&&<button type="button" onClick={()=>setCategoryFilter('')}>{categoryFilter} ×</button>}
      {status!=='all'&&<button type="button" onClick={()=>setStatus('all')}>بحاجة متابعة ×</button>}
    </div>}
    {errors.length>0&&<Notice kind="error">{errors[0]}</Notice>}
    {actionError&&<Notice kind="error">{actionError}</Notice>}
    {tab==='doctors'&&<details className="manager-specialty-chooser">
      <summary>اختيار الاختصاصات وترتيبها ({orderedSpecialties.length-hiddenSpecialties.filter(
        name=>orderedSpecialties.includes(name)).length} / {orderedSpecialties.length})</summary>
      <p className="muted">إخفاء الاختصاصات أو ترتيبها يغيّر طريقة عرض نتائج الصفحة الحالية فقط.</p>
      <div className="manager-card-actions">
        <button type="button" className="btn secondary" onClick={()=>setHiddenSpecialties([])}>إظهار الكل</button>
        <button type="button" className="btn secondary" onClick={()=>setHiddenSpecialties(orderedSpecialties)}>إخفاء الكل</button>
        <button type="button" className="btn secondary" onClick={()=>setSpecialtyOrder([])}>ترتيب أبجدي</button>
      </div>
      <div className="manager-specialty-choice-list">{orderedSpecialties.map((name,index)=>
        <div className="manager-specialty-choice" key={name}>
          <label><input type="checkbox" checked={!hiddenSpecialties.includes(name)}
            onChange={e=>setHiddenSpecialties(prev=>e.target.checked?
              prev.filter(value=>value!==name):[...prev,name])}/>{name}</label>
          <div className="manager-card-actions">
            <button type="button" className="btn secondary" disabled={index===0}
              aria-label={'تقديم اختصاص '+name} onClick={()=>moveSpecialty(name,index-1)}>↑</button>
            <button type="button" className="btn secondary" disabled={index===orderedSpecialties.length-1}
              aria-label={'تأخير اختصاص '+name} onClick={()=>moveSpecialty(name,index+1)}>↓</button>
          </div>
        </div>)}</div>
    </details>}
    <p className="company-data-results-count" aria-live="polite">
      {medicalLoading||filtersLoading?'جارٍ تحميل '+currentLabel+'...':
        filterError||currentMedicalError?'تعذر تحميل نتائج الفلاتر':
        rows.length+' نتيجة من '+allRows.length+' سجل'}</p>
    <div className="card table-card manager-table-card">
      {tab==='doctors'?<table><thead><tr>{doctorHeaders.map(h=><th key={h}>{h}</th>)}<th></th></tr></thead>
      <tbody>{shown.map((item:Any)=><DoctorRow key={item.id} item={item} onOpen={()=>{setSelected(item);setModal('details')}}/>)}</tbody>
      </table>:<table><thead><tr>
        <th>{(tab as string)==='doctors'?'الطبيب':tab==='pharmacies'?'الصيدلية':'المشفى / المركز'}</th>
        <th>{(tab as string)==='doctors'?'الاختصاص':'النوع'}</th><th>التصنيف</th><th>المنطقة</th>
        <th>آخر زيارة</th><th>الزيارات</th><th>نسبة التغطية</th><th></th>
      </tr></thead><tbody>
        {!medicalLoading&&!filtersLoading&&!filterError&&!currentMedicalError&&
          ((tab as string)==='doctors'?doctorGroups.map(([specialty,items])=>
            <React.Fragment key={specialty}>
              <tr className="manager-medical-specialty-heading"><th colSpan={8} scope="rowgroup">
                <button type="button" aria-expanded={!collapsedSpecialties.includes(specialty)}
                  onClick={()=>setCollapsedSpecialties(previous=>previous.includes(specialty)?
                    previous.filter(v=>v!==specialty):[...previous,specialty])}>
                  <span className="manager-medical-specialty-chevron" aria-hidden="true">
                    {collapsedSpecialties.includes(specialty)?'▸':'▾'}</span>
                  {specialty} <span className="manager-medical-specialty-count">{items.length}</span>
                </button></th></tr>
              {!collapsedSpecialties.includes(specialty)&&items.map(renderMedicalRow)}
            </React.Fragment>):shown.map(renderMedicalRow))}
      </tbody></table>}
      {medicalLoading||filtersLoading?<Empty text={'جارٍ تحميل '+currentLabel+' من السيرفر...'}/>:
        currentMedicalError||filterError?<Empty text="تعذر تحميل النتائج. أعد المحاولة من زر التحديث."/>:
        !rows.length?<div className="company-medical-empty-state">
          <Empty text={allRows.length?'لا توجد نتائج ضمن الفلاتر الحالية':'لم يرجع السيرفر أي سجلات من '+currentLabel+'.'}/>
          {allRows.length>0&&<button type="button" className="btn secondary"
            onClick={()=>{reset();setCity('all')}}>عرض كل {currentLabel}</button>}
          <button type="button" className="btn secondary" onClick={done}>تحديث {currentLabel}</button>
        </div>:null}
    </div>
    {!medicalLoading&&!filtersLoading&&!currentMedicalError&&!filterError&&maxPage>0&&
      <div className="manager-pagination">
        <button className="btn secondary" type="button" disabled={currentPage===0}
          onClick={()=>setPage(Math.max(0,currentPage-1))}>السابق</button>
        <span>الصفحة {currentPage+1}</span>
        <button className="btn secondary" type="button" disabled={currentPage>=maxPage}
          onClick={()=>setPage(currentPage+1)}>التالي</button>
      </div>}
    </div>
    {modal==='add'&&<MedicalCreateDialog kind={tab} areas={cityAreas} specialties={specialtyOptions||[]}
      companyMode loading={!areas||!specialtyOptions} loadError={areasError}
      onClose={()=>setModal(null)} onSave={async(fd:FormData)=>{
        const area=cityAreas.find((item:Any)=>item.id===val(fd,'areaId'));
        if(!area)throw Error('اختر منطقة متاحة أولاً');
        const body:Any={name:val(fd,'name'),areaId:area.id};
        if(tab==='doctors'){
          Object.assign(body,doctorTextValues(fd));body.specialty=val(fd,'specialty');body.grade=val(fd,'grade')||'C';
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
          Object.assign(changes,doctorTextValues(fd));changes.specialty=val(fd,'specialty');changes.grade=val(fd,'grade');changes.city=val(fd,'city')||null;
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
