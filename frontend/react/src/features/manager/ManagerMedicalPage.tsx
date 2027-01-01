import {DoctorRow,doctorHeaders,doctorTextValues} from '../doctors/DoctorTextFields';
import React,{useState} from 'react';
import {Notice,Empty} from '../../components/FormPrimitives';
import type {Any} from '../../lib/legacyTypes';
import {post,patch} from '../../lib/appData';
import {val} from '../../lib/formValues';
import {useData} from '../../lib/dataHooks';
import {ManagerLegacyHead} from './ManagerUi';
import {MedicalDetailsDialog,MedicalCreateDialog,MedicalEditDialog} from '../doctors/MedicalDialogs';
import {useCloseOnEscape} from '../../hooks/useCloseOnEscape';

function LegacyManagerMedicalPage({kind,refresh,user,done}:Any){
  const title=kind==='doctors'?'الأطباء':kind==='pharmacies'?'الصيدليات':'المشافي والمراكز';
  const type=kind==='doctors'?'DOCTOR':kind==='pharmacies'?'PHARMACY':'HOSPITAL';
  const [search,setSearch]=useState(''),[areaId,setAreaId]=useState(''),[grade,setGrade]=useState('');
  const [status,setStatus]=useState('all'),[createOpen,setCreateOpen]=useState(false);
  const [category,setCategory]=useState(''),[specialtyFilter,setSpecialtyFilter]=useState('');
  const [importInfo,setImportInfo]=useState(false),[selected,setSelected]=useState<Any>(null);
  const [editing,setEditing]=useState(false);
  const [collapsedSpecialties,setCollapsedSpecialties]=useState<string[]>([]);
  const [hiddenSpecialties,setHiddenSpecialties]=useState<string[]>([]);
  const [specialtyOrder,setSpecialtyOrder]=useState<string[]>([]);
  useCloseOnEscape(Boolean(selected||editing||createOpen||importInfo),()=>{
    if(editing)setEditing(false);
    else if(selected)setSelected(null);
    else if(createOpen)setCreateOpen(false);
    else setImportInfo(false);
  });
  const [page,setPage]=useState(0),pageSize=100;
  const {data:areas}=useData('/areas',refresh);
  const {data:specialties}=useData('/specialties',refresh);
  const params=new URLSearchParams({limit:String(pageSize),offset:String(page*pageSize)});
  if(search.trim())params.set('search',search.trim());
  if(areaId)params.set('areaId',areaId);
  if(grade&&kind!=='hospitals')params.set('grade',grade);
  if(category&&kind==='hospitals')params.set('category',category);
  if(specialtyFilter&&kind==='doctors')params.set('specialty',specialtyFilter);
  if(status==='attention')params.set('attention','true');
  const {data,error}=useData('/'+kind+'?'+params.toString(),refresh);
  const {data:frequency}=useData(kind==='doctors'?'/analytics/frequency':null,refresh);
  const {data:medicalStats,error:statsError}=useData(
    '/manager/medical-stats?kind='+encodeURIComponent(kind),refresh);
  const {data:settings}=useData('/settings',refresh);
  const statsById=new Map<string,Any>((medicalStats||[]).map((row:Any)=>[row.id,row]));
  const linkedAreas=(item:Any)=>kind==='doctors'&&item.doctorAreas?.length?
    [...new Set((item.doctorAreas||[]).map((link:Any)=>link.area?.name).filter(Boolean))].join('، '):
    item.area?.name||item.city||'—';
  const lastVisit=(item:Any)=>statsById.get(item.id)?.lastVisit||
    (medicalStats?'لم تتم زيارته بعد':'جارٍ التحميل...');
  const coverage=(item:Any)=>{
    const done=Number(statsById.get(item.id)?.cycleCount||0);
    if(kind==='doctors'){
      const row=(frequency?.items||[]).find((x:Any)=>x.id===item.id&&
        (!user.teamId||x.teamId===user.teamId));
      if(row)return Number(row.coverage)||0;
      const target=item.grade==='A'?settings?.frequencyA??4:
        item.grade==='B'?settings?.frequencyB??2:settings?.frequencyC??1;
      return target?Math.min(100,Math.round(done/target*100)):0;
    }
    const target=Number(item.target)||0;
    return target?Math.min(100,Math.round(done/target*100)):0;
  };
  // All filters are resolved before pagination on the backend; never filter
  // only the current 100-row page.
  const shown=data||[];
  // Group the current server-filtered page, not the whole directory. Preserve
  // backend pagination, company/team authorization and search semantics.
  const specialtyGroups=new Map<string,Any[]>();
  if(kind==='doctors')for(const item of shown){
    const name=String(item.specialty||'بلا اختصاص').trim()||'بلا اختصاص';
    if(!specialtyGroups.has(name))specialtyGroups.set(name,[]);
    specialtyGroups.get(name)!.push(item);
  }
  const doctorGroups=[...specialtyGroups].sort(([a],[b])=>{
    const ai=specialtyOrder.indexOf(a),bi=specialtyOrder.indexOf(b);
    return (ai<0?Number.MAX_SAFE_INTEGER:ai)-(bi<0?Number.MAX_SAFE_INTEGER:bi)||
      a.localeCompare(b,'ar');
  }).filter(([name])=>!hiddenSpecialties.includes(name));
  const allSpecialties=[...new Set<string>([
    ...(specialties||[]),...specialtyGroups.keys()
  ])].sort((a,b)=>a.localeCompare(b,'ar'));
  const orderedSpecialties=[...allSpecialties].sort((a,b)=>{
    const ai=specialtyOrder.indexOf(a),bi=specialtyOrder.indexOf(b);
    return (ai<0?Number.MAX_SAFE_INTEGER:ai)-(bi<0?Number.MAX_SAFE_INTEGER:bi)||
      a.localeCompare(b,'ar');
  });
  function moveSpecialty(name:string,nextIndex:number){
    const order=[...orderedSpecialties],current=order.indexOf(name);
    if(current<0||nextIndex<0||nextIndex>=order.length)return;
    order.splice(current,1);order.splice(nextIndex,0,name);setSpecialtyOrder(order);
  }
  const reset=()=>{setSearch('');setAreaId('');setGrade('');
    setCategory('');setSpecialtyFilter('');setStatus('all');setPage(0);};
  const create=async(fd:FormData)=>{
    const area=val(fd,'areaId'),name=val(fd,'name');
    const body:Any={areaId:area,name};
    if(kind==='doctors'){
      Object.assign(body,doctorTextValues(fd));body.specialty=val(fd,'specialty');body.grade=val(fd,'grade')||'C';
      body.city=val(fd,'city')||null;
    }else if(kind==='pharmacies'){
      body.grade=val(fd,'grade')||'A';body.target=Number(val(fd,'target'));
      body.kind=val(fd,'kind')||'مستقلة';
    }else{
      body.category=val(fd,'category')||'خاص';
      body.specialty=val(fd,'specialty')||'عام';
      body.target=Number(val(fd,'target'));
    }
    await post('/'+kind,body);setCreateOpen(false);done();
  };
  const renderMedicalRow=(item:Any)=>{
    const score=coverage(item);
    return <tr key={item.id}><td><b>{item.name}</b></td>
      <td>{item.specialty||item.kind||item.category||'—'}</td>
      <td>{item.grade?<span className={'badge '+(item.grade==='B'?'blue':
        item.grade==='C'?'warn':'')}>{item.grade}</span>:'—'}</td>
      <td>{linkedAreas(item)}</td><td>{lastVisit(item)}</td>
      <td><b>{statsById.get(item.id)?.total??(medicalStats?0:'—')}</b></td>
      <td className="coverage-cell"><b>{score}%</b>
        <div className="progress"><i style={{width:score+'%'}}/></div></td>
      <td><button className="btn" type="button"
        onClick={()=>{setSelected(item);setEditing(false)}}>التفاصيل</button></td>
    </tr>;
  };
  return <div className="manager-legacy-page">
    <ManagerLegacyHead title={title}
      subtitle={kind==='doctors'?'كل الأطباء المسندين إلى فريقك ومناطق عمله':
        kind==='pharmacies'?'متابعة الصيدليات وتواتر زياراتها':'متابعة المشافي والمراكز الطبية'}
      actions={<div className="manager-card-actions">
        <button className="btn" type="button" onClick={()=>setCreateOpen(true)}>
          + إضافة {kind==='doctors'?'طبيب':kind==='pharmacies'?'صيدلية':'مشفى'}</button>
        {kind==='doctors'&&<button className="btn secondary" type="button"
          onClick={()=>setImportInfo(true)}>استيراد Excel</button>}
      </div>}/>
    <div className="toolbar manager-toolbar">
      <input className="search" aria-label={'البحث في '+title} value={search}
        placeholder={kind==='doctors'?'ابحث باسم الطبيب أو الاختصاص...':
          kind==='pharmacies'?'ابحث عن صيدلية...':'ابحث عن مشفى أو مركز...'}
        onChange={e=>{setSearch(e.target.value);setPage(0)}}/>
      <select className="select" aria-label="حالة المتابعة" value={status} onChange={e=>{
        setStatus(e.target.value);setPage(0)}}>
        <option value="all">كل الحالات</option>
        <option value="attention">يحتاج متابعة (التغطية أقل من 50%)</option>
      </select>
      <select className="select" aria-label="المنطقة" value={areaId} onChange={e=>{
        setAreaId(e.target.value);setPage(0)}}>
        <option value="">كل المناطق</option>
        {(areas||[]).map((area:Any)=><option key={area.id} value={area.id}>{area.name}</option>)}
      </select>
      {kind!=='hospitals'&&<select className="select" aria-label="التصنيف"
        value={grade} onChange={e=>{setGrade(e.target.value);setPage(0)}}>
        <option value="">كل التصنيفات</option>
        {['A','B','C'].map(value=><option key={value} value={value}>{value}</option>)}
      </select>}
      {kind==='doctors'&&<select className="select" aria-label="اختصاص الطبيب"
        value={specialtyFilter} onChange={e=>{setSpecialtyFilter(e.target.value);setPage(0)}}>
        <option value="">كل الاختصاصات</option>
        {(specialties||[]).map((name:string)=><option key={name} value={name}>{name}</option>)}
      </select>}
      {kind==='hospitals'&&<select className="select" aria-label="نوع المنشأة"
        value={category} onChange={e=>{setCategory(e.target.value);setPage(0)}}>
        <option value="">كل أنواع المنشآت</option>
        {['حكومي','خاص','تخصصي','مركز طبي'].map(value=>
          <option key={value} value={value}>{value}</option>)}
      </select>}
      {Boolean(search||areaId||grade||category||specialtyFilter||status!=='all')&&
        <button className="btn secondary manager-reset-filters" type="button"
          onClick={reset}>↻ مسح الفلاتر</button>}
    </div>
    {Boolean(search||areaId||grade||category||specialtyFilter||status!=='all')&&
      <div className="manager-active-filters" aria-label="الفلاتر النشطة">
        {search&&<button type="button" onClick={()=>{setSearch('');setPage(0)}}>بحث: {search} ×</button>}
        {areaId&&<button type="button" onClick={()=>{setAreaId('');setPage(0)}}>
          {(areas||[]).find((area:Any)=>area.id===areaId)?.name||'المنطقة'} ×</button>}
        {grade&&<button type="button" onClick={()=>{setGrade('');setPage(0)}}>تصنيف {grade} ×</button>}
        {category&&<button type="button" onClick={()=>{setCategory('');setPage(0)}}>{category} ×</button>}
        {specialtyFilter&&<button type="button" onClick={()=>{setSpecialtyFilter('');setPage(0)}}>
          اختصاص {specialtyFilter} ×</button>}
        {status!=='all'&&<button type="button" onClick={()=>{setStatus('all');setPage(0)}}>
          بحاجة متابعة ×</button>}
      </div>}
    {(error||statsError)&&<Notice kind="error">{error||statsError}</Notice>}
    {kind==='doctors'&&<details className="manager-specialty-chooser">
      <summary>اختيار الاختصاصات وترتيبها ({orderedSpecialties.length-hiddenSpecialties.filter(
        name=>orderedSpecialties.includes(name)).length} / {orderedSpecialties.length})</summary>
      <p className="muted">إخفاء الاختصاصات أو ترتيبها يغيّر طريقة عرض النتائج المحمّلة فقط؛
        البحث والصفحات يتم تحميلها من الخادم.</p>
      <div className="manager-card-actions">
        <button type="button" className="btn secondary" onClick={()=>setHiddenSpecialties([])}>
          إظهار الكل</button>
        <button type="button" className="btn secondary"
          onClick={()=>setHiddenSpecialties(orderedSpecialties)}>إخفاء الكل</button>
        <button type="button" className="btn secondary" onClick={()=>setSpecialtyOrder([])}>
          ترتيب أبجدي</button>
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
    <div className="card table-card manager-table-card">
      {kind==='doctors'?<table><thead><tr>{doctorHeaders.map(h=><th key={h}>{h}</th>)}<th></th></tr></thead>
      <tbody>{shown.map((item:Any)=><DoctorRow key={item.id} item={item} onOpen={()=>{setSelected(item);setEditing(false)}}/>)}</tbody>
      </table>:<table><thead><tr><th>{kind==='doctors'?'الطبيب':kind==='pharmacies'?'الصيدلية':'المشفى / المركز'}</th>
        <th>{kind==='doctors'?'الاختصاص':'النوع'}</th><th>التصنيف</th><th>المنطقة</th>
        <th>آخر زيارة</th><th>الزيارات</th><th>نسبة التغطية</th><th></th></tr></thead>
        <tbody>{kind==='doctors'?doctorGroups.map(([specialty,items])=>
          <React.Fragment key={specialty}>
            <tr className="manager-medical-specialty-heading"><th colSpan={8} scope="rowgroup">
              <button type="button" aria-expanded={!collapsedSpecialties.includes(specialty)}
                onClick={()=>setCollapsedSpecialties(previous=>
                  previous.includes(specialty)?previous.filter(v=>v!==specialty):[...previous,specialty])}>
                <span className="manager-medical-specialty-chevron" aria-hidden="true">
                  {collapsedSpecialties.includes(specialty)?'▸':'▾'}</span>
                {specialty} <span className="manager-medical-specialty-count">{items.length}</span>
              </button></th></tr>
            {!collapsedSpecialties.includes(specialty)&&items.map(item=>renderMedicalRow(item))}
          </React.Fragment>):shown.map((item:Any)=>renderMedicalRow(item))}</tbody></table>}
      {!data&&!error&&<Empty text={'جارٍ تحميل '+title+'...'}/>}
      {data&&!shown.length&&!error&&<Empty text="لا توجد نتائج ضمن الفلاتر الحالية"/>}
    </div>
    {(page>0||shown.length===pageSize)&&<div className="manager-pagination">
      <button className="btn secondary" type="button" disabled={page===0}
        onClick={()=>setPage(v=>Math.max(0,v-1))}>السابق</button>
      <span>الصفحة {page+1}</span>
      <button className="btn secondary" type="button" disabled={!data||data.length<pageSize}
        onClick={()=>setPage(v=>v+1)}>التالي</button>
    </div>}
    {selected&&!editing&&<MedicalDetailsDialog entity={selected} areaLabel={linkedAreas(selected)}
      lastVisit={lastVisit(selected)} total={medicalStats?(statsById.get(selected.id)?.total??0):null}
      coverage={medicalStats?coverage(selected):null} error={statsError}
      onClose={()=>setSelected(null)} onEdit={()=>setEditing(true)}/>}
    {editing&&selected&&<MedicalEditDialog key={selected.id} kind={kind} entity={selected}
      specialties={specialties||[]} areaLabel={linkedAreas(selected)} onClose={()=>setEditing(false)}
      onSave={async(fd:FormData)=>{
        const body:Any={name:val(fd,'name')};
        if(kind==='doctors'){
          Object.assign(body,doctorTextValues(fd));body.specialty=val(fd,'specialty');body.grade=val(fd,'grade');body.city=val(fd,'city')||null;
        }else if(kind==='pharmacies'){
          body.grade=val(fd,'grade');body.kind=val(fd,'kind');body.target=Number(val(fd,'target'));
        }else{
          body.category=val(fd,'category');body.specialty=val(fd,'specialty');body.target=Number(val(fd,'target'));
        }
        await patch('/manager/medical/'+encodeURIComponent(kind)+'/'+encodeURIComponent(selected.id),body);
        setEditing(false);setSelected(null);done();
      }}/>}
    {createOpen&&<MedicalCreateDialog kind={kind} areas={areas||[]} specialties={specialties||[]}
      loading={!areas||!specialties} onClose={()=>setCreateOpen(false)} onSave={create}/>}
    {importInfo&&<div className="modal-backdrop show manager-inline-modal">
      <div className="modal" role="dialog" aria-modal="true" aria-label="استيراد الأطباء Excel"><div className="modal-head"><h3>استيراد الأطباء Excel</h3>
        <button className="close-btn" type="button" onClick={()=>setImportInfo(false)}>✕</button></div>
        <Notice>الاستيراد الجماعي قد يتضمن أطباء ومناطق لفِرق أخرى، لذلك يبقى ضمن
          صلاحيات مدير الشركة. الإضافة الفردية من مناطق فريقك متاحة من زر «إضافة طبيب».</Notice>
        <button className="btn secondary" type="button"
          onClick={()=>setImportInfo(false)}>إغلاق</button>
      </div>
    </div>}
  </div>;
}

export {LegacyManagerMedicalPage};
