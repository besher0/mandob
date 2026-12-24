export type Role='SUPER_ADMIN'|'COMPANY_ADMIN'|'TEAM_MANAGER'|'REP'|'SALES_MANAGER'|'PRODUCT_MANAGER';

export interface SessionUser {
  id:string;
  name:string;
  role:Role;
  companyId?:string|null;
  teamId?:string|null;
  username:string;
  dailyTarget?:number;
  annualLeaveBalance?:number;
  managedTeamIds?:string[];
}

export interface SessionResponse {user:SessionUser}

export interface RouteContext {
  user:SessionUser;
  revision:number;
  refresh:()=>void;
  navigateTo:(key:string,query?:Record<string,string|undefined>)=>void;
  onLogout:()=>void;
  companyGovernorate?:string;
}

export interface AuthenticatedRouteProps {
  user:SessionUser;
  revision:number;
  onLogout:()=>void;
  onRefresh:()=>void;
}

export type SectionRouteProps=Pick<RouteContext,'user'|'revision'|'refresh'|'navigateTo'>&{
  section:string;
};
