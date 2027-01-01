import {DoctorTextInputs,doctorTextFields} from './DoctorTextFields';
import React,{useState,useRef} from 'react';
import {Notice,TextInput,SpecialtyInput} from '../../components/FormPrimitives';
import {SharedEditorDialog} from '../../ManagerV2Editors';
import managerV2Styles from '../../ManagerDashboardV2.module.css';
import type {Any} from '../../lib/legacyTypes';
import {companyCity} from '../company/CompanyUi';

function MedicalDetailsDialog({entity,areaLabel,lastVisit,total,coverage,onClose,onEdit,error}:Any){
  return <SharedEditorDialog title={entity.name} onClose={onClose} isolated>
    <div className="shared-medical-create shared-medical-details">
      <div className="medical-detail-grid">
        {[
          ['المنطقة',areaLabel||'—'],['التصنيف',entity.grade||'—'],
          ['آخر زيارة',lastVisit],['التغطية',coverage==null?'—':coverage+'%'],
          ['الزيارات المسجلة',total??'—'],
          ...doctorTextFields.filter(([key])=>entity[key]!=null).map(([key,label])=>[label,entity[key]])
        ].map(([label,value])=><div className="medical-detail-cell" key={label}>
          <span>{label}</span><b>{value}</b>
        </div>)}
      </div>
      <div className="medical-detail-progress" role="progressbar" aria-label="التغطية"
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={coverage??undefined}>
        <i style={{width:(coverage??0)+'%'}}/>
      </div>
      {error&&<Notice kind="error">{error}</Notice>}
      <div className={managerV2Styles.dialogFooter+' manager-v2-editor-footer'}>
        <button className={managerV2Styles.btn+' manager-v2-editor-primary'} type="button" onClick={onEdit}>تعديل البيانات</button>
        <button className={managerV2Styles.btn+' '+managerV2Styles.secondary} type="button" onClick={onClose}>إغلاق</button>
      </div>
    </div>
  </SharedEditorDialog>;
}
function MedicalCreateDialog({kind,areas,specialties,companyMode=false,loading=false,loadError,onClose,onSave}:Any){
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const pending=useRef(false);
  const [selectedAreaId,setSelectedAreaId]=useState('');
  const selectedArea=areas.find((area:Any)=>area.id===selectedAreaId);
  const title=kind==='doctors'?'طبيب':kind==='pharmacies'?'صيدلية':'مشفى';
  async function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(pending.current||loading||loadError||!areas.length)return;
    const fd=new FormData(event.currentTarget);
    pending.current=true;setBusy(true);setError('');
    try{await onSave(fd);}
    catch(err:Any){setError(err.message||'تعذر الحفظ');}
    finally{pending.current=false;setBusy(false);}
  }
  return <SharedEditorDialog title={'إضافة '+title} onClose={onClose} isolated>
    <form className="manager-v2-editor-form shared-medical-create" onSubmit={submit}>
      <div className="medical-create-fields">
        <TextInput name="name" label="اسم الجهة"/>
        <label className="field">المنطقة<select name="areaId" required value={selectedAreaId}
          onChange={event=>setSelectedAreaId(event.target.value)}>
          <option value="">اختر...</option>{areas.map((area:Any)=><option key={area.id} value={area.id}>
            {companyMode?companyCity(area)+' — '+area.name:area.name}
          </option>)}
        </select></label>
        {kind==='doctors'?<>
          <SpecialtyInput name="specialty" label="الاختصاص" options={specialties}/>
          <label className="field">التصنيف<select name="grade" defaultValue="C">
            <option>A</option><option>B</option><option>C</option></select></label>
          {companyMode?<label className="field">المدينة (اختياري)<input name="city"
            value={selectedArea?companyCity(selectedArea):''} readOnly/></label>:
            <TextInput name="city" label="المدينة (اختياري)" required={false}/>}
          <DoctorTextInputs/>
        </>:kind==='pharmacies'?<>
          <label className="field">التصنيف<select name="grade" defaultValue="A">
            <option>A</option><option>B</option><option>C</option></select></label>
          <label className="field">نوع الصيدلية<select name="kind" defaultValue="مستقلة">
            {['مستقلة','نقابية','مستوصف','مشفى','حكومية'].map(item=><option key={item}>{item}</option>)}
          </select></label>
          <TextInput name="target" label="الزيارات المستهدفة شهرياً" type="number" defaultValue="4"/>
        </>:<>
          <label className="field">نوع المنشأة<select name="category" defaultValue="خاص">
            {['حكومي','خاص','تخصصي','مركز طبي'].map(item=><option key={item}>{item}</option>)}
          </select></label>
          <SpecialtyInput name="specialty" label="الاختصاص" options={specialties} required={false} defaultValue="عام"/>
          <TextInput name="target" type="number" label="الزيارات المستهدفة" defaultValue="4"/>
        </>}
      </div>
      {loading&&!loadError&&<p role="status">جارٍ تحميل البيانات...</p>}
      {!loading&&!areas.length&&<Notice kind="error">لا توجد مناطق متاحة ضمن الاختيار الحالي.</Notice>}
      {(error||loadError)&&<Notice kind="error">{error||loadError}</Notice>}
      <div className={managerV2Styles.dialogFooter+' manager-v2-editor-footer'}>
        <button className={managerV2Styles.btn+' manager-v2-editor-primary'} type="submit"
          disabled={busy||loading||Boolean(loadError)||!areas.length}>{busy?'جارٍ الحفظ…':'حفظ'}</button>
        <button className={managerV2Styles.btn+' '+managerV2Styles.secondary} type="button" onClick={onClose} disabled={busy}>إلغاء</button>
      </div>
    </form>
  </SharedEditorDialog>;
}
function MedicalEditDialog({kind,entity,specialties,areaLabel,onClose,onSave,onToggleStatus,statusBusy=false,statusError}:Any){
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const pending=useRef(false);
  async function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(pending.current||statusBusy)return;
    const fd=new FormData(event.currentTarget);
    pending.current=true;setBusy(true);setError('');
    try{await onSave(fd);}
    catch(err:Any){setError(err.message||'تعذر الحفظ');}
    finally{pending.current=false;setBusy(false);}
  }
  return <SharedEditorDialog title={'تعديل بيانات '+entity.name} onClose={onClose} isolated>
    <form className="manager-v2-editor-form shared-medical-create" onSubmit={submit}>
      <div className="medical-create-fields">
        <TextInput name="name" label="اسم الجهة" defaultValue={entity.name}/>
        <label className="field">المنطقة<input value={areaLabel||'—'} readOnly/></label>
        {kind==='doctors'?<>
          <SpecialtyInput name="specialty" label="الاختصاص" options={specialties} defaultValue={entity.specialty}/>
          <label className="field">التصنيف<select name="grade" defaultValue={entity.grade||'C'}>
            {['A','B','C'].map(value=><option key={value}>{value}</option>)}
          </select></label>
          <TextInput name="city" label="المدينة (اختياري)" required={false} defaultValue={entity.city||''}/>
          <DoctorTextInputs entity={entity}/>
        </>:kind==='pharmacies'?<>
          <label className="field">التصنيف<select name="grade" defaultValue={entity.grade||'A'}>
            {['A','B','C'].map(value=><option key={value}>{value}</option>)}
          </select></label>
          <label className="field">نوع الصيدلية<select name="kind" defaultValue={entity.kind||'مستقلة'}>
            {[...new Set<string>(['مستقلة','نقابية','مستوصف','مشفى','حكومية',entity.kind].filter(Boolean))].map(value=>
              <option key={value}>{value}</option>)}
          </select></label>
          <TextInput name="target" label="الزيارات المستهدفة شهرياً" type="number" defaultValue={entity.target??4}/>
        </>:<>
          <label className="field">نوع المنشأة<select name="category" defaultValue={entity.category||'خاص'}>
            {[...new Set<string>(['حكومي','خاص','تخصصي','مركز طبي',entity.category].filter(Boolean))].map(value=>
              <option key={value}>{value}</option>)}
          </select></label>
          <SpecialtyInput name="specialty" label="الاختصاص" options={specialties} defaultValue={entity.specialty||'عام'}/>
          <TextInput name="target" label="الزيارات المستهدفة" type="number" defaultValue={entity.target??4}/>
        </>}
      </div>
      {(error||statusError)&&<Notice kind="error">{error||statusError}</Notice>}
      {onToggleStatus&&<div className="medical-edit-status">
        <span>{entity.active===false?'السجل مؤرشف':'السجل نشط'}</span>
        <button type="button" className={'medical-status-button'+(entity.active===false?' restore':'')}
          disabled={busy||statusBusy} onClick={onToggleStatus}>
          {statusBusy?'جارٍ الحفظ…':entity.active===false?'استعادة':'أرشفة'}
        </button>
      </div>}
      <div className={managerV2Styles.dialogFooter+' manager-v2-editor-footer'}>
        <button className={managerV2Styles.btn+' manager-v2-editor-primary'} type="submit"
          disabled={busy||statusBusy}>{busy?'جارٍ الحفظ…':'حفظ التغييرات'}</button>
        <button className={managerV2Styles.btn+' '+managerV2Styles.secondary} type="button" onClick={onClose}
          disabled={busy||statusBusy}>إلغاء</button>
      </div>
    </form>
  </SharedEditorDialog>;
}

export {MedicalDetailsDialog,MedicalCreateDialog,MedicalEditDialog};
