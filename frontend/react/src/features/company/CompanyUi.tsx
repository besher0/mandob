import type {Any} from '../../lib/legacyTypes';
import {today} from '../../lib/formValues';

function CompanyLegacyHead({title,subtitle,actions}:Any){
  return <div className="page-heading company-page-heading">
    <div><h2>{title}</h2><p>{subtitle}</p></div>
    {actions&&<div className="company-page-actions">{actions}</div>}
  </div>;
}

function companyWeekBounds(){
  const end=today();
  const date=new Date(end+'T12:00:00');
  const daysSinceSaturday=(date.getDay()+1)%7;
  date.setDate(date.getDate()-daysSinceSaturday);
  const local=new Date(date.getTime()-date.getTimezoneOffset()*60000);
  return {from:local.toISOString().slice(0,10),to:end};
}
function companyMonthBounds(){
  const end=today();
  return {from:end.slice(0,8)+'01',to:end};
}
const companyCity=(area:Any)=>String(area?.city||'غير محددة').trim()||'غير محددة';
const companyCoverageTone=(value:number)=>value>=75?'good':value>=60?'medium':'low';
const companyCoverageLabel=(value:number)=>value>=75?'أداء جيد':value>=60?'متوسط':'بحاجة للمتابعة';
const companyInitials=(name:string)=>String(name||'').split(/\s+/).filter(Boolean)
  .slice(0,2).map((part:string)=>part[0]).join('')||'M';

export {CompanyLegacyHead,companyWeekBounds,companyMonthBounds,companyCity,companyCoverageTone,companyCoverageLabel,companyInitials};
