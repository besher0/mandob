'use strict';
const {registerSalesRoutes}=require('./sales-service');
const {registerSampleStockRoutes}=require('./sample-stock-service');
const {registerAnalyticsRoutes}=require('./analytics-routes');
const {registerReportRoutes}=require('./report-routes');
const {registerLeaveRoutes}=require('./leave-routes');
const {auditWrite}=require('./route-policy');
const {repFilter,entityFilter,managerCanSeeRep}=require('./medical-scope');
const {canReadSubmittedReport,calculateRepReport}=require('./rep-report-service');
const {registerCompanyRoutes}=require('./routes/company');
const {registerSpecialtyRoutes}=require('./routes/specialty');
const {registerTeamRoutes}=require('./routes/team');
const {registerUserRoutes}=require('./routes/user');
const {registerAreaGroupRoutes}=require('./routes/area-group');
const {registerManagerRepRoutes}=require('./routes/manager-rep');
const {registerManagerAreaRoutes}=require('./routes/manager-area');
const {registerManagerAnalyticsRoutes}=require('./routes/manager-analytics');
const {registerAreaRoutes}=require('./routes/area');
const {registerMedicalRoutes}=require('./routes/medical');
const {registerProductDirectory}=require('./routes/product-directory');
const {registerRepWorkspaceRoutes}=require('./routes/rep-workspace');
const {registerProductManagementRoutes}=require('./routes/product-management');
const {registerMedicalExportRoutes}=require('./routes/medical-export');
const {registerVisitRoutes}=require('./routes/visit');
const {registerSettingsRoutes}=require('./routes/settings');

// Register the domain modules in the existing API order.
function registerRoutes(app,wrap){
  const route=(method,url,fn)=>app[method](url,wrap(fn));
  registerSalesRoutes(app,wrap);
  registerSampleStockRoutes(route);
  registerCompanyRoutes(route);
  registerSpecialtyRoutes(route);
  registerTeamRoutes(route);
  registerUserRoutes(route);
  require('./routes/product-manager').registerProductManagerRoutes(route);
  registerAreaGroupRoutes(route);
  registerManagerRepRoutes(route);
  registerManagerAreaRoutes(route);
  registerManagerAnalyticsRoutes(route);
  registerAreaRoutes(route);
  registerMedicalRoutes(route,app,wrap);
  registerProductDirectory(route);
  registerRepWorkspaceRoutes(route);
  registerProductManagementRoutes(route);
  registerMedicalExportRoutes(route);
  registerReportRoutes(route,auditWrite);
  registerVisitRoutes(route);
  registerLeaveRoutes(route);
  registerSettingsRoutes(route);
  registerAnalyticsRoutes(route);
}

// Compatibility exports for existing services and tests.
module.exports={registerRoutes,repFilter,entityFilter,managerCanSeeRep,auditWrite,canReadSubmittedReport,calculateRepReport};
