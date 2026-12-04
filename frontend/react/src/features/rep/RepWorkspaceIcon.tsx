import React from 'react';

function RepWorkspaceIcon({kind}:{kind:string}){
  const artwork:Record<string,React.ReactNode>={
    doctors:<><path d="M5 4v5a5 5 0 0 0 10 0V4M3.5 4h3M13.5 4h3M10 14v2a4 4 0 0 0 8 0v-2" fill="none"/><circle cx="18" cy="11.5" r="2.5" className="rep-workspace-icon-fill"/></>,
    pharmacies:<><path d="M5 19a5 5 0 0 1 0-7L12 5a5 5 0 0 1 7 7l-7 7a5 5 0 0 1-7 0Z" className="rep-workspace-icon-fill"/><path d="m8.5 8.5 7 7" fill="none"/><path d="m12 5 1-1" fill="none"/></>,
    hospitals:<><path d="M4 21V9h5V3h10v18H4Z" className="rep-workspace-icon-fill"/><path d="M12 7h4m-2-2v4M8 13h1m-1 4h1m6-4h1m-1 4h1m-5 4v-5h3v5M2 21h20" fill="none"/></>,
    areas:<><path d="m3 8 6-3 6 3 6-3v14l-6 3-6-3-6 3V8Z" className="rep-workspace-icon-fill"/><path d="M9 5v14m6-11v14" fill="none"/><path d="M18 7c0 3-4 6-4 6s-4-3-4-6a4 4 0 1 1 8 0Z" className="rep-workspace-icon-accent"/><circle cx="14" cy="7" r="1.1" fill="white" stroke="none"/></>,
    plan:<><rect x="5" y="5" width="14" height="16" rx="2" className="rep-workspace-icon-fill"/><rect x="9" y="3" width="6" height="4" rx="1" className="rep-workspace-icon-accent"/><path d="m8 12 1 1 2-2m-3 6 1 1 2-2m2-4h3m-3 5h3" fill="none"/></>
  };
  return <span className="rep-hub-icon rep-workspace-duotone" aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{artwork[kind]||artwork.plan}</svg>
  </span>;
}

export {RepWorkspaceIcon};
