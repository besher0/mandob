import React from 'react';

// Sales is an isolated workspace; load it only on a sales route.
const LazyCompanySalesPage=React.lazy(()=>import('../CompanySalesPage'));
function CompanySalesPage(props:React.ComponentProps<typeof LazyCompanySalesPage>){
  return <React.Suspense fallback={<div className="loading" role="status">جارٍ تحميل المبيعات...</div>}>
    <LazyCompanySalesPage {...props}/>
  </React.Suspense>;
}

const LazySalesManagerPage=React.lazy(()=>import('../SalesManagerPage'));
function SalesManagerPage(props:React.ComponentProps<typeof LazySalesManagerPage>){
  return <React.Suspense fallback={<div className="loading" role="status">جارٍ تحميل المبيعات...</div>}>
    <LazySalesManagerPage {...props}/>
  </React.Suspense>;
}

export {CompanySalesPage,SalesManagerPage};
