import type {Any} from '../../lib/legacyTypes';

function RepAccountHeader({title,onBack,backLabel}:Any){
  return <div className="rep-legacy-page-head rep-account-header">
    <button type="button" className="rep-account-back" onClick={onBack}
      aria-label={backLabel||'رجوع'} title={backLabel||'رجوع'}>→</button>
    <h2>{title}</h2>
  </div>;
}

export {RepAccountHeader};
