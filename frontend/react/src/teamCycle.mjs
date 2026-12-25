// Frequency contains one target per doctor and team, shared by all its reps.
export function buildTeamCycle(items,team){
  const detailedDoctorRows=(items||[]).filter(row=>row.teamId===team.id);
  const teamCycleTargets=detailedDoctorRows.map((row)=>{
    const requiredVisits=Math.max(0,Number(row.target)||0);
    const completedVisits=Math.max(0,Number(row.done)||0);
    const rawAreas=row.area&&typeof row.area==='object'?[row.area]:
      row.area?[{id:'area:'+row.area,name:row.area}]:[];
    const specialty=String(row.specialty||'بلا اختصاص');
    return {
      key:'DOCTOR:'+row.id,id:row.id,type:'DOCTOR',name:row.name,
      repId:'',repName:(row.representatives||[])
        .map((r)=>r.name).filter(Boolean).join('، ')||'—',
      teamId:team.id,teamName:team.name||'—',
      classCode:row.grade||'—',specialtyId:specialty,
      specialties:[specialty],areas:rawAreas,
      requiredVisits,completedVisits,
      remainingVisits:Math.max(0,requiredVisits-completedVisits),
      coverage:requiredVisits?Math.min(100,Math.round(completedVisits/requiredVisits*100)):0,
      progressStatus:completedVisits===0?'UNVISITED':
        completedVisits>=requiredVisits?'COMPLETE':'INCOMPLETE',
      lastVisit:row.lastVisit||null
    };
  });
  const teamCycleSummary={
    uniqueDoctors:new Set(teamCycleTargets.map((row)=>row.id)).size,
    assignments:teamCycleTargets.length,
    unvisited:teamCycleTargets.filter((row)=>row.progressStatus==='UNVISITED').length,
    incomplete:teamCycleTargets.filter((row)=>row.progressStatus==='INCOMPLETE').length,
    complete:teamCycleTargets.filter((row)=>row.progressStatus==='COMPLETE').length
  };
  return {teamCycleTargets,teamCycleSummary};
}
