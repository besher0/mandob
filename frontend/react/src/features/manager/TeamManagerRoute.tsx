import {lazy} from 'react';
import {Empty} from '../../components/FormPrimitives';
import type {SectionRouteProps} from '../../types/session';










const LegacyManagerTeamPage=lazy(()=>import('./ManagerTeamPage').then(module=>({default:module.LegacyManagerTeamPage})));
const LegacyManagerTeamsPage=lazy(()=>import('./ManagerTeamsPage').then(module=>({default:module.LegacyManagerTeamsPage})));
const LegacyManagerMedicalPage=lazy(()=>import('./ManagerMedicalPage').then(module=>({default:module.LegacyManagerMedicalPage})));
const LegacyManagerAreasPage=lazy(()=>import('./ManagerAreasPage').then(module=>({default:module.LegacyManagerAreasPage})));
const LegacyManagerVisitsPage=lazy(()=>import('./ManagerVisitsPage').then(module=>({default:module.LegacyManagerVisitsPage})));
const LegacyManagerLeavesPage=lazy(()=>import('./ManagerLeavesPage').then(module=>({default:module.LegacyManagerLeavesPage})));
const LegacyManagerReportsPage=lazy(()=>import('./ManagerReportsPage').then(module=>({default:module.LegacyManagerReportsPage})));
const LegacyManagerAnalyticsPage=lazy(()=>import('./ManagerAnalyticsPage').then(module=>({default:module.LegacyManagerAnalyticsPage})));
const LegacyManagerProductsPage=lazy(()=>import('./ManagerProductsSettings').then(module=>({default:module.LegacyManagerProductsPage})));
const LegacyManagerSettingsPage=lazy(()=>import('./ManagerProductsSettings').then(module=>({default:module.LegacyManagerSettingsPage})));

function TeamManagerRoute({section,revision,refresh,user,navigateTo}:SectionRouteProps){
  switch(section){
    case 'users':return <LegacyManagerTeamPage refresh={revision} user={user} done={refresh}/>;
    case 'teams':return <LegacyManagerTeamsPage refresh={revision} done={refresh} navigateTo={navigateTo}/>;
    case 'doctors':case 'pharmacies':case 'hospitals':
      return <LegacyManagerMedicalPage kind={section} refresh={revision} user={user} done={refresh}/>;
    case 'areas':return <LegacyManagerAreasPage refresh={revision} user={user} done={refresh}/>;
    case 'visits':return <LegacyManagerVisitsPage refresh={revision}/>;
    case 'leaves':return <LegacyManagerLeavesPage refresh={revision} done={refresh}/>;
    case 'reports':return <LegacyManagerReportsPage refresh={revision} user={user}/>;
    case 'frequency':return <LegacyManagerAnalyticsPage refresh={revision} user={user}/>;
    case 'products':return <LegacyManagerProductsPage refresh={revision} done={refresh}/>;
    case 'settings':return <LegacyManagerSettingsPage refresh={revision} user={user} done={refresh}/>;
    case 'area-coverage':return <LegacyManagerAreasPage refresh={revision} user={user} done={refresh}/>;
    default:return <Empty/>;
  }
}

export {TeamManagerRoute};
