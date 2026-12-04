import {useOutletContext,useSearchParams} from 'react-router-dom';
import {Empty} from '../components/FormPrimitives';
import type {RouteContext} from '../types/session';
import type {Any} from '../lib/legacyTypes';
import {CompanySalesPage} from './SalesWorkspace';
import {Dashboard} from '../features/dashboard/Dashboard';
import {TeamManagerHome} from '../features/manager/TeamManagerHome';
import {RepHome} from '../features/rep/RepHome';
import {RepAnalytics} from '../features/rep/RepAnalytics';
import {RepProductAnalysis} from '../features/rep/RepProductAnalysis';
import {RepCycleComparison} from '../features/rep/RepCycleComparison';
import {RepAnalysisDetail} from '../features/rep/RepAnalysisDetail';
import {RepReports,SubmittedRepReports} from '../features/reports/RepReports';
import {RepPlanProducts} from '../features/rep/RepPlanProducts';
import {RepProfile} from '../features/rep/RepProfile';
import {RepVisitHistory} from '../features/rep/RepVisitHistory';
import {RepLeaves} from '../features/rep/RepLeaves';
import {RepAccountSettings} from '../features/rep/RepAccountSettings';
import {RepMedicalDirectory} from '../features/rep/RepMedicalDirectory';
import {TeamManagerRoute} from '../features/manager/TeamManagerRoute';
import {CompanyAdminRoute} from '../features/company/CompanyAdminRoute';
import {RepAreas} from '../features/rep/RepAreas';
import {Records} from '../features/records/Records';
import {NewVisit} from '../features/visits/NewVisit';
import {NewLeave} from '../features/leaves/NewLeave';
import {Frequency} from '../features/analytics/Frequency';
import {Products} from '../features/products/Products';
import {Teams} from '../features/teams/Teams';
import {WeeklyVisits} from '../features/reports/WeeklyVisits';
import {Users} from '../features/users/Users';
import {VisitReports} from '../features/reports/VisitReports';
import {Directory} from '../features/directory/Directory';
import {Settings} from '../features/settings/Settings';
import {AreaCoverage} from '../features/analytics/AreaCoverage';
import {Companies} from '../features/companies/Companies';

function PageContent({section}:Any){
  const {user,revision,refresh,navigateTo,onLogout,companyGovernorate='all'}=useOutletContext<RouteContext>();
  const [params]=useSearchParams();
  if(user.role==='SALES_MANAGER')return section==='sales'?<CompanySalesPage refresh={revision} onSaved={refresh} managerMode/>:<Empty/>;
  const queryArea=params.get('areaId');
  const queryType=params.get('type');
  if(user.role==='TEAM_MANAGER'&&section!=='dashboard'){
    return <TeamManagerRoute section={section} revision={revision} refresh={refresh}
      user={user} navigateTo={navigateTo}/>;
  }
  if(user.role==='COMPANY_ADMIN'&&
    ['dashboard','governorates','teams','coverage','sales','data','doctors','pharmacies','hospitals',
      'reports','cycles','settings','access'].includes(section)){
    return <CompanyAdminRoute section={section} revision={revision} refresh={refresh}
      user={user} navigateTo={navigateTo} governorate={companyGovernorate}/>;
  }
  switch(section){
    case 'dashboard':return user.role==='REP'?<RepHome refresh={revision} user={user}
      navigate={(key:string,query?:Record<string,string>)=>navigateTo(key,query)}/>:
      user.role==='TEAM_MANAGER'?<TeamManagerHome refresh={revision} user={user}
        navigate={(key:string,query?:Record<string,string>)=>navigateTo(key,query)}/>:<Dashboard refresh={revision}/>;
    case 'analytics':return <RepAnalytics refresh={revision} user={user}
      navigate={(key:string,query?:Record<string,string>)=>navigateTo(key,query)}/>;
    case 'analysis-detail':return params.get('kind')==='products'?
      <RepProductAnalysis refresh={revision} navigate={(key:string)=>navigateTo(key)}/>:
      params.get('kind')==='cycles'?
      <RepCycleComparison refresh={revision} navigate={(key:string)=>navigateTo(key)}/>:
      <RepAnalysisDetail refresh={revision} user={user}
        kind={params.get('kind')||'frequency'} navigate={(key:string)=>navigateTo(key)}/>;
    case 'plan-products':return <RepPlanProducts refresh={revision} user={user}
      navigate={(key:string,query?:Record<string,string>)=>navigateTo(key,query)}/>;
    case 'profile':return <RepProfile user={user} refresh={revision} onLogout={onLogout}
      navigate={(key:string,query?:Record<string,string>)=>navigateTo(key,query)}/>;
    case 'rep-settings':return <RepAccountSettings user={user}
      navigate={(key:string)=>navigateTo(key)}/>;
    case 'new-visit':return <NewVisit key={(queryArea||'standalone')+':'+(queryType||'unset')}
      initialAreaId={queryArea} initialType={queryType} refresh={revision}
      done={refresh} onSaved={()=>navigateTo('visits')} user={user}/>;
    case 'visits':return user.role==='REP'?
      <RepVisitHistory refresh={revision} navigate={(key:string)=>navigateTo(key)}/>:
      <Records kind="visits" refresh={revision} user={user}/>;
    case 'new-leave':return user.role==='REP'?
      <RepLeaves refresh={revision} onSaved={refresh}
        navigate={(key:string)=>navigateTo(key)}/>:<NewLeave done={refresh}/>;
    case 'leaves':return <Records kind="leaves" refresh={revision} user={user}/>;
    case 'reports':return user.role==='REP'?<RepReports refresh={revision} user={user}
      navigate={(key:string,query?:Record<string,string>)=>navigateTo(key,query)}/>:
      <><SubmittedRepReports refresh={revision}/><VisitReports refresh={revision}/>
        <WeeklyVisits refresh={revision} user={user}/></>;
    case 'frequency':return <Frequency refresh={revision} user={user} done={refresh}/>;
    case 'area-coverage':return <AreaCoverage refresh={revision}/>;
    case 'teams':return <Teams refresh={revision} done={refresh}/>;
    case 'products':return <Products refresh={revision} done={refresh}/>;
    case 'users':return <Users refresh={revision} done={refresh} canCreate={user.role==='COMPANY_ADMIN'}/>;
    case 'settings':return <Settings refresh={revision} done={refresh}/>;
    case 'companies':return <Companies refresh={revision} done={refresh}/>;
    case 'areas':return user.role==='REP'?
      <RepAreas refresh={revision} user={user}
        navigate={(key:string)=>navigateTo(key)}
        onBeginAreaTour={(areaId:string,type:string)=>navigateTo('new-visit',{areaId,type})}/>:
      <Directory key={section} kind={section} refresh={revision} done={refresh} user={user}/>;
    case 'doctors':case 'pharmacies':case 'hospitals':
      return user.role==='REP'?
        <RepMedicalDirectory key={section} kind={section} refresh={revision} user={user}
          navigate={(key:string)=>navigateTo(key)}
          onBeginTour={(type:string,areaId?:string)=>navigateTo('new-visit',{type,areaId})}/>:
        <Directory key={section} kind={section} refresh={revision} done={refresh}
          user={user} onBeginTour={(type:string)=>navigateTo('new-visit',{type})}/>;
    default:return <Empty/>;
  }
}

export {PageContent};
