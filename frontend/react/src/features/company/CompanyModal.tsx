import type {Any} from '../../lib/legacyTypes';
import {useCloseOnEscape} from '../../hooks/useCloseOnEscape';

function CompanyModal({open,title,subtitle,onClose,children,wide=false,variant=''}:Any){
  useCloseOnEscape(open,onClose);
  if(!open)return null;
  return <div className="company-modal-backdrop" onMouseDown={event=>{
    if(event.currentTarget===event.target)onClose();
  }}>
    <div className={['company-modal-card',wide?'wide':'',variant].filter(Boolean).join(' ')} role="dialog" aria-modal="true" aria-label={title}>
      <div className="company-modal-head"><div><h3>{title}</h3>
        {subtitle&&<p>{subtitle}</p>}</div>
        <button type="button" className="company-modal-close" aria-label={'إغلاق '+title} onClick={onClose}>×</button></div>
      <div className="company-modal-body">{children}</div>
    </div>
  </div>;
}

export {CompanyModal};
