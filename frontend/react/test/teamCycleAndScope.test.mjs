import test from 'node:test';
import assert from 'node:assert/strict';
import {buildTeamCycle} from '../src/teamCycle.mjs';
import {companyAreaScope} from '../src/companyAreaCoverage.mjs';

test('cycle filters use a team goal once across reps and never include the other team',()=>{
  const team={id:'one',name:'الأول'};
  const base={teamId:'one',target:2,specialty:'داخلية',area:'المركز',
    representatives:[{name:'علي'},{name:'عمر'}]};
  const {teamCycleTargets:items,teamCycleSummary:summary}=buildTeamCycle([
    {...base,id:'a',done:1,lastVisit:'2026-11-03'},
    {...base,id:'b',done:0},{...base,id:'c',done:4},
    {...base,id:'a',done:2,teamId:'two'}
  ],team);
  assert.deepEqual(summary,{uniqueDoctors:3,assignments:3,unvisited:1,incomplete:1,complete:1});
  assert.deepEqual(items.map(item=>item.remainingVisits),[1,2,0]);
  assert.equal(items[0].repName,'علي، عمر');
  assert.equal(items[0].lastVisit,'2026-11-03');
  assert.equal(items[2].coverage,100);
  assert.equal(items[2].completedVisits,4);
  assert.equal(buildTeamCycle([],team).teamCycleSummary.uniqueDoctors,0);
});

test('team scope includes goal-free and historical areas and keeps totals independent',()=>{
  const areas=['one','two','shared','old'].map(id=>({id,name:id,city:'دمشق'}));
  const reps=['one','two'].map(teamId=>({teamId,repAreas:[{areaId:teamId},{areaId:'shared'}]}));
  const coverage={
    areas:[{areaId:'shared',groupKey:'team:one',target:4,done:2},
      {areaId:'shared',groupKey:'team:two',target:2,done:2},
      {areaId:'old',groupKey:'team:one',target:4,done:1}],
    teamTotals:[{groupKey:'team:one',target:4,done:4,unattributedHistoricalVisits:1},
      {groupKey:'team:two',target:2,done:2,unattributedHistoricalVisits:2}],
    unattributedHistoricalVisits:3
  };
  const team=companyAreaScope(areas,coverage,reps,'one');
  assert.equal(team.teamTotals.length,1);
  assert.equal(team.teamTotals[0].target,4);
  assert.equal(team.unattributed,1);
  assert.equal(team.stats.find(row=>row.areaId==='shared').reps,1);
  assert.equal(team.stats.find(row=>row.areaId==='old').coverage,25);
  assert.equal(team.stats.find(row=>row.areaId==='one').coverage,null);
  assert.equal(team.stats.find(row=>row.areaId==='shared').coverage,50);
  assert.ok(!team.stats.some(row=>row.areaId==='two'));
  const all=companyAreaScope(areas,coverage,reps,'');
  assert.equal(all.stats.find(row=>row.areaId==='shared').coverage,67);
  assert.equal(all.stats.find(row=>row.areaId==='shared').reps,2);
  assert.equal(all.unattributed,3);
  assert.deepEqual(companyAreaScope(areas,coverage,reps,'empty').stats,[]);
});
