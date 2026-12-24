import {lazy,useState} from 'react';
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

const ManagerVisits=lazy(()=>import('../manager/ManagerVisitsPage').then(module=>({default:module.LegacyManagerVisitsPage})));
const ManagerLeaves=lazy(()=>import('../manager/ManagerLeavesPage').then(module=>({default:module.LegacyManagerLeavesPage})));
const ManagerReports=lazy(()=>import('../manager/ManagerReportsPage').then(module=>({default:module.LegacyManagerReportsPage})));

function CompanyReportWorkspace({refresh,user,governorate}:{refresh:number;user:SectionRouteProps['user'];governorate?:string}){
  const [tab,setTab]=useState('submitted');
  return <><div className="toolbar"><button type="button" className={'btn '+(tab==='submitted'?'':'secondary')} onClick={()=>setTab('submitted')}>تقارير المندوبين</button><button type="button" className={'btn '+(tab==='summary'?'':'secondary')} onClick={()=>setTab('summary')}>تقارير الأداء والتغطية</button></div>
  {tab==='submitted'?<div className="company-manager-parity"><ManagerReports key={governorate||'all'} refresh={refresh} user={user} governorate={governorate}/></div>:<CompanyReportsPage refresh={refresh} user={user}/>}</>;
}

function CompanyAdminRoute({section,revision,refresh,user,navigateTo,governorate}:SectionRouteProps&{governorate?:string}){
  switch(section){
    case 'dashboard':return <CompanyAdminDashboard refresh={revision} user={user}
      navigate={navigateTo} governorate={governorate}/>;
    case 'governorates':return <CompanyGovernoratesPage refresh={revision} done={refresh}
      governorate={governorate} navigate={navigateTo}/>;
    case 'teams':case 'users':return <CompanyTeamsPage key={section} mode={section} refresh={revision} done={refresh}
      user={user} governorate={governorate}/>;
    case 'coverage':return <CompanyCoveragePage refresh={revision} done={refresh} user={user} governorate={governorate}/>;
    case 'sales':return <CompanySalesPage refresh={revision} onSaved={refresh}/>;
    case 'data':return <Navigate to={routePath(user.role,'doctors')} replace/>;
    case 'doctors':case 'pharmacies':case 'hospitals':
      return <CompanyDataPage key={section} refresh={revision} done={refresh}
        user={user} kind={section} governorate={governorate}/>;
    case 'reports':return <CompanyReportWorkspace refresh={revision} user={user} governorate={governorate}/>;
    case 'visits':return <div className="company-manager-parity"><ManagerVisits key={governorate||'all'} refresh={revision} companyAdmin done={refresh} governorate={governorate}/></div>;
    case 'leaves':return <div className="company-manager-parity"><ManagerLeaves refresh={revision} done={refresh} companyAdmin/></div>;
    case 'cycles':return <CompanyCyclePage refresh={revision} done={refresh}/>;
    case 'products':return <CompanySamplesPage refresh={revision} done={refresh}/>;
    case 'settings':return <CompanySettingsPage refresh={revision} done={refresh} user={user}/>;
    case 'access':return <CompanyAccessPage refresh={revision} done={refresh} navigateTo={navigateTo}/>;
    default:return <Empty/>;
  }
}

export {CompanyAdminRoute};
