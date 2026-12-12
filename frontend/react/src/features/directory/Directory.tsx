import {useEffect,useState} from 'react';
import AreaOrganization from '../../AreaOrganization';
import {DoctorExcelImport} from '../doctors/DoctorExcelImport';
import {Section,Notice,Empty,TextInput,SpecialtyInput,SelectInput,Form} from '../../components/FormPrimitives';
import {downloadFile} from '../../utils/downloadFile.mjs';
import type {Any} from '../../lib/legacyTypes';
import {api,post,patch} from '../../lib/appData';
import {val} from '../../lib/formValues';
import {useData} from '../../lib/dataHooks';

function Directory({kind,refresh,done,user,onBeginTour}:Any){
  const c=kind==='areas'?'المناطق':kind==='doctors'?'الأطباء':kind==='pharmacies'?'الصيدليات':'المشافي';
  const canManage=user?.role==='COMPANY_ADMIN';
  const [includeArchived,setIncludeArchived]=useState(false);
  const [query,setQuery]=useState('');
  const [page,setPage]=useState(0);
  const pageSize=100;
  const [actionError,setActionError]=useState('');
  const [exportBusy,setExportBusy]=useState(false);
  const [busyId,setBusyId]=useState<string|null>(null);
  const [editId,setEditId]=useState<string|null>(null);
  const isMedical=['doctors','pharmacies','hospitals'].includes(kind);
  const medicalParams=new URLSearchParams();
  if(isMedical){
    medicalParams.set('limit',String(pageSize));medicalParams.set('offset',String(page*pageSize));
    if(includeArchived)medicalParams.set('includeArchived','true');
    if(query.trim())medicalParams.set('search',query.trim());
  }
  const dataPath='/'+kind+(isMedical?'?'+medicalParams.toString():'');
  useEffect(()=>setPage(0),[kind,includeArchived,query]);
  const {data,error}=useData(dataPath,refresh),{data:areas}=useData('/areas',refresh);
  const {data:specialties}=useData(
    kind==='doctors'||kind==='hospitals'?'/specialties':null,refresh);
  const {data:areaGroups}=useData(kind==='areas'?'/area-groups':null,refresh);
  const usesArea=kind!=='areas';
  const editing=isMedical?data?.find((item:Any)=>item.id===editId):null;
  const filtered=isMedical?(data||[]):(data||[]).filter((x:Any)=>
    [x.name,x.specialty,x.city,x.group?.name,x.area?.name,x.grade,x.category]
      .some(value=>String(value||'').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())));
  async function changeMedicalStatus(item:Any){
    const next=!item.active;
    const unit=kind==='doctors'?'الطبيب':kind==='pharmacies'?'الصيدلية':'المشفى';
    const message=next?'استعادة '+unit+' وإتاحته للجولات الجديدة؟':
      'أرشفة '+unit+'؟ سيختفي من الجولات الجديدة وتبقى زياراته السابقة محفوظة.';
    if(!window.confirm(message))return;
    setActionError('');setBusyId(item.id);
    try{
      await patch('/'+kind+'/'+item.id+'/status',{active:next});
      done();
    }catch(e:Any){setActionError(e.message||'تعذر تغيير حالة السجل');}
    finally{setBusyId(null);}
  }
  async function exportDirectory(){
    if(exportBusy||!isMedical)return;
    setActionError('');setExportBusy(true);
    try{
      await downloadFile('/api/reports/medical.xlsx?kind='+encodeURIComponent(kind)+
        '&includeArchived='+String(includeArchived),'idm-'+kind+'.xlsx','تعذر تصدير القائمة');
    }catch(e:Any){setActionError(e.message||'تعذر التصدير');}
    finally{setExportBusy(false);}
  }
  return <>
  <Section title={c} actions={isMedical&&user?.role==='REP'?
    <button type="button" className="btn primary"
      onClick={()=>onBeginTour(kind==='doctors'?'DOCTOR':
        kind==='pharmacies'?'PHARMACY':'HOSPITAL')}>
      ابدأ جولة {c}
    </button>:isMedical&&canManage?
    <div className="button-group">
      <label className="check-item"><input type="checkbox" checked={includeArchived}
        onChange={e=>setIncludeArchived(e.target.checked)}/>عرض المؤرشفين أيضاً</label>
      <button className="btn small" type="button" disabled={exportBusy}
        onClick={exportDirectory}>{exportBusy?'جارٍ التصدير...':'تصدير Excel'}</button>
    </div>:null}>
    {error&&<Notice kind="error">{error}</Notice>}
    {actionError&&<Notice kind="error">{actionError}</Notice>}
    <label className="field">بحث بالاسم أو المنطقة
      <input value={query} onChange={e=>setQuery(e.target.value)} placeholder="اكتب للبحث في النتائج المعروضة"/>
    </label>
    {!data&&!error?<Empty text="جارٍ تحميل البيانات..."/>:!filtered.length?<Empty/>:<div className="table-wrap"><table><thead><tr><th>الاسم</th><th>المنطقة</th><th>التفاصيل</th>
      {isMedical&&<th>الحالة</th>}{isMedical&&canManage&&<th>الإجراء</th>}</tr></thead><tbody>
      {filtered.map((x:Any)=><tr key={x.id}><td>{x.name}</td><td>{kind==='doctors'&&x.doctorAreas?.length?
          [...new Set(x.doctorAreas.map((link:Any)=>link.area.name))].join('، '):
          x.area?.name||x.city||'—'}</td>
        <td>{x.specialty||x.grade||x.category||'—'}</td>
        {isMedical&&<td>{x.active?'نشط':'مؤرشف'}</td>}{isMedical&&canManage&&<td>
          <button type="button" className="btn small outline" disabled={busyId!==null}
            onClick={()=>setEditId(x.id)}>تعديل البيانات</button>
          <button type="button" className={'btn small'+(x.active?' danger':'')}
            disabled={busyId!==null} onClick={()=>changeMedicalStatus(x)}>
            {busyId===x.id?'جارٍ الحفظ...':x.active?'أرشفة':'استعادة'}
          </button>
        </td>}</tr>)}</tbody></table></div>}
    {isMedical&&<div className="button-group">
      <button className="btn small outline" type="button" disabled={page===0||!data}
        onClick={()=>setPage(p=>Math.max(0,p-1))}>الصفحة السابقة</button>
      <span className="muted">الصفحة {page+1}</span>
      <button className="btn small outline" type="button"
        disabled={!data||data.length<pageSize}
        onClick={()=>setPage(p=>p+1)}>الصفحة التالية</button>
    </div>}
  </Section>
  {canManage&&editing&&<Section title={'تعديل بيانات '+editing.name}>
    
    <div key={editing.id}>
      <Form onSave={async(fd:FormData)=>{
        const changes:Any={name:val(fd,'name')};
        if(kind==='doctors'){
          changes.specialty=val(fd,'specialty');changes.grade=val(fd,'grade');
          changes.city=val(fd,'city')||null;
        }
        if(kind==='pharmacies'){
          changes.grade=val(fd,'grade');changes.target=Number(val(fd,'target'));
          changes.kind=val(fd,'kind');
        }
        if(kind==='hospitals'){
          changes.category=val(fd,'category');changes.specialty=val(fd,'specialty');
          changes.target=Number(val(fd,'target'));
        }
        await patch('/'+kind+'/'+editing.id,changes);
        setEditId(null);done();
      }}>
        <div className="form-grid">
          <TextInput name="name" label="الاسم" defaultValue={editing.name}/>
          {kind==='doctors'&&<>
            <SpecialtyInput options={specialties||[]} defaultValue={editing.specialty}/>
            <SelectInput name="grade" label="التصنيف" defaultValue={editing.grade}
              options={['A','B','C'].map(v=>({value:v,label:v}))}/>
            <TextInput name="city" label="المدينة" required={false} defaultValue={editing.city||''}/>
          </>}
          {kind==='pharmacies'&&<>
            <SelectInput name="grade" label="التصنيف" defaultValue={editing.grade}
              options={['A','B','C'].map(v=>({value:v,label:v}))}/>
            <TextInput name="target" label="عدد الزيارات المستهدف" type="number"
              defaultValue={String(editing.target)}/>
            <TextInput name="kind" label="نوع الصيدلية" defaultValue={editing.kind}/>
          </>}
          {kind==='hospitals'&&<>
            <TextInput name="category" label="تصنيف المشفى" defaultValue={editing.category}/>
            <SpecialtyInput options={specialties||[]} defaultValue={editing.specialty}/>
            <TextInput name="target" label="عدد الزيارات المستهدف" type="number"
              defaultValue={String(editing.target)}/>
          </>}
        </div>
      </Form>
      <button type="button" className="btn outline" onClick={()=>setEditId(null)}>إلغاء التعديل</button>
    </div>
  </Section>}
  {canManage&&kind==='doctors'&&<DoctorExcelImport done={done}/>}
  {canManage&&<Section title={'إضافة إلى '+c}><Form onSave={async(fd:FormData)=>{
    const body:Any={name:val(fd,'name')};
    if(usesArea)body.areaId=val(fd,'areaId');
    if(kind==='areas'){body.city=val(fd,'city');body.groupId=val(fd,'groupId')||null;}
    if(kind==='doctors'){body.specialty=val(fd,'specialty');body.grade=val(fd,'grade');}
    if(kind==='pharmacies'){body.grade=val(fd,'grade');body.target=Number(val(fd,'target')||4);}
    if(kind==='hospitals'){body.category=val(fd,'category')||'خاص';body.specialty=val(fd,'specialty')||'عام';body.target=Number(val(fd,'target')||4);}
    await post('/'+kind,body);done();
  }}><div className="form-grid"><TextInput name="name" label="الاسم"/>
    {usesArea?<SelectInput name="areaId" label="المنطقة" options={(areas||[]).map((a:Any)=>({value:a.id,label:a.name}))}/>:
      <><TextInput name="city" label="المدينة" required={false}/>
        <SelectInput name="groupId" label="مجموعة المنطقة" required={false}
          options={(areaGroups||[]).map((g:Any)=>({value:g.id,label:g.name}))}/></>}
    {(kind==='doctors'||kind==='hospitals')&&<SpecialtyInput
      options={specialties||[]} required={kind==='doctors'}/>}
    {(kind==='doctors'||kind==='pharmacies')&&<SelectInput name="grade" label="التصنيف"
      options={['A','B','C'].map(v=>({value:v,label:v}))}/>}
    {kind==='hospitals'&&<TextInput name="category" label="تصنيف المشفى" required={false}/>}
    {(kind==='pharmacies'||kind==='hospitals')&&<TextInput name="target" label="عدد الزيارات المستهدف" type="number" defaultValue="4"/>}
  </div></Form></Section>}
  {kind==='areas'&&<AreaOrganization revision={refresh} onChange={done} canEdit={canManage}/>}</>;
}

export {Directory};
