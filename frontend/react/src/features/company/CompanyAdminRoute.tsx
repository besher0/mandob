import {lazy} from 'react';
import {Navigate} from 'react-router-dom';
import {Empty} from '../../components/FormPrimitives';
import {routePath} from '../../routing.mjs';
import type {SectionRouteProps} from '../../types/session';
import {CompanySalesPage} from '../../app/SalesWorkspace';










const CompanyAdminDashboard=lazy(()=>import('./CompanyDashboard').then(module=>({default:module.CompanyAdminDashboard})));
const CompanyGovernoratesPage=lazy(()=>import('./CompanyGovernoratesPage').then(module=>({default:module.CompanyGovernoratesPage})));
const CompanyTeamsPage=lazy(()=>import('./CompanyTeamsPage').then(module=>({default:module.CompanyTeamsPage})));
const CompanyCoveragePage=lazy(()=>import('./CompanyCoveragePage').then(module=>({default:module.CompanyCoveragePage})));
const CompanyDataPage=lazy(()=>import('./CompanyDataPage').then(module=>({default:module.CompanyDataPage})));
const CompanyReportsPage=lazy(()=>import('./CompanyReportsPage').then(module=>({default:module.CompanyReportsPage})));
const CompanyCyclePage=lazy(()=>import('./CompanyCyclePage').then(module=>({default:module.CompanyCyclePage})));
const CompanySamplesPage=lazy(()=>import('./CompanySamplesPage').then(module=>({default:module.CompanySamplesPage})));
const CompanySettingsPage=lazy(()=>import('./CompanySettingsPage').then(module=>({default:module.CompanySettingsPage})));
const CompanyAccessPage=lazy(()=>import('./CompanyAccessPage').then(module=>({default:module.CompanyAccessPage})));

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
    case 'products':return <CompanySamplesPage refresh={revision} done={refresh}/>;
    case 'settings':return <CompanySettingsPage refresh={revision} done={refresh} user={user}/>;
    case 'access':return <CompanyAccessPage refresh={revision} done={refresh} navigateTo={navigateTo}/>;
    default:return <Empty/>;
  }
}

export {CompanyAdminRoute};
