import type {Any} from '../../lib/legacyTypes';
import {val} from '../../lib/formValues';

export const doctorTextFields=[
  ['companyClassification','تصنيف الشركة'],['address','العنوان'],
  ['availability','أيام وأوقات التواجد'],['detailedAddress','العنوان التفصيلي'],
  ['nearestPharmacy','أقرب صيدلية'],['responsibleRepresentative','المندوب المسؤول'],
  ['mobile','رقم الموبايل'],['landline','الهاتف الأرضي']
] as const;
export function DoctorTextInputs({entity={}}:{entity?:Any}){
  return <>{doctorTextFields.map(([key,label])=><label className="field" key={key}>{label}
    <input type="text" name={key} maxLength={1000} defaultValue={entity[key]||''}/></label>)}</>;
}
export function doctorTextValues(fd:FormData){
  return Object.fromEntries(doctorTextFields.map(([key])=>[key,val(fd,key)||null]));
}
export const doctorHeaders=['الطبيب','الاختصاص','التصنيف','تصنيف الشركة','العنوان',
  'أيام وأوقات التواجد','العنوان التفصيلي','أقرب صيدلية','المندوب المسؤول','رقم الموبايل','الهاتف الأرضي'];
export function DoctorRow({item,onOpen}:{item:Any;onOpen:()=>void}){
  return <tr><td><b>{item.name}</b></td><td>{item.specialty||'—'}</td>
    <td>{item.grade||'—'}</td>{doctorTextFields.map(([key])=><td key={key}>
      {item[key]||'—'}</td>)}
    <td><button className="btn" type="button" onClick={onOpen}>التفاصيل</button></td>
  </tr>;
}
