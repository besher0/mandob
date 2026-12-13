import {Suspense} from 'react';
import {Navigate,Route,Routes} from 'react-router-dom';
import {homePath,routePath} from '../routing.mjs';
import type {AuthenticatedRouteProps} from '../types/session';
import {PageContent} from './PageContent';
import {PageErrorBoundary} from './PageErrorBoundary';
import {PageLayout} from './PageLayout';
import {menus} from './menus';

function AuthenticatedRoutes({user,revision,onLogout,onRefresh}:AuthenticatedRouteProps){
  const allowed=menus[user.role]||[];
  return <Routes>
    <Route element={<PageLayout user={user} revision={revision} onLogout={onLogout} onRefresh={onRefresh}/> }>
      {allowed.map(([key])=><Route key={key} path={routePath(user.role,key)}
        element={<PageErrorBoundary key={user.id+':'+user.role+':'+key}>
          <Suspense fallback={<div className="loading" role="status">جارٍ تحميل الصفحة...</div>}>
            <PageContent section={key}/>
          </Suspense>
        </PageErrorBoundary>}/>) }
      <Route path="*" element={<Navigate to={homePath(user.role)} replace/>}/>
    </Route>
  </Routes>;
}

export {AuthenticatedRoutes};
