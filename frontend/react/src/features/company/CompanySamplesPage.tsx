import type {Any} from '../../lib/legacyTypes';
import {ManagerLegacyHead} from '../manager/ManagerUi';
import {SampleStockPanel} from '../products/Products';

function CompanySamplesPage({refresh,done}:Any){
  return <div className="company-manager-parity">
    <div className="manager-legacy-page">
      <ManagerLegacyHead title="الأصناف والعينات"/>
      <SampleStockPanel role="COMPANY_ADMIN" refresh={refresh} done={done}/>
    </div>
  </div>;
}

export {CompanySamplesPage};
