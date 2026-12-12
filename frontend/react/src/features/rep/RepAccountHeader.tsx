import type {ReactNode} from 'react';

function RepAccountHeader({title,onBack,backLabel}:{title:ReactNode;onBack:()=>void;backLabel?:string}){
  return <div className="rep-legacy-page-head rep-account-header">
    <button type="button" className="rep-account-back" onClick={onBack}
      aria-label={backLabel||'رجوع'} title={backLabel||'رجوع'}>→</button>
    <h2>{title}</h2>
  </div>;
}

export {RepAccountHeader};
