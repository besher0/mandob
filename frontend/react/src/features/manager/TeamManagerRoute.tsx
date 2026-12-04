import {Empty} from '../../components/FormPrimitives';
import type {SectionRouteProps} from '../../types/session';
import {LegacyManagerTeamPage} from './ManagerTeamPage';
import {LegacyManagerTeamsPage} from './ManagerTeamsPage';
import {LegacyManagerMedicalPage} from './ManagerMedicalPage';
import {LegacyManagerAreasPage} from './ManagerAreasPage';
import {LegacyManagerVisitsPage} from './ManagerVisitsPage';
import {LegacyManagerLeavesPage} from './ManagerLeavesPage';
import {LegacyManagerReportsPage} from './ManagerReportsPage';
import {LegacyManagerAnalyticsPage} from './ManagerAnalyticsPage';
import {LegacyManagerProductsPage,LegacyManagerSettingsPage} from './ManagerProductsSettings';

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
