import React,{useState} from 'react';
import type {ReactNode,HTMLInputTypeAttribute} from 'react';

type SectionProps={title:ReactNode;children?:ReactNode;actions?:ReactNode};
type NoticeProps={children?:ReactNode;kind?:'info'|'error'|'success'|'warning'};
type TextInputProps={name:string;label:ReactNode;type?:HTMLInputTypeAttribute;required?:boolean;
  placeholder?:string;defaultValue?:string|number|readonly string[];listId?:string;max?:string|number};
type SpecialtyProps={name?:string;label?:ReactNode;options?:string[];defaultValue?:string;required?:boolean};
type SpecialtyPickerProps={name:string;label:ReactNode;options?:string[];initial?:string[]};
type SelectOption={value:string|number;label:ReactNode};
type SelectProps={name:string;label:ReactNode;options:SelectOption[];required?:boolean;
  placeholder?:string;defaultValue?:string|number|readonly string[]};
type FormProps={children?:ReactNode;onSave:(data:FormData)=>unknown|Promise<unknown>};

export function Section({title,children,actions}:SectionProps){
  return <section className="section"><div className="section-title"><h2>{title}</h2>{actions}</div>{children}</section>;
}
export function Notice({children,kind='info'}:NoticeProps){return <div className={'notice '+kind} role={kind==='error'?'alert':'status'}>{children}</div>}
export function Empty({text='لا توجد بيانات بعد'}:{text?:ReactNode}){return <div className="empty">{text}</div>}
export function Submit({children='حفظ'}:{children?:ReactNode}){return <button type="submit" className="btn primary">{children}</button>}
export function TextInput({name,label,type='text',required=true,placeholder='',defaultValue,listId,max}:TextInputProps){
  return <label className="field">{label}<input name={name} type={type} required={required}
    placeholder={placeholder} defaultValue={defaultValue} list={listId} max={max}/></label>;
}

export function SpecialtyInput({name='specialty',label='الاختصاص',options=[],defaultValue='',
  required=true}:SpecialtyProps){
  const listId=React.useId();
  return <label className="field">{label}
    <input type="text" name={name} required={required} defaultValue={defaultValue||''}
      list={listId} placeholder="اختر من القائمة أو اكتب اختصاصاً جديداً"/>
    <datalist id={listId}>{(options||[]).map((item:string)=>
      <option value={item} key={item}/>)}</datalist>
  </label>;
}
export function SpecialtyMultiPicker({name,label,options=[],initial=[]}:SpecialtyPickerProps){
  const initialValues=[...new Set<string>((initial||[]).filter(Boolean))];
  const [checked,setChecked]=useState<string[]>(initialValues);
  const catalog=[...new Set<string>([...(options||[]),...initialValues])];
  return <div className="rep-specialty-picker">
    <strong>{label}</strong>
    <div className="check-grid">
      {catalog.map((specialty:string)=><label key={specialty} className="check-item">
        <input type="checkbox" name={name} value={specialty}
          checked={checked.includes(specialty)}
          onChange={e=>setChecked(old=>e.target.checked?
            [...old,specialty]:old.filter(item=>item!==specialty))}/>
        {specialty}
      </label>)}
    </div>
    <label className="field">إضافة اختصاص جديد (اختياري)
      <input name={name+'Extra'} placeholder="اكتب الاختصاص، ويمكن إضافة أكثر من واحد بفاصلة"/>
    </label>
  </div>;
}
export function SelectInput({name,label,options,required=true,placeholder='اختر...',defaultValue}:SelectProps){
  return <label className="field">{label}<select name={name} required={required} defaultValue={defaultValue}>
    <option value="">{placeholder}</option>{options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></label>;
}
export function Form({children,onSave}:FormProps){
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[success,setSuccess]=useState('');
  async function submit(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();setError('');setSuccess('');setBusy(true);
    const form=e.currentTarget;
    try{await onSave(new FormData(form));setSuccess('تم الحفظ بنجاح');form.reset();}
    catch(err:unknown){setError(err instanceof Error&&err.message?err.message:'حدث خطأ');}
    finally{setBusy(false);}
  }
  return <form className="form" onSubmit={submit}>{children}{error&&<Notice kind="error">{error}</Notice>}
    {success&&<Notice kind="success">{success}</Notice>}<button disabled={busy} type="submit" className="btn primary">
      {busy?'جارٍ الحفظ...':'حفظ التغييرات'}</button></form>;
}

