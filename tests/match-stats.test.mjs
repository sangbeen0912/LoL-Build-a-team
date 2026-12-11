import test from 'node:test';
import assert from 'node:assert/strict';
import {buildMatchStats,validateChampionPicks,mergeChampionPicks,mostPlayedChampions} from '../src/match-stats.js';
import {signatureChampions} from '../src/champions.js';
import {demoState,buildTeams,validatePlayer} from '../src/domain.js';
import {CloudStore} from '../src/cloud.js';
const roster=demoState().players;
const generated=buildTeams(roster.slice(0,10)).results[0];
const fixture=(changes={})=>structuredClone({id:'match-1',blue:generated.blue,red:generated.red,createdAt:1,result:'blue',...changes});
const blue=generated.blue[0].player.id,red=generated.red[0].player.id;

test('legacy matches count people without inventing played champions from old most3',()=>{
 const m=fixture();m.blue[0].player.most3=['Ahri'];const before=structuredClone(m),stats=buildMatchStats([m]);
 assert.equal(stats.completedMatches,1);assert.equal(stats.players.length,10);assert.equal(stats.players.find(p=>p.playerId===blue).wins,1);assert.equal(stats.players.find(p=>p.playerId===red).losses,1);
 assert.equal(stats.champions.length,0);assert.equal(stats.championGames,0);assert.deepEqual(m,before);
});
test('partial champion records count only actual picks while all ten player records count',()=>{
 const stats=buildMatchStats([fixture({championPicks:{[blue]:'Ahri',[red]:'Garen'}})]);
 assert.equal(stats.participantGames,10);assert.equal(stats.championGames,2);assert.deepEqual(stats.champions.find(c=>c.championId==='Ahri'),{championId:'Ahri',championName:'아리',games:1,wins:1,losses:0,winRate:100});
 assert.equal(stats.playerChampions.find(c=>c.playerId===red).championId,'Garen');assert.equal(stats.playerChampions.find(c=>c.playerId===red).winRate,0);
});
test('winner changes reverse results and cancellation removes all win-rate and most3 contributions',()=>{
 const m=fixture({championPicks:{[blue]:'Ahri'}});let stats=buildMatchStats([m]);assert.equal(stats.champions[0].wins,1);
 m.result='red';stats=buildMatchStats([m]);assert.equal(stats.champions[0].wins,0);assert.equal(stats.champions[0].losses,1);
 m.result=null;stats=buildMatchStats([m]);assert.equal(stats.completedMatches,0);assert.equal(stats.champions.length,0);assert.deepEqual(mostPlayedChampions(stats,blue),[]);
});
test('same champion on opposite teams counts both actual plays and keeps player-champion records separate',()=>{
 const stats=buildMatchStats([fixture({championPicks:{[blue]:'Ahri',[red]:'Ahri'}})]);
 assert.equal(stats.champions[0].games,2);assert.equal(stats.champions[0].wins,1);assert.equal(stats.champions[0].losses,1);assert.equal(stats.champions[0].winRate,50);assert.equal(stats.playerChampions.length,2);
});
test('identical names do not merge IDs and renamed or archived members retain their history',()=>{
 const m=fixture();m.blue[0].player.name='같은 이름';m.red[0].player.name='같은 이름';const before=structuredClone(m);
 const stats=buildMatchStats([m],[{id:blue,name:'새 이름',archived:true}]);assert.equal(stats.players.length,10);assert.equal(stats.players.find(p=>p.playerId===blue).name,'새 이름');assert.equal(stats.players.find(p=>p.playerId===blue).archived,true);assert.equal(stats.players.find(p=>p.playerId===red).name,'같은 이름');assert.deepEqual(m,before);
});
test('invalid or unfinished results and malformed duplicate participants are excluded',()=>{
 const m=fixture();m.red[0].player.id=blue;const stats=buildMatchStats([m,fixture({result:null}),fixture({result:'draw'}),fixture({blue:[]})]);assert.equal(stats.completedMatches,0);assert.equal(stats.players.length,0);
});
test('editing a played champion moves its statistics rather than appending another play',()=>{
 const m=fixture({championPicks:{[blue]:'Ahri'}});assert.equal(buildMatchStats([m]).champions[0].championId,'Ahri');m.championPicks[blue]='Lux';const stats=buildMatchStats([m]);assert.equal(stats.championGames,1);assert.equal(stats.champions[0].championId,'Lux');
});
test('most3 uses completed actual play frequency, is deterministic and never falls back to signatures',()=>{
 const ids=['Ahri','Garen','Lux','Ahri','Garen','Ahri','Zed'];const matches=ids.map((id,i)=>fixture({id:'m'+i,createdAt:i+1,championPicks:{[blue]:id}}));
 const stats=buildMatchStats(matches);assert.deepEqual(mostPlayedChampions(stats,blue).map(c=>[c.championId,c.games]),[['Ahri',3],['Garen',2],['Lux',1]]);assert.deepEqual(mostPlayedChampions(stats,red),[]);
 const legacy={...roster[0],most3:['Garen','Ahri']};assert.deepEqual(signatureChampions(legacy),['Garen','Ahri']);assert.deepEqual(signatureChampions({...legacy,signature:[]}),[]);assert.deepEqual(signatureChampions({...legacy,signature:['Lux']}),['Lux']);assert.equal(validatePlayer({...legacy,signature:['Lux']}),null);
});
test('win rate is recomputed to one decimal without mutating roster or matches',()=>{
 const matches=[fixture(),fixture({id:'m2',result:'red'}),fixture({id:'m3',result:'red'})],before=structuredClone(matches),people=structuredClone(roster),peopleBefore=structuredClone(people),stats=buildMatchStats(matches,people);
 assert.equal(stats.players.find(p=>p.playerId===blue).winRate,33.3);assert.deepEqual(matches,before);assert.deepEqual(people,peopleBefore);
});
test('champion picks accept partial or empty records and reject unregistered participants and champions',()=>{
 const m=fixture();assert.equal(validateChampionPicks(m,{}),null);assert.equal(validateChampionPicks(m,{[blue]:'Ahri'}),null);
 for(const picks of [[],null,'Ahri',{outsider:'Ahri'},{[blue]:'fake'},{[blue]:null},{[blue]:''}])assert.ok(validateChampionPicks(m,picks));assert.ok(validateChampionPicks({...m,red:[]},{}));
});
test('concurrent champion edits merge disjoint changes and deletion without overwriting other participants',()=>{
 const current={[blue]:'Lux',[red]:'Garen'},base={[blue]:'Ahri',[red]:'Garen'},draft={[blue]:'Ahri'};
 assert.deepEqual(mergeChampionPicks(current,base,draft),{[blue]:'Lux'});
 assert.deepEqual(mergeChampionPicks({[blue]:'Ahri'},{},{[red]:'Garen'}),{[blue]:'Ahri',[red]:'Garen'});
 assert.throws(()=>mergeChampionPicks({[blue]:'Lux'},{[blue]:'Ahri'},{[blue]:'Zed'}),/같은 멤버/);
 assert.deepEqual(mergeChampionPicks({[blue]:'Lux'},{[blue]:'Ahri'},{[blue]:'Lux'}),{[blue]:'Lux'});
});
test('cloud result edits patch only result and actor, leaving match snapshots and champion picks intact',async()=>{
 const store=new CloudStore();store.db={};store.groupId='g';store.user={uid:'u'};store.ref=(...p)=>p.join('/');const changes=[];store.f={runTransaction:async(_,fn)=>fn({get:async()=>({exists:()=>true,data:()=>fixture()}),update:(path,data)=>changes.push({path,data}),set:()=>{}})};
 await store.setMatchResult('m','red');assert.deepEqual(changes,[{path:'groups/g/matches/m',data:{result:'red',updatedBy:'u'}}]);await assert.rejects(()=>store.setMatchResult('m','draw'));
});
test('cloud champion transaction merges live edits, patches no snapshots, and keeps the original group context',async()=>{
 const store=new CloudStore();store.db={};store.groupId='original';store.user={uid:'first'};store.ref=(...p)=>p.join('/');const changes=[];let live=fixture({championPicks:{[blue]:'Ahri'}});
 store.f={runTransaction:async(_,fn)=>fn({get:async()=>{store.groupId='other';store.user={uid:'second'};return {exists:()=>true,data:()=>live};},update:(path,data)=>changes.push({path,data}),set:(path,data)=>changes.push({path,data})})};
 await store.saveMatchChampions('m',{[red]:'Garen'},{});assert.equal(changes[0].path,'groups/original/matches/m');assert.deepEqual(changes[0].data,{championPicks:{[blue]:'Ahri',[red]:'Garen'},updatedBy:'first'});assert.equal(changes[1].data.actorUid,'first');assert.ok(changes[1].path.startsWith('groups/original/activity/'));
});
