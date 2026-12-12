import {Navigate} from 'react-router-dom';
import {Empty} from '../../components/FormPrimitives';
import {routePath} from '../../routing.mjs';
import type {SectionRouteProps} from '../../types/session';
import {CompanySalesPage} from '../../app/SalesWorkspace';
import {CompanyAdminDashboard} from './CompanyDashboard';
import {CompanyGovernoratesPage} from './CompanyGovernoratesPage';
import {CompanyTeamsPage} from './CompanyTeamsPage';
import {CompanyCoveragePage} from './CompanyCoveragePage';
import {CompanyDataPage} from './CompanyDataPage';
import {CompanyReportsPage} from './CompanyReportsPage';
import {CompanyCyclePage} from './CompanyCyclePage';
import {CompanySettingsPage} from './CompanySettingsPage';
import {CompanyAccessPage} from './CompanyAccessPage';

function CompanyAdminRoute({section,revision,refresh,user,navigateTo,governorate}:SectionRouteProps&{governorate?:string}){
  switch(section){
    case 'dashboard':return <CompanyAdminDashboard refresh={revision} user={user}
      navigate={navigateTo} governorate={governorate}/>;
    case 'governorates':return <CompanyGovernoratesPage refresh={revision} done={refresh}
      governorate={governorate} navigate={navigateTo}/>;
    case 'teams':return <CompanyTeamsPage refresh={revision} done={refresh}
      user={user} governorate={governorate}/>;
    case 'coverage':return <CompanyCoveragePage refresh={revision} done={refresh} user={user} governorate={governorate}/>;
    case 'sales':return <CompanySalesPage refresh={revision} onSaved={refresh}/>;
    case 'data':return <Navigate to={routePath(user.role,'doctors')} replace/>;
    case 'doctors':case 'pharmacies':case 'hospitals':
      return <CompanyDataPage key={section} refresh={revision} done={refresh}
        user={user} kind={section} governorate={governorate}/>;
    case 'reports':return <CompanyReportsPage refresh={revision} user={user}/>;
    case 'cycles':return <CompanyCyclePage refresh={revision} done={refresh}/>;
    case 'settings':return <CompanySettingsPage refresh={revision} done={refresh} user={user}/>;
    case 'access':return <CompanyAccessPage refresh={revision} done={refresh} navigateTo={navigateTo}/>;
    default:return <Empty/>;
  }
}

export {CompanyAdminRoute};
