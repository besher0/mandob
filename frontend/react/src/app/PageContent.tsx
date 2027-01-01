import {lazy} from 'react';
import {SalesManagerPage} from './SalesWorkspace';
import {useOutletContext,useSearchParams} from 'react-router-dom';
import {Empty} from '../components/FormPrimitives';
import type {RouteContext} from '../types/session';































const ProductManagerPage=lazy(()=>import('../features/product-manager/ProductManagerPage').then(module=>({default:module.ProductManagerPage})));
const Dashboard=lazy(()=>import('../features/dashboard/Dashboard').then(module=>({default:module.Dashboard})));
const TeamManagerHome=lazy(()=>import('../features/manager/TeamManagerHome').then(module=>({default:module.TeamManagerHome})));
const RepHome=lazy(()=>import('../features/rep/RepHome').then(module=>({default:module.RepHome})));
const RepAnalytics=lazy(()=>import('../features/rep/RepAnalytics').then(module=>({default:module.RepAnalytics})));
const RepProductAnalysis=lazy(()=>import('../features/rep/RepProductAnalysis').then(module=>({default:module.RepProductAnalysis})));
const RepCycleComparison=lazy(()=>import('../features/rep/RepCycleComparison').then(module=>({default:module.RepCycleComparison})));
const RepAnalysisDetail=lazy(()=>import('../features/rep/RepAnalysisDetail').then(module=>({default:module.RepAnalysisDetail})));
const RepReports=lazy(()=>import('../features/reports/RepReports').then(module=>({default:module.RepReports})));
const SubmittedRepReports=lazy(()=>import('../features/reports/RepReports').then(module=>({default:module.SubmittedRepReports})));
const RepPlanProducts=lazy(()=>import('../features/rep/RepPlanProducts').then(module=>({default:module.RepPlanProducts})));
const RepProfile=lazy(()=>import('../features/rep/RepProfile').then(module=>({default:module.RepProfile})));
const RepVisitHistory=lazy(()=>import('../features/rep/RepVisitHistory').then(module=>({default:module.RepVisitHistory})));
const RepLeaves=lazy(()=>import('../features/rep/RepLeaves').then(module=>({default:module.RepLeaves})));
const RepAccountSettings=lazy(()=>import('../features/rep/RepAccountSettings').then(module=>({default:module.RepAccountSettings})));
const RepMedicalDirectory=lazy(()=>import('../features/rep/RepMedicalDirectory').then(module=>({default:module.RepMedicalDirectory})));
const TeamManagerRoute=lazy(()=>import('../features/manager/TeamManagerRoute').then(module=>({default:module.TeamManagerRoute})));
const CompanyAdminRoute=lazy(()=>import('../features/company/CompanyAdminRoute').then(module=>({default:module.CompanyAdminRoute})));
const RepAreas=lazy(()=>import('../features/rep/RepAreas').then(module=>({default:module.RepAreas})));
const Records=lazy(()=>import('../features/records/Records').then(module=>({default:module.Records})));
const NewVisit=lazy(()=>import('../features/visits/NewVisit').then(module=>({default:module.NewVisit})));
const NewLeave=lazy(()=>import('../features/leaves/NewLeave').then(module=>({default:module.NewLeave})));
const Frequency=lazy(()=>import('../features/analytics/Frequency').then(module=>({default:module.Frequency})));
const Products=lazy(()=>import('../features/products/Products').then(module=>({default:module.Products})));
const Teams=lazy(()=>import('../features/teams/Teams').then(module=>({default:module.Teams})));
const WeeklyVisits=lazy(()=>import('../features/reports/WeeklyVisits').then(module=>({default:module.WeeklyVisits})));
const Users=lazy(()=>import('../features/users/Users').then(module=>({default:module.Users})));
const VisitReports=lazy(()=>import('../features/reports/VisitReports').then(module=>({default:module.VisitReports})));
const Directory=lazy(()=>import('../features/directory/Directory').then(module=>({default:module.Directory})));
const Settings=lazy(()=>import('../features/settings/Settings').then(module=>({default:module.Settings})));
const AreaCoverage=lazy(()=>import('../features/analytics/AreaCoverage').then(module=>({default:module.AreaCoverage})));
const Companies=lazy(()=>import('../features/companies/Companies').then(module=>({default:module.Companies})));

function PageContent({section}:{section:string}){
  const {user,revision,refresh,navigateTo,onLogout,companyGovernorate='all'}=useOutletContext<RouteContext>();
  const [params]=useSearchParams();
  if(user.role==='PRODUCT_MANAGER')return <ProductManagerPage key={section} section={section} refresh={revision} done={refresh}/>;
  if(user.role==='SALES_MANAGER')return <SalesManagerPage key={section} section={section==='sales'?'sales':'visits'} refresh={revision} onSaved={refresh}/>;
  const queryArea=params.get('areaId');
  const queryType=params.get('type');
  if(user.role==='TEAM_MANAGER'&&section!=='dashboard'){
    return <TeamManagerRoute section={section} revision={revision} refresh={refresh}
      user={user} navigateTo={navigateTo}/>;
  }
  if(user.role==='COMPANY_ADMIN'&&
    ['dashboard','governorates','teams','users','areas','coverage','area-coverage','frequency','sales','data','doctors','pharmacies','hospitals',
      'reports','cycles','settings','access','products','visits','leaves'].includes(section)){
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
      <RepVisitHistory user={user} refresh={revision} navigate={(key:string)=>navigateTo(key)}/>:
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
