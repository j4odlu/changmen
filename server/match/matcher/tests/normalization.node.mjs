import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { runEnvFixtures } from "./helpers/env_loader_fixture.mjs";

test("native Node matcher root shares all exports and public typed consumers without starting IO", () => {
  const source = String.raw`
import assert from 'node:assert/strict';import fs from 'node:fs';import {createRequire} from 'node:module';import {installRootEntryFixture,exerciseRootEntry} from './tests/helpers/root_entry_fixture.mjs';
const h=installRootEntryFixture(),require=createRequire(import.meta.url),esm=await import('@changmen/matcher'),typed=await import('./index.ts'),cjs=require('@changmen/matcher'),directory=require('./');assert.equal(esm,typed);assert.deepEqual(Object.keys(esm),Object.keys(cjs));for(const key of Object.keys(esm)){assert.equal(esm[key],cjs[key]);assert.equal(esm[key],directory[key]);}assert(require.resolve('@changmen/matcher').endsWith('index.ts'));assert(!fs.existsSync(new URL('./index.js',import.meta.url)));await assert.rejects(import('./index.js'),{code:'ERR_MODULE_NOT_FOUND'});assert.throws(()=>require('./index.js'),{code:'MODULE_NOT_FOUND'});for(const suffix of ['js','ts'])await assert.rejects(import('@changmen/matcher/index.'+suffix),{code:'ERR_PACKAGE_PATH_NOT_EXPORTED'});
const result=await exerciseRootEntry(esm);assert.equal(result.exportNames.length,35);assert.equal(result.leafModules.length,14);assert.equal(h.networkAttempts,0);assert.deepEqual(h.boundaryCalls,[]);assert.deepEqual(h.blockedImports,[]);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node standalone UI TS entry preserves real Express static auth JSON and errors on isolated loopback", () => {
  const source = String.raw`
import assert from 'node:assert/strict';import fs from 'node:fs';import net from 'node:net';import {createRequire,registerHooks} from 'node:module';import {createServer,request as httpRequest} from 'node:http';import express from 'express';
process.env.NODE_ENV='test';process.env.MATCHER_SKIP_AUTH='0';const require=createRequire(import.meta.url),h={init:0,ready:0,listens:0,routes:0,network:0,auth:[],resolved:{user:null},permission:true,csrf:true};globalThis.__uiServerReal=h;globalThis.fetch=()=>{h.network++;throw Error('Network forbidden');};const socketConnect=net.Socket.prototype.connect;net.Socket.prototype.connect=function(...args){const options=Array.isArray(args[0])?args[0][0]:args[0];if(options?.host!=='127.0.0.1'||Number(options.port)!==h.localPort){h.network++;throw Error('Non-test network forbidden');}return socketConnect.apply(this,args);};
const data=source=>({url:'data:text/javascript,'+encodeURIComponent(source),shortCircuit:true});registerHooks({resolve(spec,ctx,next){if(spec==='@changmen/db')return data('const h=globalThis.__uiServerReal;export const initDatabaseUrl=async()=>{h.init++;},isMatcherStoreReady=()=>{h.ready++;return true;};');if(spec.endsWith('/config.ts'))return data('export const MATCHER_UI_PORT=4567,isMatcherSkipAuthEnabled=()=>false;');if(spec.endsWith('/lib/env.ts'))return data('export {};');if(spec.endsWith('/api_routes.ts'))return data('export function registerMatcherApiRoutes(app){globalThis.__uiServerReal.routes++;app.get("/api/probe",(req,res)=>res.json({ok:true}));app.post("/api/probe",(req,res)=>res.json({ok:true,body:req.body}));app.get("/api/fail",()=>{throw Error("fixture route failure");});}');if(spec.startsWith('@changmen/db/')||spec.startsWith('@changmen/storage'))throw Error('Real DB/storage forbidden');return next(spec,ctx);}});
express.application.listen=function(port,callback){h.listens++;h.app=this;assert.equal(port,4567);callback();return {};};const runtime=await import('./runtime_ports.ts');runtime.configureMatcherRuntime({auth:{resolveMatcherUser:async req=>{h.auth.push({method:req.method,body:req.body});return h.resolved;},canAccessMatcherUi:()=>h.permission,validSessionCsrf:()=>h.csrf}});
const esm=await import('@changmen/matcher/ui/server.js');assert.equal(esm,await import('./ui/server.ts'));assert.deepEqual(Object.keys(esm),[]);assert.equal(h.init,1);assert.equal(h.ready,2);assert.equal(h.routes,1);assert.equal(h.listens,1);assert(!fs.existsSync(new URL('./ui/server.js',import.meta.url)));await assert.rejects(import('./ui/server.js'),{code:'ERR_MODULE_NOT_FOUND'});await assert.rejects(import('@changmen/matcher/ui/server.ts'),{code:'ERR_PACKAGE_PATH_NOT_EXPORTED'});assert.throws(()=>require('@changmen/matcher/ui/server.js'),{code:'ERR_REQUIRE_ASYNC_MODULE'});
const local=createServer(h.app);await new Promise(resolve=>local.listen(0,'127.0.0.1',resolve));local.unref();h.localPort=local.address().port;
async function request(path,{method='GET',body,rawBody}={}){const input=rawBody??(body===undefined?'':JSON.stringify(body));return new Promise((resolve,reject)=>{const req=httpRequest({hostname:'127.0.0.1',port:h.localPort,path,method,agent:false,headers:input?{'content-type':'application/json','content-length':String(Buffer.byteLength(input))}:{}},res=>{const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('error',reject);res.on('end',()=>resolve({code:res.statusCode,body:Buffer.concat(chunks)}));});req.on('error',reject);req.end(input);});}
let result=await request('/');assert.equal(result.code,200);assert.match(result.body.toString(),/<html/i);assert.equal(h.auth.length,0);result=await request('/assets/venue/dex.webp');assert.equal(result.code,200);assert.deepEqual(result.body,fs.readFileSync(new URL('../../../client/web/public/assets/venue/dex.webp',import.meta.url)));assert.equal(h.auth.length,0);
result=await request('/api/probe');assert.equal(result.code,401);h.resolved={user:{role:'admin'},session:{}};h.permission=false;assert.equal((await request('/api/probe')).code,403);h.permission=true;h.csrf=false;result=await request('/api/probe',{method:'POST',body:{value:7}});assert.equal(result.code,403);assert.equal(JSON.parse(result.body).error,'CSRF_INVALID');assert.deepEqual(h.auth.at(-1).body,{value:7});h.csrf=true;result=await request('/api/probe',{method:'POST',body:{value:8}});assert.equal(result.code,200);assert.deepEqual(JSON.parse(result.body),{ok:true,body:{value:8}});
result=await request('/api/fail');assert.equal(result.code,500);assert.deepEqual(JSON.parse(result.body),{ok:false,error:'fixture route failure'});const authReads=h.auth.length;result=await request('/api/probe',{method:'POST',rawBody:'{'});assert.equal(result.code,500);assert.equal(JSON.parse(result.body).ok,false);assert.equal(h.auth.length,authReads);assert.equal(h.network,0);await new Promise(resolve=>local.close(resolve));runtime.configureMatcherRuntime();
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node public manual link shares typed ESM CJS services and preserves write boundaries", () => {
  const source = String.raw`
import assert from 'node:assert/strict';import fs from 'node:fs';import {createRequire} from 'node:module';import {installManualLinkFixture} from './tests/helpers/manual_link_fixture.mjs';
const h=installManualLinkFixture(),require=createRequire(import.meta.url),typed=await import('./link/index.ts'),esm=await import('@changmen/matcher/link/index.js'),cjs=require('@changmen/matcher/link/index.js');assert.equal(typed,esm);assert.deepEqual(Object.keys(esm),['analyzeSideAlignment','linkPlatformTeams','linkPlatformToClientMatch','linkPlatformToPlatform','previewLinkAlignment','previewLinkPlatformAlignment','previewLinkPlatformTeams','registerTeamPlatformMap','setClientMatchPlatformSideOverride']);for(const key of Object.keys(esm))assert.equal(typed[key],cjs[key]);for(const suffix of ['js','d.ts'])assert(!fs.existsSync(new URL('./link/index.'+suffix,import.meta.url)));await assert.rejects(import('./link/index.js'),{code:'ERR_MODULE_NOT_FOUND'});assert.throws(()=>require('./link/index.js'),{code:'MODULE_NOT_FOUND'});await assert.rejects(import('@changmen/matcher/link/index.ts'),{code:'ERR_PACKAGE_PATH_NOT_EXPORTED'});
const client={platform:'Polymarket',sourceMatchId:'p',clientMatchId:7};let result=await esm.linkPlatformToClientMatch(client);assert.equal(result.reversed,false);assert.equal(result.matchMerge,h.state.merge);assert.deepEqual(h.effects.map(row=>row[0]),['upsertTeamPlatformMaps','upsertTeamPlatformMaps','setPlatformMatchId','patchClientMatchMatchs','setClientMatchPlatformSideOverride','patchCollectorMatchClientIds','invalidateTeamPlugin','resetMatcherUiTeamPlugin','invalidateMatcherRdsSnapshot','matchMergeOnce']);assert.deepEqual(h.effects.at(-1)[1],{afterInFlight:true});
h.reset({failAt:'patchClientMatchMatchs'});await assert.rejects(cjs.linkPlatformToClientMatch(client),error=>error===h.marker);assert.equal(h.effects.at(-1)[0],'setPlatformMatchId');assert(!h.trace.some(row=>row[0]==='matchMergeOnce'));
h.reset();const pair={platform:'Polymarket',sourceMatchId:'p',targetPlatform:'PredictFun',targetMatchId:'f'};assert.equal((await typed.previewLinkPlatformAlignment(pair)).clientMatchIdPending,true);assert.equal(h.effects.length,0);result=await cjs.linkPlatformToPlatform(pair);assert.equal(result.client_match_id,77);assert.equal(h.effects[0][0],'insertClientMatchStub');assert.equal(h.effects.filter(row=>row[0]==='setPlatformMatchId').length,2);
const teams={a:{platform:'PB',platformId:'alpha',platformName:'Alpha',gameCode:'lol'},b:{platform:'OB',platformId:'beta',platformName:'Alpha',gameCode:'lol'}};h.reset({teamMaps:{'PB:alpha@league-of-legends':{gb_team_id:20},'OB:beta':{gb_team_id:10}}});assert.equal((await esm.previewLinkPlatformTeams(teams)).maps_reassigned,4);assert.equal(h.effects.length,0);result=await cjs.linkPlatformTeams(teams);assert.equal(result.gb_team_id,'10');assert.equal(h.effects[0][0],'reassignGbTeamId');assert.equal(h.effects[1][1][0].venue_team_id,'alpha@league-of-legends');
h.reset({teamMap:null});result=await esm.registerTeamPlatformMap({platform:'PB',platformId:'league-of-legends:alpha',platformName:'Alpha',gameCode:'lol'});assert.equal(result.venue_team_id,'league-of-legends:alpha');assert.equal(h.effects[0][1][0].venue_team_id,'alpha@league-of-legends');h.reset();result=await typed.setClientMatchPlatformSideOverride({clientMatchId:7,platform:'Polymarket',reversed:'false'});assert.equal(result.mode,'force_reversed');assert.deepEqual(h.effects.map(row=>row[0]),['setClientMatchPlatformSideOverride']);assert.equal(h.networkAttempts,0);assert.equal(h.realBoundaryImports,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node typed dashboard preserves presentation identity lifecycle and read ordering", () => {
  const source = String.raw`
import assert from 'node:assert/strict';import fs from 'node:fs';import {createRequire} from 'node:module';import {installDashboardFixture} from './tests/helpers/dashboard_fixture.mjs';
const h=installDashboardFixture(),require=createRequire(import.meta.url),esm=await import('./ui/matcher_data.ts'),cjs=require('./ui/matcher_data.ts');assert.deepEqual(Object.keys(esm),['boundClientMatchId','buildRayRiskMatches','clientMatchWithPmStatus','computeRecommendations','dashboardRowsFromSnapshot','fetchMatcherDashboard','fetchMatcherHiddenClientMatches','getMatcherStatus','isPlatformMatchLinkedForRec','summarizeMatcherDashboard']);for(const key of Object.keys(esm))assert.equal(esm[key],cjs[key]);for(const suffix of ['js','d.ts'])assert(!fs.existsSync(new URL('./ui/matcher_data.'+suffix,import.meta.url)));await assert.rejects(import('./ui/matcher_data.js'),{code:'ERR_MODULE_NOT_FOUND'});assert.throws(()=>require('./ui/matcher_data.js'),{code:'MODULE_NOT_FOUND'});
const metadata={marker:true},client={id:7,start_time:h.now/1000,metadata,matchs:{Polymarket:'p'}},normalized=esm.clientMatchWithPmStatus(client);assert.equal(normalized.start_time,h.now);assert.equal(normalized.metadata,metadata);assert.equal(normalized.matchs,client.matchs);assert.equal(client.start_time,h.now/1000);assert.equal(cjs.boundClientMatchId({bound_client_match_id:'',match_id:7}),null);
const rows=[{platform:'PredictFun',source_match_id:'o',source_game_id:'lol',home:'Alpha',away:'Beta',start_time:h.now,metadata},{platform:'Polymarket',source_match_id:'p',source_game_id:'lol',home:'Alpha',away:'Beta',start_time:h.now}];const recommendations=esm.computeRecommendations(rows);assert.equal(recommendations.length,1);assert.equal(recommendations[0].matches[0],rows[0]);assert.equal(recommendations[0].matches[0].metadata,metadata);assert.equal(esm.computeRecommendations([{...rows[0],ended_client_match_id:9},rows[1]]).length,0);
h.reset({snapshot:{clientRows:[client],matchesRaw:{Polymarket:[{SourceMatchID:'p',SourceGameID:'lol',StartTime:h.now/1000,Home:'Alpha',Away:'Beta'}]}},lifecycle:[],pm:new Map([['p',{status:'running'}]]),count:3});const dashboard=await esm.fetchMatcherDashboard();assert.equal(dashboard.hiddenClientMatchCount,3);assert.equal(dashboard.clientMatches[0].metadata,metadata);assert.equal(dashboard.platforms.Polymarket[0].pm_match_status.kind,'live');assert.equal(dashboard.debug.clientMatches,1);assert.deepEqual(h.trace.map(row=>row[0]),['snapshot','count','lifecycle','rayFilter','pm','maps','enrich','rayIds']);assert.deepEqual(h.trace[3][2],{persist:false});assert.equal(h.trace[3][1][0],client);
h.reset({all:[{id:7,ended_at:1,start_time:h.now/1000,metadata},{id:8,ended_at:2,start_time:h.now+1000},{id:9,start_time:h.now}],venues:[{platform:'OB',source_match_id:2,match_id:'7',start_time:h.now/1000,is_live:'0'}]});const hidden=await cjs.fetchMatcherHiddenClientMatches({startFrom:h.now,startTo:h.now+1000});assert.equal(hidden.hiddenClientMatchCount,2);assert.equal(hidden.hiddenClientMatchFilteredCount,1);assert.equal(hidden.hiddenClientMatches[0].metadata,metadata);assert.equal(hidden.hiddenPlatforms.OB[0].match_id,7);assert.equal(hidden.hiddenPlatforms.OB[0].source_match_id,'2');assert.equal(hidden.hiddenPlatforms.OB[0].is_live,false);assert.deepEqual(h.trace.map(row=>row[0]),['all','venues','maps']);h.reset();await assert.rejects(esm.fetchMatcherHiddenClientMatches({startFrom:h.now}),/无效的开赛日期范围/);assert.equal(h.trace.length,0);
h.reset({lifecycle:null});await assert.rejects(esm.fetchMatcherDashboard(),/无法确认已结束来源/);assert.deepEqual(h.trace.map(row=>row[0]),['snapshot','count','lifecycle','rayFilter']);h.reset({embedded:{running:true,pid:42,intervalMs:1000}});assert.equal((await esm.getMatcherStatus()).pid,42);assert.equal(h.networkAttempts,0);assert.equal(h.realBoundaryImports,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node typed matcher routes preserve real Express dispatch auth and business port ordering", () => {
  const source = String.raw`
import assert from 'node:assert/strict';import fs from 'node:fs';import {createRequire} from 'node:module';import {IncomingMessage,ServerResponse} from 'node:http';import {Duplex} from 'node:stream';import {installApiRoutesFixture} from './tests/helpers/api_routes_fixture.mjs';
process.env.NODE_ENV='test';process.env.MATCHER_SKIP_AUTH='0';const h=installApiRoutesFixture(),require=createRequire(import.meta.url),routes=await import('./ui/api_routes.ts');assert.deepEqual(Object.keys(routes),['registerMatcherApiRoutes']);assert.equal(routes.registerMatcherApiRoutes,require('./ui/api_routes.ts').registerMatcherApiRoutes);assert(!fs.existsSync(new URL('./ui/api_routes.js',import.meta.url)));assert(!fs.existsSync(new URL('./ui/api_routes.d.ts',import.meta.url)));await assert.rejects(import('./ui/api_routes.js'),{code:'ERR_MODULE_NOT_FOUND'});assert.throws(()=>require('./ui/api_routes.js'),{code:'MODULE_NOT_FOUND'});
const runtime=await import('./runtime_ports.ts'),identity={resolved:{user:null},permission:true,csrf:true};runtime.configureMatcherRuntime({auth:{resolveMatcherUser:async()=>identity.resolved,canAccessMatcherUi:()=>identity.permission,validSessionCsrf:()=>identity.csrf}});h.state.results.ready=true;const {createMatcherApiApp}=await import('./ui/create_matcher_api_app.ts'),app=createMatcherApiApp();
async function request(path,{method='GET',body}={}){const chunks=[],socket=new Duplex({read(){},write(chunk,encoding,done){chunks.push(Buffer.from(chunk));done();}}),req=new IncomingMessage(socket);req.httpVersionMajor=1;req.httpVersionMinor=1;req.httpVersion='1.1';req.method=method;req.url=path;req.complete=true;const input=body===undefined?'':JSON.stringify(body);req.headers=input?{'content-type':'application/json','content-length':String(Buffer.byteLength(input))}:{};const res=new ServerResponse(req);res.sendDate=false;res.assignSocket(socket);const done=new Promise((resolve,reject)=>{res.on('finish',resolve);res.on('error',reject);app(req,res,error=>{if(error)reject(error);else{res.statusCode=404;res.end('Not found');}});});req.push(input||null);if(input)req.push(null);await done;const wire=Buffer.concat(chunks).toString(),payload=wire.slice(wire.indexOf('\r\n\r\n')+4);socket.destroy();return {code:res.statusCode,body:JSON.parse(payload)};}
let result=await request('/api/link-preview?platform=OB');assert.equal(result.code,401);assert(!h.trace.some(row=>row[0]==='previewLink'));identity.resolved={user:{role:'admin'},session:{}};
result=await request('/api/link-preview?platform=OB&platform=PB&sourceMatchId=o&clientMatchId=42');assert.equal(result.code,200);assert.deepEqual(h.trace.find(row=>row[0]==='previewLink')[1],{platform:['OB','PB'],sourceMatchId:'o',clientMatchId:'42'});
result=await request('/api/link-match',{method:'POST',body:{platform:'OB',sourceMatchId:'o',clientMatchId:'42',reversed:'false'}});assert.equal(result.code,200);assert.equal(h.trace.find(row=>row[0]==='linkMatch')[1].reversed,undefined);
identity.csrf=false;const links=h.trace.filter(row=>row[0]==='linkMatch').length;result=await request('/api/link-match',{method:'POST',body:{platform:'OB'}});assert.equal(result.code,403);assert.equal(result.body.error,'CSRF_INVALID');assert.equal(h.trace.filter(row=>row[0]==='linkMatch').length,links);identity.csrf=true;
h.state.failAt='registerTeam';h.state.throwValue={code:'already_registered',message:'exists'};result=await request('/api/register-team-map',{method:'POST',body:{platform:'OB'}});assert.equal(result.code,409);assert.deepEqual(result.body,{ok:false,error:'exists',code:'already_registered'});assert(h.trace.some(row=>row[0]==='logWarn'));h.state.failAt=null;
h.trace=[];result=await request('/api/client-match/42/reverse',{method:'POST',body:{platform:'OB',reversed:'false'}});assert.equal(result.code,200);assert.deepEqual(h.trace.map(row=>row[0]),['reverse','invalidate','merge','logOk']);assert.deepEqual(h.trace[0][1],{clientMatchId:'42',platform:'OB',reversed:true});assert.deepEqual(h.trace[2][1],{afterInFlight:true});
h.state.production=true;result=await request('/api/matcher/stop',{method:'POST'});assert.equal(result.code,403);assert(!h.trace.some(row=>row[0]==='stop'));h.state.production=false;
for(const path of ['/api/match-merge','/api/rebuild']){result=await request(path,{method:'POST'});assert.equal(result.code,200);assert.equal(result.body.matchMerge.matchCount,7);assert.equal(h.trace.filter(row=>row[0]==='logOk').at(-1)[1],path);}
h.state.results.debugRows=[{platform:'OB',home:'a'},{platform:'OB',home:'b'},{platform:'OB',home:'c'}];result=await request('/api/debug');assert.equal(result.code,200);assert.equal(result.body.rds.total,3);assert.equal(result.body.rds.byPlatform.OB.count,3);assert.deepEqual(result.body.rds.byPlatform.OB.sample.map(row=>row.home),['a','b']);runtime.configureMatcherRuntime();assert.equal(h.networkAttempts,0);assert.equal(h.realBoundaryImports,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node public matcher access adapter shares typed exports and injected unified-auth decisions", () => {
  const source = String.raw`
import assert from 'node:assert/strict';import fs from 'node:fs';import {createRequire} from 'node:module';import {installMatcherAccessFixture} from './tests/helpers/matcher_access_fixture.mjs';
const h=await installMatcherAccessFixture(),require=createRequire(import.meta.url),typed=await import('./ui/matcher_auth.ts'),esm=await import('@changmen/matcher/ui/matcher_auth.js'),cjs=require('@changmen/matcher/ui/matcher_auth.js');assert.equal(typed,esm);assert.deepEqual(Object.keys(esm).sort(),['canAccessMatcherUi','createMatcherAuthMiddleware','getRequestToken','isMatcherAuthBypassed','isMatcherAuthed','resolveMatcherUser']);for(const key of Object.keys(typed))assert.equal(typed[key],cjs[key]);assert(!fs.existsSync(new URL('./ui/matcher_auth.js',import.meta.url)));assert(!fs.existsSync(new URL('./ui/matcher_auth.d.ts',import.meta.url)));await assert.rejects(import('./ui/matcher_auth.js'),{code:'ERR_MODULE_NOT_FOUND'});assert.throws(()=>require('./ui/matcher_auth.js'),{code:'MODULE_NOT_FOUND'});await assert.rejects(import('@changmen/matcher/ui/matcher_auth.ts'),{code:'ERR_PACKAGE_PATH_NOT_EXPORTED'});
assert.equal(cjs.getRequestToken({headers:{cookie:'app_token=legacy%20value'}}),'legacy value');h.reset({nodeEnv:'production',skip:'1',noHost:true});assert.equal(typed.isMatcherAuthBypassed(),false);await assert.rejects(typed.resolveMatcherUser(h.request()),/not configured/);const first=h.response();await cjs.createMatcherAuthMiddleware()(h.request(),first,h.next);assert(h.trace.some(row=>row[0]==='status'&&row[1]===500));
h.reset({resolved:{user:{role:'admin'},session:{}},csrf:false});const req=h.request(),res=h.response();await esm.createMatcherAuthMiddleware()(req,res,h.next);assert(h.trace.some(row=>row[0]==='json'&&row[1].error==='CSRF_INVALID'));assert(!h.trace.some(row=>row[0]==='next'));assert.equal(h.trace.find(row=>row[0]==='csrf')[1],req);
h.reset({resolved:{user:{role:'admin'},session:{}},csrf:true});await typed.createMatcherAuthMiddleware()(h.request(),h.response(),h.next);assert(h.trace.some(row=>row[0]==='next'));assert.equal(await cjs.isMatcherAuthed(h.request()),true);
h.reset({nodeEnv:'test',skip:'1',noHost:true});assert.equal(await cjs.isMatcherAuthed(h.request()),true);assert(!h.trace.some(row=>row[0]==='resolve'));assert.equal(h.networkAttempts,0);assert.equal(h.realBoundaryImports,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node typed API app preserves real Express JSON auth and CSRF ordering without sockets", () => {
  const source = String.raw`
import assert from 'node:assert/strict';import fs from 'node:fs';import net from 'node:net';import {createRequire,registerHooks} from 'node:module';import {IncomingMessage,ServerResponse} from 'node:http';import {Duplex} from 'node:stream';
process.env.MATCHER_SKIP_AUTH='0';process.env.NODE_ENV='test';let networkAttempts=0,readyReads=0;const state={resolved:{user:null},permitted:true,csrf:false,authCalls:[],csrfCalls:[]};const blocked=()=>{networkAttempts++;throw Error('Network forbidden');};globalThis.fetch=blocked;net.Socket.prototype.connect=blocked;
globalThis.__apiAppNative={ready(){readyReads++;return true;}};const data=source=>({url:'data:text/javascript,'+encodeURIComponent(source),shortCircuit:true});
registerHooks({resolve(spec,ctx,next){if(spec==='@changmen/db')return data('export const DEFAULT_CLIENT_MATCH_ARCHIVE_INTERVAL_MS=3600000;export const isMatcherStoreReady=()=>globalThis.__apiAppNative.ready();');if(spec.endsWith('/env.ts'))return data('export {};');if((spec.endsWith('/api_routes.js') || spec.endsWith('/api_routes.ts')))return data('export function registerMatcherApiRoutes(app){app.post("/api/probe",(req,res)=>res.json({ok:true,body:req.body}));app.get("/api/fail",()=>{throw Error("route failure");});}');if(spec.startsWith('@changmen/db/')||spec.startsWith('@changmen/storage'))throw Error('Real DB/storage forbidden');return next(spec,ctx);}});
const runtime=await import('./runtime_ports.ts');runtime.configureMatcherRuntime({auth:{resolveMatcherUser:async req=>{state.authCalls.push({method:req.method,body:req.body});return state.resolved;},canAccessMatcherUi:()=>state.permitted,validSessionCsrf:(req,session)=>{state.csrfCalls.push([req,session]);return state.csrf;}}});
const require=createRequire(import.meta.url),esm=await import('./ui/create_matcher_api_app.ts'),cjs=require('./ui/create_matcher_api_app.ts');assert.deepEqual(Object.keys(esm),['createMatcherApiApp']);assert.equal(esm.createMatcherApiApp,cjs.createMatcherApiApp);const app=esm.createMatcherApiApp();assert.equal(cjs.createMatcherApiApp(),app);assert.equal(readyReads,2);assert(!fs.existsSync(new URL('./ui/create_matcher_api_app.js',import.meta.url)));assert(!fs.existsSync(new URL('./ui/create_matcher_api_app.d.ts',import.meta.url)));await assert.rejects(import('./ui/create_matcher_api_app.js'),{code:'ERR_MODULE_NOT_FOUND'});assert.throws(()=>require('./ui/create_matcher_api_app.js'),{code:'MODULE_NOT_FOUND'});
async function request(path,{method='GET',body,raw,headers={}}={}){const chunks=[],socket=new Duplex({read(){},write(chunk,encoding,done){chunks.push(Buffer.from(chunk));done();}}),req=new IncomingMessage(socket);req.httpVersionMajor=1;req.httpVersionMinor=1;req.httpVersion='1.1';req.method=method;req.url=path;req.complete=true;const input=raw??(body===undefined?'':JSON.stringify(body));req.headers={...headers,...(input?{'content-type':'application/json','content-length':String(Buffer.byteLength(input))}:{})};const res=new ServerResponse(req);res.sendDate=false;res.assignSocket(socket);const completed=new Promise((resolve,reject)=>{res.on('finish',resolve);res.on('error',reject);app(req,res,error=>{if(error)reject(error);else{res.statusCode=404;res.end('Not found');}});});req.push(input||null);if(input)req.push(null);await completed;const wire=Buffer.concat(chunks).toString(),payload=wire.slice(wire.indexOf('\r\n\r\n')+4);socket.destroy();return {code:res.statusCode,body:JSON.parse(payload),wire};}
let result=await request('/api/debug');assert.equal(result.code,401);assert.deepEqual(result.body,{ok:false,error:'unauthorized',login:'/login'});
state.resolved={user:{role:'user'}};state.permitted=false;result=await request('/api/debug');assert.equal(result.code,403);assert.equal(result.body.error,'forbidden');
state.resolved={user:null,temporary:true};result=await request('/api/debug');assert.equal(result.code,503);assert.equal(result.body.error,'temporary_unavailable');
const session={id:'s'};state.resolved={user:{role:'admin'},session};state.permitted=true;result=await request('/api/probe',{method:'POST',body:{keep:7}});assert.equal(result.code,403);assert.equal(result.body.error,'CSRF_INVALID');assert.deepEqual(state.authCalls.at(-1).body,{keep:7});assert.equal(state.csrfCalls.at(-1)[1],session);
state.csrf=true;result=await request('/api/probe',{method:'POST',body:{keep:8}});assert.equal(result.code,200);assert.deepEqual(result.body,{ok:true,body:{keep:8}});
result=await request('/api/fail');assert.equal(result.code,500);assert.deepEqual(result.body,{ok:false,error:'route failure'});
const count=state.authCalls.length;result=await request('/api/probe',{method:'POST',raw:'{bad-json'});assert.equal(result.code,500);assert.equal(result.body.ok,false);assert.equal(state.authCalls.length,count);assert.equal(esm.createMatcherApiApp(),app);assert.equal(readyReads,2);runtime.configureMatcherRuntime();assert.equal(networkAttempts,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node public HTTP bridge shares ESM/CJS exports and completes real responses without sockets", () => {
  const source = `
import assert from 'node:assert/strict';import fs from 'node:fs';import {createRequire} from 'node:module';import {IncomingMessage,ServerResponse} from 'node:http';import {Duplex} from 'node:stream';import {installHttpBridgeFixture} from './tests/helpers/http_bridge_fixture.mjs';
const h=installHttpBridgeFixture(),require=createRequire(import.meta.url),typed=await import('./ui/http_bridge.ts'),esm=await import('@changmen/matcher/ui/http_bridge.js'),cjs=require('@changmen/matcher/ui/http_bridge.js');assert.equal(esm,typed);assert.deepEqual(Object.keys(typed),['tryHandleMatcherApi']);assert.equal(cjs.tryHandleMatcherApi,typed.tryHandleMatcherApi);assert(!fs.existsSync(new URL('./ui/http_bridge.js',import.meta.url)));await assert.rejects(import('./ui/http_bridge.js'),{code:'ERR_MODULE_NOT_FOUND'});assert.throws(()=>require('./ui/http_bridge.js'),{code:'MODULE_NOT_FOUND'});await assert.rejects(import('@changmen/matcher/ui/http_bridge.ts'),{code:'ERR_PACKAGE_PATH_NOT_EXPORTED'});
function pair(url){const chunks=[],socket=new Duplex({read(){},write(chunk,encoding,done){chunks.push(Buffer.from(chunk));done();}}),req=new IncomingMessage(socket);req.httpVersionMajor=1;req.httpVersionMinor=1;req.httpVersion='1.1';req.method='GET';req.url=url;const res=new ServerResponse(req);res.sendDate=false;res.assignSocket(socket);return {req,res,socket,chunks};}
const skipped=pair('/other');assert.equal(await cjs.tryHandleMatcherApi(skipped.req,skipped.res),false);assert.equal(h.trace.length,0);skipped.socket.destroy();
h.state.app='next';const first=pair('/MATCHER/API/missing?x=1?y=2'),pending=esm.tryHandleMatcherApi(first.req,first.res);assert.equal(first.req.url,'/MATCHER/API/missing?x=1?y=2');assert.equal(await pending,true);assert.equal(first.res.statusCode,404);assert(Buffer.concat(first.chunks).toString().toLowerCase().includes('content-type: text/plain; charset=utf-8'));assert(Buffer.concat(first.chunks).toString().includes('Not found'));first.socket.destroy();
h.state.app='end';const handled=pair('/matcher/api/status'),done=cjs.tryHandleMatcherApi(handled.req,handled.res);assert.equal(await done,true);assert.equal(handled.req.url,'/matcher/api/status');assert(Buffer.concat(handled.chunks).toString().includes('handled'));handled.socket.destroy();
h.state.failAt='create';const failed=pair('/matcher/api/status');assert.equal(await esm.tryHandleMatcherApi(failed.req,failed.res),true);assert.equal(failed.res.statusCode,503);assert.equal(failed.req.url,'/matcher/api/status');assert(Buffer.concat(failed.chunks).toString().includes('HTTP bridge fixture'));failed.socket.destroy();assert.equal(h.networkAttempts,0);assert.equal(h.realBoundaryImports,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node typed merge mode shares cache and uses real pure team mapping without database IO", () => {
  const source = `
import assert from 'node:assert/strict';import fs from 'node:fs';import {createRequire} from 'node:module';import {installMergeModeFixture} from './tests/helpers/merge_mode_fixture.mjs';
const h=await installMergeModeFixture(),require=createRequire(import.meta.url),esm=await import('./ui/merge_mode.ts'),cjs=require('./ui/merge_mode.ts');assert.deepEqual(Object.keys(esm).sort(),['classifyClientMatchMergeMode','enrichClientMatchesMergeMode','getTeamPlugin','resetMatcherUiTeamPlugin']);for(const key of Object.keys(esm))assert.equal(esm[key],cjs[key]);assert(!fs.existsSync(new URL('./ui/merge_mode.js',import.meta.url)));await assert.rejects(import('./ui/merge_mode.js'),{code:'ERR_MODULE_NOT_FOUND'});assert.throws(()=>require('./ui/merge_mode.js'),{code:'MODULE_NOT_FOUND'});
const rows={OB:[{platform:'OB',source_match_id:'o',home:'Alpha',away:'Beta',home_id:'',away_id:'',teams:[{Name:'Alpha',TeamID:'h'},{Name:'Beta',TeamID:'a'}],game:{code:'cs2'}}],PB:[{platform:'PB',source_match_id:'p',home:'Alpha',away:'Beta',home_id:'alpha',away_id:'beta',source_game_id:'dota2',game:{code:'dota2'}}]},cm=Object.freeze({id:7,matchs:{OB:'o',PB:'p'},metadata:{keep:true},merge_mode:'old'}),maps={'OB:h':{gb_team_id:1},'OB:a':{gb_team_id:2},'PB:alpha@dota-2':{gb_team_id:1},'PB:beta@dota-2':{gb_team_id:2}};
assert.deepEqual(cjs.classifyClientMatchMergeMode(cm,rows,maps),{mode:'id',label:'平台 ID',platforms:2,refPlat:'OB'});delete maps['PB:beta@dota-2'];assert.equal(esm.classifyClientMatchMergeMode(cm,rows,maps).mode,'name');assert.equal(esm.classifyClientMatchMergeMode({...cm,home_gb_team_id:1,away_gb_team_id:2},rows,maps).mode,'id');assert.equal(h.trace.filter(row=>row[0]==='load').length,0);
h.state.pluginMaps={'OB:h':1,'OB:a':2,'PB:alpha@dota-2':1,'PB:beta@dota-2':2};const a=esm.getTeamPlugin(),b=cjs.getTeamPlugin();assert.equal(a,b);assert.equal(await a,h.plugin);assert.equal(esm.classifyClientMatchMergeMode(cm,rows).mode,'name');
// Plugin classification uses row home_id/away_id directly; teams[] fallback belongs to the explicit map/lock ports.
rows.OB[0].home_id='h';rows.OB[0].away_id='a';assert.equal(esm.classifyClientMatchMergeMode(cm,rows).mode,'id');const enriched=await cjs.enrichClientMatchesMergeMode([cm],rows);assert.notEqual(enriched[0],cm);assert.equal(enriched[0].metadata,cm.metadata);assert.equal(enriched[0].merge_mode.mode,'id');assert.equal(cm.merge_mode,'old');assert.equal(h.trace.filter(row=>row[0]==='load').length,1);
cjs.resetMatcherUiTeamPlugin();assert.equal(h.installed,h.plugin);await esm.getTeamPlugin();assert.equal(h.trace.filter(row=>row[0]==='load').length,2);assert.equal(h.networkAttempts,0);assert.equal(h.poolAttempts,0);assert.equal(h.realBoundaryImports,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node typed matcher UI helpers preserve console details and PM status without live IO", () => {
  const source = `
import assert from 'node:assert/strict';import fs from 'node:fs';import net from 'node:net';import {createRequire,registerHooks} from 'node:module';
let networkAttempts=0,externalImports=0;const blocked=()=>{networkAttempts++;throw Error('Network forbidden');};globalThis.fetch=blocked;net.Socket.prototype.connect=blocked;
registerHooks({resolve(spec,ctx,next){if(spec.startsWith('@changmen/')){externalImports++;throw Error('Unexpected runtime dependency');}return next(spec,ctx);}});
const require=createRequire(import.meta.url),logger=await import('./ui/matcher_api_log.ts'),status=await import('./ui/pm_match_status.ts'),cjsLog=require('./ui/matcher_api_log.ts'),cjsStatus=require('./ui/pm_match_status.ts');assert.deepEqual(Object.keys(logger).sort(),['logMatcherApiErr','logMatcherApiOk','logMatcherApiWarn']);assert.deepEqual(Object.keys(status),['formatPmMatchStatus']);for(const key of Object.keys(logger))assert.equal(logger[key],cjsLog[key]);assert.equal(status.formatPmMatchStatus,cjsStatus.formatPmMatchStatus);
for(const name of ['matcher_api_log','pm_match_status']){const old='./ui/'+name+'.js';assert(!fs.existsSync(new URL(old,import.meta.url)));await assert.rejects(import(old),{code:'ERR_MODULE_NOT_FOUND'});assert.throws(()=>require(old),{code:'MODULE_NOT_FOUND'});}
const trace=[];for(const name of ['log','warn','error'])console[name]=(...args)=>trace.push([name,...args]);cjsLog.logMatcherApiOk('/link',Object.freeze({logLines:Object.freeze(['first','second']),matchMerge:Object.freeze({matchCount:0})}));logger.logMatcherApiWarn('/link',{message:' skip '});logger.logMatcherApiErr('/link',null);
assert.deepEqual(trace,[['log','[matcher] /link ok'],['log','[matcher]   first'],['log','[matcher]   second'],['log','[matcher]   matchMerge 完成 · client_matches 0 场'],['warn','[matcher] /link skip'],['warn','[matcher]   skip'],['error','[matcher] /link error']]);
const snapshot=Object.freeze({live:true,period:'2/3',scoreRaw:'8-5|1-0',mapScore:Object.freeze({home:1,away:0}),elapsed:'89'});assert.deepEqual(cjsStatus.formatPmMatchStatus(snapshot),{label:'进行中 · 地图2/3 · 大比分1–0 · 已进行1:29',kind:'live'});assert.equal(status.formatPmMatchStatus({status:'postponed',ended:true}).kind,'postponed');assert.equal(status.formatPmMatchStatus({period:'Q4'}).kind,'unknown');assert.equal(networkAttempts,0);assert.equal(externalImports,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node typed matcher process controls the shared real scheduler without live IO", () => {
  const source = `
import assert from 'node:assert/strict';import fs from 'node:fs';import {createRequire,registerHooks} from 'node:module';import {installMatcherLoopFixture} from './tests/helpers/matcher_loop_fixture.mjs';
const h=installMatcherLoopFixture(),require=createRequire(import.meta.url);h.remote=null;h.cleared=0;
registerHooks({resolve(spec,ctx,next){if(spec.endsWith('/heartbeat.ts'))return {url:'data:text/javascript,'+encodeURIComponent('const h=globalThis.__matcherLoopFixture;export const writeMatcherHeartbeat=(...a)=>h.enter("heartbeat",...a),readMatcherHeartbeat=()=>h.remote,sanitizeMatcherHeartbeat=hb=>hb,isMatcherRunning=hb=>!!hb,clearMatcherHeartbeat=()=>{h.enter("clearHeartbeat");h.cleared++;h.remote=null;},readComposerHeartbeat=()=>null,sanitizeComposerHeartbeat=()=>null;export const COMPOSER_HEARTBEAT_PATH="unused";'),shortCircuit:true};return next(spec,ctx);}});
const control=await import('./ui/matcher_process.ts'),cjs=require('./ui/matcher_process.ts'),loop=await import('@changmen/matcher/loop.js'),runtime=await import('./runtime_ports.ts');
assert.deepEqual(Object.keys(control).sort(),['getEmbeddedMatcherState','getManagedMatcherPid','isManagedByServer','startMatcherProcess','stopMatcherProcess']);for(const key of Object.keys(control))assert.equal(control[key],cjs[key]);assert(!fs.existsSync(new URL('./ui/matcher_process.js',import.meta.url)));await assert.rejects(import('./ui/matcher_process.js'),{code:'ERR_MODULE_NOT_FOUND'});assert.throws(()=>require('./ui/matcher_process.js'),{code:'MODULE_NOT_FOUND'});
assert.equal(control.isManagedByServer(),false);assert.equal(control.getManagedMatcherPid(),null);assert.equal((await control.startMatcherProcess()).ok,false);assert.equal(h.timers.size,0);runtime.setEmbeddedMatcher(true);h.remote={pid:99};assert.equal((await cjs.startMatcherProcess()).pid,99);assert.equal((await control.stopMatcherProcess()).ok,false);assert.equal(h.cleared,0);
h.remote={pid:'4242'};assert.deepEqual(await cjs.startMatcherProcess(),{ok:true,pid:4242,intervalMs:1000,source:'embedded'});assert.deepEqual(control.getEmbeddedMatcherState(),loop.getMatcherLoopState());assert.equal(control.isManagedByServer(),true);assert.equal(control.getManagedMatcherPid(),4242);assert.equal((await control.startMatcherProcess()).warning,'匹配循环已在运行');assert.equal(h.timers.size,1);
const release=h.hold('merge');h.fire();await h.drain();const before=h.trace.filter(row=>row[0]==='heartbeat').length;assert.deepEqual(await cjs.stopMatcherProcess(),{ok:true,stopped:true,pid:4242,source:'embedded'});assert.equal(h.cleared,1);assert.equal(h.timers.size,0);release();await h.drain();assert.equal(h.trace.filter(row=>row[0]==='heartbeat').length,before+1);assert.equal(loop.getMatcherLoopState().running,false);assert.equal(control.getManagedMatcherPid(),null);assert.equal((await control.stopMatcherProcess()).ok,false);assert.equal(h.cleared,1);
assert.equal((await control.startMatcherProcess()).ok,true);assert.equal(cjs.isManagedByServer(),true);await cjs.stopMatcherProcess();assert.equal(h.cleared,2);assert.equal(h.trace.filter(row=>row[0]==='archive').length,1);assert.equal(h.networkAttempts,0);assert.equal(h.realBoundaryImports,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node public matcher loop shares typed ESM/CJS lifecycle without live IO", () => {
  const source = `
import assert from 'node:assert/strict';import fs from 'node:fs';import {createRequire} from 'node:module';import {installMatcherLoopFixture} from './tests/helpers/matcher_loop_fixture.mjs';
const h=installMatcherLoopFixture(),require=createRequire(import.meta.url),typed=await import('./loop.ts'),esm=await import('@changmen/matcher/loop.js'),cjs=require('@changmen/matcher/loop.js');
assert.equal(typed,esm);assert.deepEqual(Object.keys(typed).sort(),['getMatcherLoopState','runMatcherOnce','startMatcherLoop','stopMatcherLoop']);for(const key of Object.keys(typed))assert.equal(typed[key],cjs[key]);
assert(!fs.existsSync(new URL('./loop.js',import.meta.url)));await assert.rejects(import('./loop.js'),{code:'ERR_MODULE_NOT_FOUND'});assert.throws(()=>require('./loop.js'),{code:'MODULE_NOT_FOUND'});await assert.rejects(import('@changmen/matcher/loop.ts'),{code:'ERR_PACKAGE_PATH_NOT_EXPORTED'});
assert.deepEqual(esm.getMatcherLoopState(),{running:false,pid:null,intervalMs:1000});assert.equal(await cjs.runMatcherOnce(),h.state.merge);const started=await esm.startMatcherLoop();assert.deepEqual(started,{ok:true,pid:4242,intervalMs:1000});assert.equal(h.timers.size,1);assert.deepEqual(await cjs.startMatcherLoop(),{ok:false,alreadyRunning:true,pid:4242});
h.trace=[];const release=h.hold('merge');h.fire();await h.drain();h.fire();await h.drain();assert.equal(h.trace.filter(row=>row[0]==='merge').length,2);assert.deepEqual(cjs.stopMatcherLoop(),{ok:true,stopped:true,pid:4242});assert.equal(h.timers.size,0);release();await h.drain();assert.equal(h.trace.filter(row=>row[0]==='heartbeat').length,2);assert.equal(esm.getMatcherLoopState().running,false);assert.equal(cjs.stopMatcherLoop().stopped,false);
await esm.startMatcherLoop();assert.equal(cjs.getMatcherLoopState().running,true);assert(!h.trace.some(row=>row[0]==='archive'));esm.stopMatcherLoop();assert.equal(h.networkAttempts,0);assert.equal(h.realBoundaryImports,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node typed composer loop shares ESM/CJS scheduling and CLI startup without live IO", () => {
  const source = `
import assert from 'node:assert/strict';import fs from 'node:fs';import {createRequire} from 'node:module';import {installComposerLoopFixture} from './tests/helpers/composer_loop_fixture.mjs';
const h=installComposerLoopFixture(),require=createRequire(import.meta.url),typed=await import('./compose/loop.ts'),cjs=require('./compose/loop.ts');assert.deepEqual(Object.keys(typed).sort(),['runComposerOnce','startComposerLoop']);assert.equal(cjs.runComposerOnce,typed.runComposerOnce);assert.equal(cjs.startComposerLoop,typed.startComposerLoop);assert.equal(h.timers.size,0);
assert(!fs.existsSync(new URL('./compose/loop.js',import.meta.url)));await assert.rejects(import('./compose/loop.js'),{code:'ERR_MODULE_NOT_FOUND'});assert.throws(()=>require('./compose/loop.js'),{code:'MODULE_NOT_FOUND'});
const first=await cjs.runComposerOnce();assert.equal(first,h.state.compose);assert(!h.trace.some(row=>row[0]==='archive'));const started=await typed.startComposerLoop();assert.equal(started.ok,true);assert.equal(started.intervalMs,1000);assert.equal(h.timers.size,1);assert.deepEqual(await cjs.startComposerLoop(),{ok:false,alreadyRunning:true});
h.trace=[];const release=h.hold('compose'),a=h.fire();await h.drain();const b=h.fire();await h.drain();assert.equal(h.trace.filter(row=>row[0]==='compose').length,1);assert(h.trace.some(row=>row[0]==='console:warn'));release();await Promise.all([a,b]);await h.fire();assert.equal(h.trace.filter(row=>row[0]==='compose').length,2);
assert.equal(h.networkAttempts,0);assert.equal(h.realBoundaryImports,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
  for (const failAt of ["", "console:log"]) {
    const direct = spawnSync(process.execPath, ["--import", "./tests/helpers/composer_loop_preload.mjs", "./compose/loop.ts"], {
      cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
      env: { ...process.env, COMPOSER_LOOP_FIXTURE_FAIL: failAt },
    });
    assert.equal(direct.error, undefined);
    assert.equal(direct.status, 0, direct.stderr);
    const state = JSON.parse(direct.stdout.trim());
    assert.equal(state.networkAttempts, 0); assert.equal(state.realBoundaryImports, 0);
    if (failAt) { assert.equal(state.timers, 0); assert.deepEqual(state.exits, [1]); }
    else { assert.equal(state.timers, 1); assert(state.events.includes("compose")); assert.deepEqual(state.exits, []); }
  }
});

test("native Node public composer shares typed ESM/CJS functions and the full write queue without live IO", () => {
  const source = `
import assert from 'node:assert/strict';import fs from 'node:fs';import net from 'node:net';import {createRequire,registerHooks} from 'node:module';
let trace=[],loadGate,failAt,networkAttempts=0,realBoundaryImports=0,storageReads=0;const marker=Error('composer fixture'),guardUrl=new URL('./lib/write_guard.ts',import.meta.url).href;console.log=()=>{};console.warn=()=>{};console.error=()=>{};
const blocked=()=>{networkAttempts++;throw Error('Network forbidden');};globalThis.fetch=blocked;net.Socket.prototype.connect=blocked;globalThis.__onceForbidStorage=()=>{storageReads++;throw Error('Storage forbidden');};
const active=[{ID:-1,Matchs:{OB:'o',RAY:'r'},Bets:[]}],assigned=[{...active[0],ID:101}],snapshot={matches:{},clientRows:[],alignClientRows:[],bets:{},timers:{}},index=new Map();
globalThis.__onceSmoke=(name,...args)=>{trace.push([name,...args]);if(failAt===name)throw marker;if(name==='load')return (loadGate??Promise.resolve()).then(()=>snapshot);if(name==='cluster')return {list:active,alignStats:{alignedById:0},skippedBindings:0};if(name==='match')return {info:active,projectStats:{locked:1,unlocked:0},mergedDuplicateIds:0,existingIdKeyIndex:index};if(name==='refresh')return active;if(name==='end')return {info:active,endedRows:[],endedCount:0};if(name==='ids')return assigned;if(name==='guard')return {ok:true};if(name==='backfill')return {updated:1,skipped:0,conflicts:0};};
const data=source=>({url:'data:text/javascript,'+encodeURIComponent(source),shortCircuit:true});
registerHooks({resolve(spec,ctx,next){
 if(spec===guardUrl)return next(spec,ctx);
 if(spec==='@changmen/db')return data('export const isMatcherStoreReady=()=>true,getClientMatchIdAdapter=()=>({});');
 if(spec.endsWith('/env_composer.ts'))return data('export {};');
 if(spec.endsWith('/config.ts'))return data('export const isComposerWriteEnabled=()=>false,isComposerForceReanchor=()=>false,isComposerStickyOrientation=()=>false,isComposerPbRotnumCollapse=()=>true;');
 if(spec.endsWith('/heartbeat.ts'))return data('export const writeComposerHeartbeat=(...a)=>globalThis.__onceSmoke("heartbeat",...a),readMatcherHeartbeat=()=>null,sanitizeMatcherHeartbeat=()=>null,isMatcherRunning=()=>false,sanitizeComposerHeartbeat=()=>null;export const COMPOSER_HEARTBEAT_PATH="unused-test-path";');
 if(spec.endsWith('/write_guard.ts'))return data('export {withMatcherWriteLock} from '+JSON.stringify(guardUrl)+';export const assertComposerMayWrite=(...a)=>globalThis.__onceSmoke("guard",...a);');
 if(spec.endsWith('/io/snapshot.ts'))return data('export const loadSnapshot=(...a)=>globalThis.__onceSmoke("load",...a);');
 if(spec.endsWith('/io/write.ts'))return data('export const writeClientMatches=async(...a)=>globalThis.__onceSmoke("write",...a);');
 if(spec.endsWith('/refresh_matches.ts'))return data('export const refreshExistingMatches=(...a)=>globalThis.__onceSmoke("refresh",...a);');
 if(spec.endsWith('/pipeline.ts'))return data('export const composeFromSnapshot=(...a)=>globalThis.__onceSmoke("cluster",...a),runMatchPass=(...a)=>globalThis.__onceSmoke("match",...a),runEndPass=(...a)=>globalThis.__onceSmoke("end",...a),resolveMatchIdsForWrite=async(...a)=>globalThis.__onceSmoke("ids",...a);');
 if(spec.endsWith('/backfill_platform_match_ids.ts'))return data('export const backfillPlatformMatchIdsForIdMerges=async(...a)=>globalThis.__onceSmoke("backfill",...a);');
 if(spec.endsWith('/rds_snapshot_cache.ts'))return data('export const invalidateMatcherRdsSnapshot=(...a)=>globalThis.__onceSmoke("invalidate",...a);');
 if(spec==='@changmen/storage/predictfun_market_index')return data('export const readPredictFunMarketIndex=()=>globalThis.__onceForbidStorage();');
 if(spec.startsWith('@changmen/db/')||spec.startsWith('@changmen/storage')){realBoundaryImports++;throw Error('Real DB/storage forbidden');}return next(spec,ctx);
}});
const require=createRequire(import.meta.url),typed=await import('./compose/compose_once.ts'),names=['composeOnce','resolveComposeEndPatch','shouldAllowEmptyWrite'];assert.deepEqual(Object.keys(typed).sort(),names);for(const spec of ['./compose/compose_once.ts','@changmen/matcher/compose/compose_once.js']){const esm=await import(spec),cjs=require(spec);for(const name of names){assert.equal(esm[name],typed[name]);assert.equal(cjs[name],typed[name]);}}
assert(!fs.existsSync(new URL('./compose/compose_once.js',import.meta.url)));assert(!fs.existsSync(new URL('./compose/compose_once.d.ts',import.meta.url)));await assert.rejects(import('./compose/compose_once.js'),{code:'ERR_MODULE_NOT_FOUND'});assert.throws(()=>require('./compose/compose_once.js'),{code:'MODULE_NOT_FOUND'});
const cjs=require('@changmen/matcher/compose/compose_once.js'),dry=await typed.composeOnce({write:false});assert.equal(dry.info,active);assert.equal(dry.wrote,false);assert.deepEqual(trace.map(row=>row[0]),['load','cluster','match','refresh','end']);
trace=[];const wrote=await cjs.composeOnce({write:true,viaMatcherWriter:true});assert.equal(wrote.info,assigned);assert.equal(wrote.wrote,true);assert.deepEqual(trace.map(row=>row[0]),['load','cluster','match','refresh','end','ids','guard','write','heartbeat','backfill','invalidate']);assert.deepEqual(trace.find(row=>row[0]==='guard')[1],{skipMatcherHeartbeat:true});
trace=[];await assert.rejects(typed.composeOnce({write:true,fromVenuesOnly:true}),/禁止写库/);assert.equal(trace.length,0);
failAt='write';await assert.rejects(cjs.composeOnce({write:true}),value=>value===marker);assert(!trace.some(row=>row[0]==='heartbeat'));failAt=undefined;
trace=[];let release;loadGate=new Promise(resolve=>{release=resolve;});const first=typed.composeOnce({write:true}),second=cjs.composeOnce({write:true}),parallelDry=typed.composeOnce({write:false});for(let i=0;i<16;i++)await Promise.resolve();assert.equal(trace.filter(row=>row[0]==='load').length,2);release();await Promise.all([first,second,parallelDry]);loadGate=null;const events=trace.map(row=>row[0]);assert.equal(events.filter(name=>name==='write').length,2);assert(events.lastIndexOf('load')>events.indexOf('backfill'));
assert.equal(cjs.shouldAllowEmptyWrite({info:[],previousActiveIds:[7]}).ok,false);assert.deepEqual(typed.resolveComposeEndPatch({previousActiveIds:[7],clientRows:[]}),{markEndedIds:[],activeGaps:[7]});assert.equal(networkAttempts,0);assert.equal(realBoundaryImports,0);assert.equal(storageReads,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node typed pipeline shares ESM/CJS functions and preserves real Match End and insert boundaries without live IO", () => {
  const source = `
import assert from 'node:assert/strict';import fs from 'node:fs';import net from 'node:net';import {createRequire,registerHooks} from 'node:module';
let networkAttempts=0,realBoundaryImports=0,storageReads=0;const blocked=()=>{networkAttempts++;throw Error('Network forbidden');};globalThis.fetch=blocked;net.Socket.prototype.connect=blocked;Date.now=()=>1799996400000;console.log=()=>{};console.warn=()=>{};
globalThis.__pipelineSmokeForbidStorage=()=>{storageReads++;throw Error('Storage forbidden');};const data=source=>({url:'data:text/javascript,'+encodeURIComponent(source),shortCircuit:true});
registerHooks({resolve(spec,ctx,next){if(spec==='@changmen/db')return data('export const DEFAULT_CLIENT_MATCH_ARCHIVE_INTERVAL_MS=30000;');if(spec==='@changmen/storage/predictfun_market_index')return data('export const readPredictFunMarketIndex=()=>globalThis.__pipelineSmokeForbidStorage();');if(spec.startsWith('@changmen/db/')||spec.startsWith('@changmen/storage')){realBoundaryImports++;throw Error('Real DB/storage forbidden');}return next(spec,ctx);}});
const require=createRequire(import.meta.url),typed=await import('./compose/pipeline.ts'),cjs=require('./compose/pipeline.ts'),fixture=await import('./tests/fixtures.mjs');fixture.installPlugin();
const names=['composeFromSnapshot','resolveAndProject','resolveMatchIdsForWrite','runEndPass','runMatchPass'];assert.deepEqual(Object.keys(typed).sort(),names);for(const name of names)assert.equal(typed[name],cjs[name]);assert(!fs.existsSync(new URL('./compose/pipeline.js',import.meta.url)));assert(!fs.existsSync(new URL('./compose/pipeline.d.ts',import.meta.url)));await assert.rejects(import('./compose/pipeline.js'),{code:'ERR_MODULE_NOT_FOUND'});assert.throws(()=>require('./compose/pipeline.js'),{code:'MODULE_NOT_FOUND'});
const snapshot={matches:{OB:{ob1:{...fixture.pmOb}},RAY:{ray1:{...fixture.pmRay}}},bets:fixture.makeBets({OB:{0:fixture.rawOb},RAY:{0:fixture.rawRay}}),timers:{},clientRows:[],alignClientRows:[]};
const composed=cjs.composeFromSnapshot(snapshot);assert.equal(composed.list.length,1);const match=typed.runMatchPass(composed.list,snapshot);assert.equal(match.info.length,1);assert.equal(match.preEndedCount,1);assert.equal(match.info[0].HomeGbTeamId,fixture.GB_NIP);assert.equal(match.info[0].AwayGbTeamId,fixture.GB_K27);assert(match.info[0].Bets.some(b=>b.Sources.OB&&b.Sources.RAY));
const end=cjs.runEndPass(match.info,snapshot);assert.equal(end.info[0],match.info[0]);assert.equal(end.endedCount,0);
let inserts=0;const adapter={fetchClientMatchIndex:async()=>[],findClientMatchIdByMergeKey:async()=>null,insertClientMatchStub:async()=>{inserts++;return 101;}};
await assert.rejects(typed.resolveMatchIdsForWrite(match.info,snapshot,{adapter,fromVenuesOnly:true}),/禁止写库/);assert.equal(inserts,0);const empty=[];assert.equal(await cjs.resolveMatchIdsForWrite(empty,snapshot,{adapter,fromVenuesOnly:true}),empty);
const written=await typed.resolveMatchIdsForWrite(end.info,snapshot,{adapter,existingIdKeyIndex:match.existingIdKeyIndex});assert.equal(written[0].ID,101);assert.equal(inserts,1);
const deadSnapshot={...snapshot,clientRows:[{id:101,ended_at:123,matchs:{OB:'ob1',RAY:'ray1'}}]};assert.deepEqual(cjs.composeFromSnapshot(deadSnapshot).list,[]);const dead=cjs.runEndPass(written,deadSnapshot);assert.equal(dead.info.length,0);assert.equal(dead.endedRows[0],written[0]);
assert.equal(networkAttempts,0);assert.equal(realBoundaryImports,0);assert.equal(storageReads,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node typed composer writer shares ESM/CJS functions and preserves commit effect order without live IO", () => {
  const source = `
import assert from 'node:assert/strict';import fs from 'node:fs';import net from 'node:net';import {createRequire,registerHooks} from 'node:module';
let trace=[],captured,patched,networkAttempts=0,realBoundaryImports=0,failAt,release;const marker=Error('writer fixture');console.warn=()=>{};
const blocked=()=>{networkAttempts++;throw Error('Network forbidden');};globalThis.fetch=blocked;net.Socket.prototype.connect=blocked;
globalThis.__writeSmokeDb=async payload=>{trace.push('write');captured=payload;if(failAt==='write')throw marker;await new Promise(resolve=>{release=resolve;});trace.push('commit');};
globalThis.__writeSmokeInvalidate=()=>{trace.push('invalidate');};globalThis.__writeSmokeRisk=rows=>{trace.push('risk');if(failAt==='risk')throw marker;return rows;};
const data=source=>({url:'data:text/javascript,'+encodeURIComponent(source),shortCircuit:true});
registerHooks({resolve(spec,ctx,next){if(spec==='@changmen/db')return data('export const isMatcherStoreReady=()=>true;export const writeClientMatchesAsync=(...a)=>globalThis.__writeSmokeDb(...a);');if(spec==='@changmen/db/client_match_snapshot.js')return data('export const invalidateClientMatchSnapshot=()=>globalThis.__writeSmokeInvalidate();');if(spec.endsWith('/ray_prematch_result_guard.ts'))return data('export const filterRayRiskMatches=(...a)=>globalThis.__writeSmokeRisk(...a);');if(spec.startsWith('@changmen/db/')||spec.startsWith('@changmen/storage')){realBoundaryImports++;throw Error('Real DB/storage forbidden');}return next(spec,ctx);}});
const require=createRequire(import.meta.url),typed=await import('./compose/io/write.ts'),cjs=require('./compose/io/write.ts'),runtime=await import('./runtime_ports.ts');assert.deepEqual(Object.keys(typed),['writeClientMatches']);assert.equal(typed.writeClientMatches,cjs.writeClientMatches);
assert(!fs.existsSync(new URL('./compose/io/write.js',import.meta.url)));await assert.rejects(import('./compose/io/write.js'),{code:'ERR_MODULE_NOT_FOUND'});assert.throws(()=>require('./compose/io/write.js'),{code:'MODULE_NOT_FOUND'});
runtime.configureMatcherRuntime({clientMatchesCommitted:async()=>{trace.push('publish');if(failAt==='publish')throw marker;},patchCollectorMatchClientIds:rows=>{trace.push('patch');patched=rows;return Object.defineProperty({},'then',{get(){throw Error('patch return must not be awaited');}});}});
const input=Object.freeze([{ID:7,Matchs:{RAY:'r'},Bets:[{ID:10}]}]),opts={endedRows:[{ID:8,Matchs:{RAY:'new'}}],markEndedIds:[9,9],existingClientRows:[{id:7,matchs:{OB:'old'}},{id:8,matchs:{OB:'ended'}},{id:9,matchs:{PM:'gap'}}]};
let pending=cjs.writeClientMatches(input,5000,opts);assert.deepEqual(trace,['write']);assert.deepEqual(captured.activeRows[0].matchs,{OB:'old',RAY:'r'});assert.deepEqual(captured.endedRows,[]);assert.deepEqual(captured.markEndedIds,[9,9,8]);release();assert.deepEqual(await pending,{wrote:true,builtAt:5000});assert.deepEqual(trace,['write','commit','invalidate','risk','publish','patch']);assert.equal(patched[0],input[0]);assert.deepEqual(patched.slice(1).map(row=>row.Matchs),[{OB:'ended'},{PM:'gap'},{PM:'gap'}]);
trace=[];failAt='write';await assert.rejects(typed.writeClientMatches(input,5000,opts),value=>value===marker);assert.deepEqual(trace,['write']);
for(const step of ['risk','publish']){trace=[];failAt=step;pending=typed.writeClientMatches(input,5000,opts);release();assert.equal((await pending).wrote,true);assert.equal(trace.at(-1),'patch');}
runtime.configureMatcherRuntime();assert.equal(networkAttempts,0);assert.equal(realBoundaryImports,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node public RAY prematch result guard shares typed ESM/CJS cache and preserves failed-write retry without live IO", () => {
  const source = `
import assert from 'node:assert/strict';import fs from 'node:fs';import net from 'node:net';import {createRequire,registerHooks} from 'node:module';
let saved=[],trace=[],networkAttempts=0,realBoundaryImports=0,failWrite=false;const marker=Error('disk fixture'),now=Date.UTC(2026,9,19,0);
const blocked=()=>{networkAttempts++;throw Error('Network forbidden');};globalThis.fetch=blocked;net.Socket.prototype.connect=blocked;
globalThis.__rayGuardSmokeRead=(name,fallback)=>{assert.equal(name,'ray_match_risks');trace.push(['read',name]);return structuredClone(saved);};
globalThis.__rayGuardSmokeWrite=(name,data)=>{assert.equal(name,'ray_match_risks');trace.push(['write',name,structuredClone(data)]);if(failWrite)throw marker;saved=structuredClone(data);};
const data=source=>({url:'data:text/javascript,'+encodeURIComponent(source),shortCircuit:true});
registerHooks({resolve(spec,ctx,next){if(spec==='@changmen/storage/json_file_store')return data('export const readJsonFile=(...a)=>globalThis.__rayGuardSmokeRead(...a);export const writeJsonFile=(...a)=>globalThis.__rayGuardSmokeWrite(...a);');if(spec.startsWith('@changmen/db')||spec.startsWith('@changmen/storage')){realBoundaryImports++;throw Error('Real DB/storage forbidden');}return next(spec,ctx);}});
const require=createRequire(import.meta.url),typed=await import('./ray_prematch_result_guard.ts'),names=['filterRayRiskMatches','hasRayPrematchAnomaly','observeRayMatchResult','readRayRiskIds'];
assert.deepEqual(Object.keys(typed).sort(),names);for(const spec of ['./ray_prematch_result_guard.ts','@changmen/matcher/ray_match_risk.js']){const esm=await import(spec),cjs=require(spec);for(const name of names){assert.equal(esm[name],typed[name]);assert.equal(cjs[name],typed[name]);}}
assert(!fs.existsSync(new URL('./ray_match_risk.js',import.meta.url)));await assert.rejects(import('./ray_match_risk.js'),{code:'ERR_MODULE_NOT_FOUND'});assert.throws(()=>require('./ray_match_risk.js'),{code:'MODULE_NOT_FOUND'});
const native={id:'910001',round:'bo3',status:1,start_time:'2026-10-19 09:00:00',team:[{pos:1,team_id:'h'},{pos:2,team_id:'a'}],odds:[1,2,3].flatMap(map=>['h','a'].map((team,side)=>({group_name:'获胜者',match_stage:'map'+map,odds_group_id:map,odds_id:team+map,team_id:team,status:map===3?5:1,win:map===3?1-side:-1})))};
assert.equal(typed.hasRayPrematchAnomaly('910001',native,now),true);assert.equal(trace.length,0);const cjs=require('@changmen/matcher/ray_match_risk.js');
failWrite=true;assert.throws(()=>cjs.observeRayMatchResult('910001',native,now),value=>value===marker);const risk={ID:7,Matchs:{RAY:'910001',OB:'o'}};assert.deepEqual(typed.filterRayRiskMatches([risk],{persist:false}),[risk]);
failWrite=false;typed.observeRayMatchResult('910001',native,now);assert.deepEqual(cjs.readRayRiskIds(),['910001']);
const normal=Object.freeze({ID:9,Matchs:Object.freeze({OB:'safe'}),metadata:{tag:1}}),linked={ID:8,Matchs:{OB:'o'}},input=Object.freeze([linked,normal,risk]),out=cjs.filterRayRiskMatches(input);assert.deepEqual(out,[normal]);assert.equal(out[0],normal);assert(saved.includes('match:7'));assert(saved.includes('match:8'));assert(saved.includes('OB:o'));
const writes=trace.filter(row=>row[0]==='write').length;typed.filterRayRiskMatches(input);assert.equal(trace.filter(row=>row[0]==='write').length,writes);
saved=[];assert.deepEqual(cjs.readRayRiskIds(),[]);assert.deepEqual(typed.filterRayRiskMatches([{ID:8}],{persist:false}),[]);assert.equal(input.length,3);
assert.equal(networkAttempts,0);assert.equal(realBoundaryImports,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node typed composer snapshot shares ESM/CJS functions and cache without live IO", () => {
  const source = `
import assert from 'node:assert/strict';import fs from 'node:fs';import net from 'node:net';import {createRequire,registerHooks} from 'node:module';
let networkAttempts=0,realBoundaryImports=0,trace=[],pluginLoads=0;const marker=Error('native snapshot fixture');console.log=()=>{};console.warn=()=>{};
const blocked=()=>{networkAttempts++;throw Error('Network forbidden');};globalThis.fetch=blocked;net.Socket.prototype.connect=blocked;
const row={SourceMatchID:'s',metadata:{tag:1}},rows=[{id:7,ended_at:123,pm_sport:{ended:true}}],bindings=new Map([[7,[{platform:'OB',source_match_id:'s'}]]]);
const values={matches:{OB:[row]},bets:{},timers:{},lifecycle:{rows,version:'all-v1'},bindings,overrides:{7:{OB:'force_reversed'}},revision:'r1',register:{scanned:1,registered:0},sync:{updated:0,skipped:0,conflicts:0},plugin:{tag:1}};let failAt;
globalThis.__composerSmokeRead=async(name,...args)=>{trace.push([name,...args]);if(name==='plugin')pluginLoads++;if(name===failAt)throw marker;return values[name];};
const data=source=>({url:'data:text/javascript,'+encodeURIComponent(source),shortCircuit:true});
registerHooks({resolve(spec,ctx,next){
 if(spec==='@changmen/db')return data('const read=name=>(...args)=>globalThis.__composerSmokeRead(name,...args);export const initLastWrittenIds=read("init"),isMatcherStoreReady=()=>true,fetchPlatformMatches=read("matches"),fetchPlatformBets=read("bets"),fetchLiveTimers=read("timers"),fetchClientMatchesAll=read("lifecycle"),fetchAllPlatformMatchBindings=read("bindings"),fetchClientMatchPlatformOverrides=read("overrides"),fetchTeamMapsRevision=read("revision"),syncCanonicalTeamNamesFromOb=read("sync");');
 if(spec==='@changmen/team-resolver/team_db')return data('export const loadAndCreatePlugin=()=>globalThis.__composerSmokeRead("plugin");');
 if(spec==='@changmen/match-identity/teams/team_key.js')return data('export const setTeamPlugin=plugin=>globalThis.__composerSmokeInstall(plugin);');
 if(spec.endsWith('/auto_register_teams.ts'))return data('export const autoRegisterTeams=(...args)=>globalThis.__composerSmokeRead("register",...args);');
 if(spec.startsWith('@changmen/db/')||spec.startsWith('@changmen/storage')){realBoundaryImports++;throw Error('Real DB/storage forbidden');}return next(spec,ctx);
}});
globalThis.__composerSmokeInstall=plugin=>trace.push(['install',plugin]);
const require=createRequire(import.meta.url),typed=await import('./compose/io/snapshot.ts'),cjs=require('./compose/io/snapshot.ts');
const exports=['ensureTeamPlugin','loadSnapshot','normalizeMatchesShape','resetTeamPluginCache'];assert.deepEqual(Object.keys(typed).sort(),exports);for(const name of exports)assert.equal(typed[name],cjs[name]);
assert(!fs.existsSync(new URL('./compose/io/snapshot.js',import.meta.url)));await assert.rejects(import('./compose/io/snapshot.js'),{code:'ERR_MODULE_NOT_FOUND'});assert.throws(()=>require('./compose/io/snapshot.js'),{code:'MODULE_NOT_FOUND'});
const out=await cjs.loadSnapshot({registerTeams:false});assert.equal(out.clientRows,rows);assert.equal(out.alignClientRows,rows);assert.equal(out.matchesRaw,values.matches);assert.equal(out.matches.OB.s,row);assert.equal(out.platformBindingsByClientId,bindings);assert.equal(out.clientMatchSnapshotVersion,'all-v1');assert.equal(out.clientMatchSnapshotScope,'all');assert.deepEqual([row.ClientMatchId,row.client_match_id,row.match_id],[7,7,7]);
assert.deepEqual(trace.filter(call=>['matches','bets','timers','lifecycle'].includes(call[0])),[['matches',{strict:true}],['bets',{strict:true}],['timers',{strict:true}],['lifecycle',{snapshot:true}]]);
await typed.ensureTeamPlugin();assert.equal(pluginLoads,1);values.revision='r2';await cjs.ensureTeamPlugin();assert.equal(pluginLoads,2);typed.resetTeamPluginCache();await cjs.ensureTeamPlugin();assert.equal(pluginLoads,3);
values.register.registered=1;await typed.loadSnapshot();assert.equal(pluginLoads,4);assert(trace.some(call=>call[0]==='register'&&call[1]===values.matches));
failAt='bets';await assert.rejects(cjs.loadSnapshot(),value=>value===marker);failAt=undefined;const last={SourceMatchID:0,tag:2};assert.equal(typed.normalizeMatchesShape({OB:[null,{SourceMatchID:0},last]}).OB['0'],last);
assert.equal(networkAttempts,0);assert.equal(realBoundaryImports,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node typed venue-only snapshot shares ESM/CJS functions and preserves shallow isolation without IO", () => {
  const source = `
import assert from 'node:assert/strict';import fs from 'node:fs';import net from 'node:net';import {createRequire,registerHooks} from 'node:module';
let networkAttempts=0,databaseImports=0,storageImports=0;const blocked=()=>{networkAttempts++;throw Error('Network forbidden');};globalThis.fetch=blocked;net.Socket.prototype.connect=blocked;
registerHooks({resolve(spec,ctx,next){if(spec==='@changmen/db'||spec.startsWith('@changmen/db/')){databaseImports++;throw Error('DB forbidden');}if(spec.startsWith('@changmen/storage')){storageImports++;throw Error('Storage forbidden');}return next(spec,ctx);}});
const require=createRequire(import.meta.url),typed=await import('./compose/io/venues_only.ts'),cjs=require('./compose/io/venues_only.ts');assert.deepEqual(Object.keys(typed),['snapshotFromVenuesOnly']);assert.equal(typed.snapshotFromVenuesOnly,cjs.snapshotFromVenuesOnly);
assert(!fs.existsSync(new URL('./compose/io/venues_only.js',import.meta.url)));await assert.rejects(import('./compose/io/venues_only.js'),{code:'ERR_MODULE_NOT_FOUND'});assert.throws(()=>require('./compose/io/venues_only.js'),{code:'MODULE_NOT_FOUND'});
const metadata={tag:1},row={SourceMatchID:'s',ClientMatchId:0,client_match_id:false,match_id:7,metadata},raw={raw:true},bets={odds:[1.8]},timers={},input={matches:{OB:{s:row,again:row}},matchesRaw:raw,bets,timers,clientRows:[{id:7}],alignClientRows:[{id:7}],platformBindingsByClientId:new Map([[7,[]]]),platformOverrides:{7:{}},_fromVenuesOnly:false};
const out=cjs.snapshotFromVenuesOnly(input);assert.notEqual(out.matches,input.matches);assert.notEqual(out.matches.OB.s,row);assert.notEqual(out.matches.OB.s,out.matches.OB.again);assert.equal(out.matches.OB.s.metadata,metadata);assert.equal(out.matchesRaw,raw);assert.equal(out.bets,bets);assert.equal(out.timers,timers);
for(const key of ['ClientMatchId','client_match_id','match_id']){assert(!Object.hasOwn(out.matches.OB.s,key));assert(Object.hasOwn(row,key));}
assert.deepEqual(out.clientRows,[]);assert.deepEqual(out.alignClientRows,[]);assert.equal(out.platformBindingsByClientId,null);assert.deepEqual(out.platformOverrides,{});assert.equal(out._fromVenuesOnly,true);assert.equal(input.clientRows.length,1);
const second=typed.snapshotFromVenuesOnly(input);assert.notEqual(second.clientRows,out.clientRows);assert.notEqual(second.platformOverrides,out.platformOverrides);
const malformed=typed.snapshotFromVenuesOnly({matches:{OB:[null,false,{SourceMatchID:'s',ClientMatchId:7}],skip:'text'}});assert.deepEqual(malformed.matches,{OB:{2:{SourceMatchID:'s'}}});
const empty=cjs.snapshotFromVenuesOnly({});assert(Object.hasOwn(empty,'matchesRaw'));assert.equal(empty.matchesRaw,undefined);assert.throws(()=>typed.snapshotFromVenuesOnly(null),TypeError);
assert.equal(networkAttempts,0);assert.equal(databaseImports,0);assert.equal(storageImports,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node typed clustering shares ESM/CJS functions and preserves seed and binding rules without live IO", () => {
  const source = `
import assert from 'node:assert/strict';import fs from 'node:fs';import net from 'node:net';import {createRequire,registerHooks} from 'node:module';
let networkAttempts=0,storageReads=0;const blocked=()=>{networkAttempts++;throw Error('Network forbidden');};globalThis.fetch=blocked;net.Socket.prototype.connect=blocked;console.log=()=>{};console.warn=()=>{};
globalThis.__clusterSmokeForbidStorage=()=>{storageReads++;throw Error('Storage read forbidden');};
const data=source=>({url:'data:text/javascript,'+encodeURIComponent(source),shortCircuit:true});
registerHooks({resolve(spec,ctx,next){if(spec==='@changmen/db')return data('export const DEFAULT_CLIENT_MATCH_ARCHIVE_INTERVAL_MS=30000;');if(spec==='@changmen/storage/predictfun_market_index')return data('export const readPredictFunMarketIndex=()=>globalThis.__clusterSmokeForbidStorage();');if(spec.startsWith('@changmen/db/')||spec.startsWith('@changmen/storage'))throw Error('Real DB/storage forbidden');return next(spec,ctx);}});
const require=createRequire(import.meta.url),typed=await import('./compose/cluster/merge_clusters.ts'),cjs=require('./compose/cluster/merge_clusters.ts'),identity=await import('@changmen/match-identity');
const names=['MIN_PLATFORMS','applyPlatformBindings','bindingCompatibleWithRow','clusterByGbThenName'];assert.deepEqual(Object.keys(typed).sort(),names);for(const name of names)assert.equal(typed[name],cjs[name]);
assert(!fs.existsSync(new URL('./compose/cluster/merge_clusters.js',import.meta.url)));await assert.rejects(import('./compose/cluster/merge_clusters.js'),{code:'ERR_MODULE_NOT_FOUND'});assert.throws(()=>require('./compose/cluster/merge_clusters.js'),{code:'MODULE_NOT_FOUND'});
const T=1800000000000,games={OB:'257578064923863',RAY:'140',PB:'cs2'},pm=(platform,id,extra={})=>({SourceMatchID:id,SourceGameID:games[platform],Home:'Alpha',Away:'Beta',HomeID:'h',AwayID:'a',StartTime:T,BO:3,...extra});
identity.setTeamPlugin({lookupById:(_platform,id)=>({h:'1',a:'2','h@cs2':'1','a@cs2':'2'})[id]});
const raw={OB:{o:pm('OB','o')},RAY:{r:pm('RAY','r')}},before=structuredClone(raw);assert.equal(typed.MIN_PLATFORMS,2);
const [cluster]=typed.clusterByGbThenName(raw);assert.equal(cluster._clusterBasis,'id');assert.deepEqual(cluster.Matchs,{OB:'o',RAY:'r'});assert.equal(cluster.BO,3);assert.deepEqual(raw,before);
const [seed]=cjs.clusterByGbThenName(raw,[{id:7,merge_key:'first',matchs:{OB:'o',RAY:'r'}},{id:8,merge_key:'second',matchs:{OB:'o',RAY:'r'}}]);assert.equal(seed.ID,7);assert.equal(seed.MergeKey,'first');
const [zero]=typed.clusterByGbThenName(raw,[{id:0,matchs:{}}]);assert.equal(zero._clusterBasis,'seed');assert.equal(zero.ID,undefined);
const item={ID:7,Matchs:{OB:'o'}},list=[item],bound=cjs.applyPlatformBindings(list,new Map([[7,[{platform:'RAY',source_match_id:'r'}]]]),raw);assert.notEqual(bound.list,list);assert.equal(bound.list[0],item);assert.equal(item.Matchs.RAY,'r');assert.equal(typed.applyPlatformBindings(list,new Map()).list,list);
const missing=[{platform:'OB',source_match_id:'missing'},{platform:'RAY',source_match_id:'r'}];assert.equal(typed.applyPlatformBindings([],new Map([[7,missing]]),raw).list.length,1);assert.equal(typed.applyPlatformBindings([],new Map([[7,[...missing].reverse()]]),raw).skippedBindings,1);
raw.PB={live:pm('PB','live',{RotNum:'rot',IsLive:1}),pre:pm('PB','pre',{RotNum:'rot'})};const bindings=new Map([[7,[{platform:'PB',source_match_id:'live'},{platform:'PB',source_match_id:'pre'}]]]),bets={'PB:live':[{Map:0}],'PB:pre':[{Map:2}]};
for(const enabled of [true,false]){const result=cjs.applyPlatformBindings([{ID:7,Matchs:{OB:'o',PB:'pre'}}],bindings,raw,{pbRotnumCollapse:enabled,bets});assert.equal(result.list[0].Matchs.PB,enabled?'live':'pre');}
const frozen={ID:7,Matchs:Object.freeze({OB:'o'})};assert.throws(()=>typed.applyPlatformBindings([frozen],new Map([[7,[{platform:'RAY',source_match_id:'r'}]]]),raw),TypeError);identity.setTeamPlugin(null);assert.equal(networkAttempts,0);assert.equal(storageReads,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node typed name reconciliation shares ESM/CJS rules and preserves ambiguity and union order without IO", () => {
  const source = `
import assert from 'node:assert/strict';import fs from 'node:fs';import net from 'node:net';import {createRequire,registerHooks} from 'node:module';
let networkAttempts=0,databaseImports=0;const blocked=()=>{networkAttempts++;throw Error('Network forbidden');};globalThis.fetch=blocked;net.Socket.prototype.connect=blocked;
registerHooks({resolve(spec,ctx,next){if(spec==='@changmen/db'||spec.startsWith('@changmen/db/')){databaseImports++;throw Error('DB forbidden');}if(spec.startsWith('@changmen/storage'))throw Error('Storage forbidden');return next(spec,ctx);}});
const require=createRequire(import.meta.url),typed=await import('./compose/cluster/reconcile_by_name.ts'),cjs=require('./compose/cluster/reconcile_by_name.ts'),identity=await import('@changmen/match-identity');
const names=['AMBIGUOUS_ATTACH_GAP_MS','attachOrphans','mergeClustersByName','reconcileClustersByName'];assert.deepEqual(Object.keys(typed).sort(),names);for(const name of names)assert.equal(typed[name],cjs[name]);
assert(!fs.existsSync(new URL('./compose/cluster/reconcile_by_name.js',import.meta.url)));await assert.rejects(import('./compose/cluster/reconcile_by_name.js'),{code:'ERR_MODULE_NOT_FOUND'});assert.throws(()=>require('./compose/cluster/reconcile_by_name.js'),{code:'MODULE_NOT_FOUND'});
const T=1800000000000,row=extra=>({Matchs:{OB:'o'},Title:'Alpha vs Beta',StartTime:T,GameID:'3',BO:3,MergeKey:'match:name:3:alpha:beta',_clusterBasis:'name',...extra});
const entry=extra=>({platform:'IA',sourceMatchId:'i',rowKey:'IA:i',homeN:'alpha',awayN:'beta',homeName:'Alpha',awayName:'Beta',homeGb:null,awayGb:null,startMs:T,gameCode:'cs2',Game:'CS2',GameID:'3',BO:3,...extra});
const stats=()=>({attached:0,merged:0,skippedConflict:0,skippedAmbiguous:0,skippedBo:0});identity.setTeamPlugin(null);
assert.equal(typed.AMBIGUOUS_ATTACH_GAP_MS,600000);
for(const delta of [599999,600000,600001]){const rows=[row(),row({Matchs:{RAY:'r'},StartTime:T+delta})],s=stats();const remaining=cjs.attachOrphans(rows,[entry()],new Map(),s);assert.equal(s.attached,delta<600000?0:1);assert.equal(remaining.length,delta<600000?1:0);}
const s=stats(),out=typed.mergeClustersByName([row({MergeKey:'match:id:3:1:2'}),row({Matchs:{RAY:'r'},StartTime:T+1000}),row({Matchs:{OB:'other',IA:'i'},StartTime:T+2000})],new Map(),s);assert.equal(out.length,2);assert.deepEqual(out[0].Matchs,{OB:'o',RAY:'r'});assert.equal(s.skippedConflict,2);
const [pb]=cjs.mergeClustersByName([row({Matchs:{PB:'primary'},_pbSiblingSourceMatchIds:['primary','two','three'],_pbRotNum:' r1 '}),row({Matchs:{IA:'i'},_pbSiblingSourceMatchIds:['four'],_pbRotNum:'r2'})],new Map(),stats());assert.deepEqual(pb._pbSiblingSourceMatchIds,['two','three','four']);assert.equal(pb._pbRotNum,'r1');
const nested={tag:'same'},original=row({nested});const result=typed.reconcileClustersByName([original],[]);assert.notEqual(result.list[0],original);assert.notEqual(result.list[0].Matchs,original.Matchs);assert.equal(result.list[0].nested,nested);
identity.setTeamPlugin({lookupGbTeamIdByNormalizedNameForGame:(_game,name)=>({alpha:'1',beta:'2',other:'1',teams:'2'})[name]});
const members=[entry({platform:'OB',sourceMatchId:'o',rowKey:'OB:o'}),entry({platform:'RAY',sourceMatchId:'r',rowKey:'RAY:r',homeN:'other',awayN:'teams',homeName:'Other',awayName:'Teams'})];assert.equal(cjs.mergeClustersByName([row(),row({Matchs:{RAY:'r'},Title:'Other vs Teams'})],new Map(members.map(e=>[e.rowKey,e])),stats()).length,1);
identity.setTeamPlugin(null);const target=[row()];assert.throws(()=>typed.attachOrphans(target,[entry()],new Map(),Object.freeze(stats())),TypeError);assert.equal(target[0].Matchs.IA,'i');assert.equal(networkAttempts,0);assert.equal(databaseImports,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node typed refresh shares ESM/CJS functions and preserves missing-source locks without IO", () => {
  const source = `
import assert from 'node:assert/strict';import fs from 'node:fs';import net from 'node:net';import {createRequire,registerHooks} from 'node:module';
let networkAttempts=0,databaseImports=0,failPass=false;const calls=[],marker=Error('pass fixture');
const blocked=()=>{networkAttempts++;throw Error('Network forbidden');};globalThis.fetch=blocked;net.Socket.prototype.connect=blocked;
globalThis.__refreshSmokePass=(...args)=>{calls.push(args);if(failPass)throw marker;return {info:args[0]};};
const data=source=>({url:'data:text/javascript,'+encodeURIComponent(source),shortCircuit:true});
registerHooks({resolve(spec,ctx,next){if(spec.endsWith('/pipeline.ts'))return data('export const runMatchPass=(...args)=>globalThis.__refreshSmokePass(...args);');if(spec==='@changmen/db'||spec.startsWith('@changmen/db/')){databaseImports++;throw Error('DB forbidden');}if(spec.startsWith('@changmen/storage'))throw Error('Storage forbidden');return next(spec,ctx);}});
const require=createRequire(import.meta.url),typed=await import('./compose/refresh_matches.ts'),cjs=require('./compose/refresh_matches.ts');assert.deepEqual(Object.keys(typed),['refreshExistingMatches']);assert.equal(typed.refreshExistingMatches,cjs.refreshExistingMatches);
assert(!fs.existsSync(new URL('./compose/refresh_matches.js',import.meta.url)));await assert.rejects(import('./compose/refresh_matches.js'),{code:'ERR_MODULE_NOT_FOUND'});assert.throws(()=>require('./compose/refresh_matches.js'),{code:'MODULE_NOT_FOUND'});
const src={BetID:'bet',HomeID:'h',AwayID:'a',HomeOdds:1.8,AwayOdds:2,HomeMarketID:'hm',AwayMarketID:'am',Status:'Normal'};
const stored={id:7,title:'Alpha vs Beta',start_time:'1700000000',matchs:{OB:'o',RAY:'r'},reverse:[],home_gb_team_id:'100',away_gb_team_id:'200',bets:[{ID:10,Map:0,Sources:{OB:src}}]};
const snapshot={matches:{},clientRows:[stored],bets:{},timers:{}},before=structuredClone(snapshot);
const [missing]=cjs.refreshExistingMatches([],snapshot);assert.equal(missing.ID,7);assert.deepEqual(missing.Matchs,stored.matchs);assert.equal(missing.Bets[0].ID,10);assert.deepEqual(missing.Bets[0].Sources.OB,{...src,Type:'OB',Status:'Locked',HomeID:'',AwayID:'',HomeOdds:0,AwayOdds:0});assert.deepEqual(snapshot,before);assert.equal(calls.length,0);
const current={ID:7,Title:'Beta vs Alpha',HomeGbTeamId:'200',AwayGbTeamId:'100',Matchs:{OB:'o',RAY:'r'},Bets:[{Map:0,Sources:{}}],Reverse:[]};
const [flipped]=typed.refreshExistingMatches([current],snapshot);assert.notEqual(flipped,current);assert.equal(flipped.Bets[0].Sources.OB.HomeMarketID,'am');assert.equal(flipped.Bets[0].Sources.OB.AwayMarketID,'hm');assert.equal(flipped.Bets[0].HomeName,'Beta');assert(flipped.Reverse.includes('OB'));assert.equal(current.Bets[0].Sources.OB,undefined);
snapshot.matches={RAY:{r:{SourceMatchID:'r'}}};const options={endedIds:[99],stickyOrientation:true,allowExistingSingle:false,host:{tag:1}};
const [refreshed]=cjs.refreshExistingMatches([],snapshot,options);assert.equal(calls.length,1);assert.equal(calls[0][1].clientRows,snapshot.clientRows);assert.equal(calls[0][2].host,options.host);assert.equal(calls[0][2].allowExistingSingle,true);assert(!Object.hasOwn(calls[0][2],'endedIds'));assert.deepEqual(refreshed.Matchs,{OB:'o',RAY:'r'});
failPass=true;assert.throws(()=>typed.refreshExistingMatches([],snapshot),value=>value===marker);failPass=false;assert.deepEqual(typed.refreshExistingMatches([],snapshot,{endedIds:['07']}),[]);
assert.equal(networkAttempts,0);assert.equal(databaseImports,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node typed alignment shares ESM/CJS identity rules and preserves in-place binding without IO", () => {
  const source = `
import assert from 'node:assert/strict';import fs from 'node:fs';import net from 'node:net';import {createRequire,registerHooks} from 'node:module';
let networkAttempts=0,databaseImports=0;const blocked=()=>{networkAttempts++;throw Error('Network forbidden');};globalThis.fetch=blocked;net.Socket.prototype.connect=blocked;
registerHooks({resolve(spec,ctx,next){if(spec==='@changmen/db'||spec.startsWith('@changmen/db/')){databaseImports++;throw Error('DB forbidden');}if(spec.startsWith('@changmen/storage'))throw Error('Storage forbidden');return next(spec,ctx);}});
const require=createRequire(import.meta.url),typed=await import('./ops/align_unmatched_to_client.ts'),cjs=require('./ops/align_unmatched_to_client.ts'),identity=await import('@changmen/match-identity');
const keys=['MERGE_ID_START_TIME_TOLERANCE_MS','MERGE_START_TIME_TOLERANCE_MS','alignUnmatchedToClientMatches','buildExistingClientIdKeyIndex','resolveClientMatchIdKey','resolveClientMatchNameKey'].sort();assert.deepEqual(Object.keys(typed).sort(),keys);for(const key of keys)assert.equal(typed[key],cjs[key]);
assert.equal(typed.MERGE_ID_START_TIME_TOLERANCE_MS,identity.MERGE_ID_START_TIME_TOLERANCE_MS);assert.equal(typed.MERGE_START_TIME_TOLERANCE_MS,identity.MERGE_START_TIME_TOLERANCE_MS);
assert(!fs.existsSync(new URL('./ops/align_unmatched_to_client.js',import.meta.url)));await assert.rejects(import('./ops/align_unmatched_to_client.js'),{code:'ERR_MODULE_NOT_FOUND'});assert.throws(()=>require('./ops/align_unmatched_to_client.js'),{code:'MODULE_NOT_FOUND'});
const START=1700000000000,ID='match:id:3:100:200',NAME='match:name:3:alpha:beta';
const make=extra=>({SourceMatchID:'s',SourceGameID:'1',HomeID:'h',AwayID:'a',Home:'Alpha',Away:'Beta',StartTime:START,...extra});
const cm=extra=>({id:7,game_id:'3',merge_key:ID,start_time:START,matchs:{},...extra});
identity.setTeamPlugin({lookupById:(_platform,id)=>({h:'100',a:'200','h@cs2':'100','a@cs2':'200'})[id]});
let m=make();assert.deepEqual(cjs.alignUnmatchedToClientMatches({TF:{s:m}},[cm({merge_key:ID+'@123'})]),{alignedById:1,alignedByName:0});assert.deepEqual([m.ClientMatchId,m.client_match_id,m.match_id],[7,7,7]);
assert.deepEqual([...typed.buildExistingClientIdKeyIndex([cm({id:0,merge_key:ID+'@123'}),cm({id:9,merge_key:ID+'@456'}),cm({id:8,ended_at:0})],{})],[[ID+'@123',0],[ID,0],[ID+'@456',9]]);
m=make();assert.deepEqual(typed.alignUnmatchedToClientMatches({TF:{s:m}},[cm({merge_key:NAME})]),{alignedById:0,alignedByName:0});assert.equal(m.ClientMatchId,undefined);
const pb=make({SourceGameID:'cs-go'});assert.equal(cjs.alignUnmatchedToClientMatches({PB:{s:pb}},[cm()]).alignedById,1);
for(const delta of [typed.MERGE_ID_START_TIME_TOLERANCE_MS,typed.MERGE_ID_START_TIME_TOLERANCE_MS+1]){m=make();assert.equal(cjs.alignUnmatchedToClientMatches({TF:{s:m}},[cm({start_time:START+delta})]).alignedById,delta===typed.MERGE_ID_START_TIME_TOLERANCE_MS?1:0);}
identity.setTeamPlugin(null);m=make();assert.equal(typed.alignUnmatchedToClientMatches({TF:[m]},[cm({id:10,merge_key:NAME,start_time:START+1000}),cm({id:'2',merge_key:NAME,start_time:START-1000})]).alignedByName,1);assert.equal(m.match_id,2);
m=make({ClientMatchId:0});assert.equal(cjs.alignUnmatchedToClientMatches({TF:{s:m}},[cm({merge_key:NAME})]).alignedByName,0);assert.equal(m.ClientMatchId,0);
m=make();assert.equal(cjs.alignUnmatchedToClientMatches({TF:{s:m}},[cm({merge_key:NAME,ended_at:false})]).alignedByName,0);
assert.equal(typed.resolveClientMatchNameKey({id:7,title:'Alpha vs Beta',game_id:'3'},{}),NAME);assert.equal(networkAttempts,0);assert.equal(databaseImports,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node typed team registration shares ESM/CJS configuration and preserves batched pending writes", () => {
  const source = `
import assert from 'node:assert/strict';import fs from 'node:fs';import net from 'node:net';import {createRequire,registerHooks} from 'node:module';
let networkAttempts=0,readCount=0,failAt;const marker=Error('write fixture'),writes=[],logs=[];
const blocked=()=>{networkAttempts++;throw Error('Network forbidden');};globalThis.fetch=blocked;net.Socket.prototype.connect=blocked;console.log=(...args)=>logs.push(args);
globalThis.__teamRegistrationSmokeExisting=async candidates=>{readCount++;assert(candidates instanceof Map);return new Set(['TF:h0']);};
globalThis.__teamRegistrationSmokeWrite=async(batch,opts)=>{writes.push([batch,opts]);if(writes.length===failAt)throw marker;};
const data=source=>({url:'data:text/javascript,'+encodeURIComponent(source),shortCircuit:true});
registerHooks({resolve(spec,ctx,next){
 if(spec==='@changmen/db')return data('export const fetchExistingTeamMapKeys=(...a)=>globalThis.__teamRegistrationSmokeExisting(...a);export const upsertTeamPlatformMaps=(...a)=>globalThis.__teamRegistrationSmokeWrite(...a);');
 if(spec.startsWith('@changmen/db/')||spec.startsWith('@changmen/storage'))throw Error('Real DB/storage forbidden');return next(spec,ctx);
}});
const require=createRequire(import.meta.url),typed=await import('./ops/auto_register_teams.ts'),cjs=require('./ops/auto_register_teams.ts');
assert.deepEqual(Object.keys(typed).sort(),['AUTO_REGISTER_PLATFORMS','autoRegisterTeams']);for(const key of Object.keys(typed))assert.equal(typed[key],cjs[key]);
assert(!fs.existsSync(new URL('./ops/auto_register_teams.js',import.meta.url)));await assert.rejects(import('./ops/auto_register_teams.js'),{code:'ERR_MODULE_NOT_FOUND'});assert.throws(()=>require('./ops/auto_register_teams.js'),{code:'MODULE_NOT_FOUND'});
assert.deepEqual([...typed.AUTO_REGISTER_PLATFORMS],['TF','OB','RAY','IA','PB','Stake','Polymarket','PredictFun','Limitless']);
const rows=Array.from({length:401},(_,i)=>({SourceGameID:'1',HomeID:'h'+i,Home:'Home '+i}));
assert.deepEqual(await cjs.autoRegisterTeams({TF:rows}),{scanned:401,registered:400});assert.deepEqual(writes.map(([batch])=>batch.length),[200,200]);
assert.deepEqual(writes.flatMap(([batch])=>batch).map(row=>row.venue_team_id),Array.from({length:400},(_,i)=>'h'+(i+1)));
for(const [batch,opts]of writes){assert.deepEqual(opts,{ignoreDuplicates:true});for(const row of batch){assert.equal(row.source,'auto');assert.equal(row.confidence,1);assert(!Object.hasOwn(row,'gb_team_id'));}}
assert.equal(logs.length,1);writes.length=0;logs.length=0;
const pb=await typed.autoRegisterTeams({PB:[{SourceGameID:'cs-go',HomeID:'cs2:home',AwayID:'away@old',Teams:[{TeamID:'team',GameID:'dota2'}]}]});assert.deepEqual(pb,{scanned:3,registered:3});assert.deepEqual(writes[0][0].map(row=>row.venue_team_id),['home@cs2','away@cs2','team@dota-2']);
writes.length=0;logs.length=0;failAt=2;await assert.rejects(cjs.autoRegisterTeams({TF:rows}),value=>value===marker);assert.equal(writes.length,2);assert.equal(logs.length,0);failAt=undefined;
cjs.AUTO_REGISTER_PLATFORMS.delete('TF');const before=readCount;assert.deepEqual(await typed.autoRegisterTeams({TF:rows}),{scanned:0,registered:0});assert.equal(readCount,before);typed.AUTO_REGISTER_PLATFORMS.add('TF');assert(cjs.AUTO_REGISTER_PLATFORMS.has('TF'));
assert.equal(networkAttempts,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node typed client merge shares ESM/CJS functions and preserves ordered effects without DB IO", () => {
  const source = `
import assert from 'node:assert/strict';import fs from 'node:fs';import net from 'node:net';import {createRequire,registerHooks} from 'node:module';
let networkAttempts=0,failAt;const events=[],marker=Error('binding fixture'),sourceRow={title:'source',matchs:{OB:'o',RAY:0}},targetRow={title:'target',matchs:{RAY:'0',PM:'p'}},mergeResult={tag:'merge'};
function enter(name,args){events.push([name,...args]);if(failAt===name)throw marker;}
globalThis.__clientMergeSmokeFetch=async(...args)=>{enter('fetch',args);return args[0]===7?sourceRow:targetRow;};
globalThis.__clientMergeSmokeBind=async(...args)=>{enter('bind',args);return {updated:false,conflict:true};};
globalThis.__clientMergeSmokeReassign=async(...args)=>enter('reassign',args);
globalThis.__clientMergeSmokeDelete=async(...args)=>enter('delete',args);
globalThis.__clientMergeSmokeInvalidate=(...args)=>enter('invalidate',args);
globalThis.__clientMergeSmokeCompose=async(...args)=>{enter('merge',args);return mergeResult;};
const blocked=()=>{networkAttempts++;throw Error('Network forbidden');};globalThis.fetch=blocked;net.Socket.prototype.connect=blocked;
const data=source=>({url:'data:text/javascript,'+encodeURIComponent(source),shortCircuit:true});
registerHooks({resolve(spec,ctx,next){
 if(spec==='@changmen/db')return data('export const fetchClientMatchRow=(...a)=>globalThis.__clientMergeSmokeFetch(...a);export const setPlatformMatchId=(...a)=>globalThis.__clientMergeSmokeBind(...a);export const reassignPlatformMatchIds=(...a)=>globalThis.__clientMergeSmokeReassign(...a);export const deleteClientMatchRow=(...a)=>globalThis.__clientMergeSmokeDelete(...a);');
 if(spec.endsWith('/match_merge_once.ts'))return data('export const matchMergeOnce=(...a)=>globalThis.__clientMergeSmokeCompose(...a);');
 if(spec.endsWith('/rds_snapshot_cache.ts'))return data('export const invalidateMatcherRdsSnapshot=(...a)=>globalThis.__clientMergeSmokeInvalidate(...a);');
 if(spec.startsWith('@changmen/db/')||spec.startsWith('@changmen/storage'))throw Error('Real DB/storage forbidden');return next(spec,ctx);
}});
const require=createRequire(import.meta.url),typed=await import('./ops/merge_client_matches.ts'),cjs=require('./ops/merge_client_matches.ts'),runtime=await import('./runtime_ports.ts');
assert.deepEqual(Object.keys(typed).sort(),['mergeClientMatches','previewMergeClientMatches']);for(const key of Object.keys(typed))assert.equal(cjs[key],typed[key]);
assert(!fs.existsSync(new URL('./ops/merge_client_matches.js',import.meta.url)));
await assert.rejects(import('./ops/merge_client_matches.js'),{code:'ERR_MODULE_NOT_FOUND'});assert.throws(()=>require('./ops/merge_client_matches.js'),{code:'MODULE_NOT_FOUND'});
runtime.configureMatcherRuntime({patchCollectorMatchClientIds(...args){enter('patch',args);return Object.defineProperty({},'then',{get(){throw Error('patch return must not be awaited');}});}});
const input={sourceClientMatchId:'7',targetClientMatchId:8},preview=await typed.previewMergeClientMatches(input);
assert.equal(preview.source.matchs,sourceRow.matchs);assert.equal(preview.target.matchs,targetRow.matchs);assert.deepEqual(preview.mergedPlatforms,['OB','RAY','PM']);
events.length=0;const result=await cjs.mergeClientMatches(input);assert.equal(result.matchMerge,mergeResult);assert.equal(result.summary,'赛事 #7 已并入 #8（3 个平台）');
assert.deepEqual(events.map(row=>row[0]),['fetch','fetch','bind','bind','reassign','delete','patch','invalidate','merge']);
assert.deepEqual(events[2],['bind','OB','o',8,{force:true}]);assert.deepEqual(events[6],['patch',[{ID:8,Matchs:{RAY:0,PM:'p',OB:'o'}}]]);assert.deepEqual(events[8],['merge',{afterInFlight:true}]);
events.length=0;failAt='bind';await assert.rejects(typed.mergeClientMatches(input),value=>value===marker);assert.deepEqual(events.map(row=>row[0]),['fetch','fetch','bind']);
failAt=undefined;events.length=0;targetRow.matchs.OB='conflict';await assert.rejects(cjs.mergeClientMatches(input),/无法合并：OB/);assert.deepEqual(events.map(row=>row[0]),['fetch','fetch']);delete targetRow.matchs.OB;
runtime.configureMatcherRuntime();events.length=0;assert.equal((await typed.mergeClientMatches(input)).ok,true);assert.equal(events.some(row=>row[0]==='patch'),false);assert.equal(networkAttempts,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node snapshot cache public export shares typed cache with ESM/CJS and preserves RDS truth", () => {
  const source = `
import assert from 'node:assert/strict';import fs from 'node:fs';import net from 'node:net';import {createRequire,registerHooks} from 'node:module';
let networkAttempts=0,reads=0,clientInvalidations=0;
const client={version:'v1',rows:[{id:7,title:'client'}]},raw={OB:[{SourceMatchID:'o',ClientMatchId:7,Home:'rds'}]};
globalThis.__snapshotSmokeRead=async name=>{if(name==='meta')return {platformMatches:{count:1,marker:1},platformBets:{count:0,marker:1},liveTimers:{count:0,marker:1}};if(name==='matches'){reads++;return raw;}if(name==='client')return client;return {};};
globalThis.__snapshotSmokeInvalidate=()=>{clientInvalidations++;};
const blocked=()=>{networkAttempts++;throw Error('Network forbidden');};globalThis.fetch=blocked;net.Socket.prototype.connect=blocked;console.log=()=>{};console.warn=()=>{};
const data=source=>({url:'data:text/javascript,'+encodeURIComponent(source),shortCircuit:true});
registerHooks({resolve(spec,ctx,next){
 if(spec==='@changmen/db')return data('export const fetchPlatformCollectorMeta=()=>globalThis.__snapshotSmokeRead("meta");export const fetchPlatformMatches=()=>globalThis.__snapshotSmokeRead("matches");export const fetchPlatformBets=()=>globalThis.__snapshotSmokeRead("bets");export const fetchLiveTimers=()=>globalThis.__snapshotSmokeRead("timers");');
 if(spec==='@changmen/db/client_match_snapshot.js')return data('export const loadClientMatchSnapshot=()=>globalThis.__snapshotSmokeRead("client");export const invalidateClientMatchSnapshot=()=>globalThis.__snapshotSmokeInvalidate();');
 if(spec.startsWith('@changmen/db/')||spec.startsWith('@changmen/storage'))throw Error('Real DB/storage forbidden');return next(spec,ctx);
}});
const require=createRequire(import.meta.url),typed=await import('./ops/rds_snapshot_cache.ts'),names=['enrichMatchesRawWithDbBindings','fetchMatcherRdsSnapshot','getMatcherRdsSnapshotCacheStats','invalidateMatcherRdsSnapshot','mergeBetsSnapshotRdsTruth','mergePlatformMatchesSnapshot'];
assert.deepEqual(Object.keys(typed).sort(),names);
for(const spec of ['./ops/rds_snapshot_cache.ts','@changmen/matcher/ops/rds_snapshot_cache.js']){const esm=await import(spec),cjs=require(spec);for(const key of names){assert.equal(esm[key],typed[key]);assert.equal(cjs[key],typed[key]);}}
assert(!fs.existsSync(new URL('./ops/rds_snapshot_cache.js',import.meta.url)));assert(!fs.existsSync(new URL('./ops/rds_snapshot_cache.d.ts',import.meta.url)));
await assert.rejects(import('./ops/rds_snapshot_cache.js'),{code:'ERR_MODULE_NOT_FOUND'});assert.throws(()=>require('./ops/rds_snapshot_cache.js'),{code:'MODULE_NOT_FOUND'});
const publicCjs=require('@changmen/matcher/ops/rds_snapshot_cache.js'),runtime=await import('@changmen/matcher/runtime_ports.js');
const first=await typed.fetchMatcherRdsSnapshot();first.matchesRaw.OB[0].Home='mutated result';
const second=await publicCjs.fetchMatcherRdsSnapshot();assert.equal(reads,1);assert.equal(second.matchesRaw.OB[0].Home,'rds');assert.equal(second.clientRows,second.alignClientRows);
assert.equal(publicCjs.getMatcherRdsSnapshotCacheStats().find(row=>row.key==='platformMatches').hits,1);
runtime.configureMatcherRuntime({getCollectorHotSnapshot:()=>({hasMatches:true,hasBets:true,matchesRaw:{OB:[{SourceMatchID:'o',Home:'hot',ClientMatchId:99},{SourceMatchID:'gone'}]},bets:{'OB:o':[2],'OB:gone':[3]}})});
const hot=await typed.fetchMatcherRdsSnapshot();assert.equal(hot.matchesRaw.OB.length,1);assert.equal(hot.matchesRaw.OB[0].ClientMatchId,7);assert.equal(hot.matchesRaw.OB[0].Home,'hot');assert.deepEqual(hot.bets['OB:o'],[2]);assert.equal(hot.bets['OB:gone'],undefined);
publicCjs.invalidateMatcherRdsSnapshot(['platformMatches']);await typed.fetchMatcherRdsSnapshot();assert.equal(reads,2);assert.equal(clientInvalidations,0);
runtime.setEmbeddedMatcher(true);runtime.configureMatcherRuntime({getCollectorFullSnapshot:()=>({hasMatches:true,matchesRaw:{OB:[{SourceMatchID:'gone'}]}})});
const embedded=await typed.fetchMatcherRdsSnapshot();assert.notEqual(embedded.clientRows,client.rows);assert.equal(embedded.clientRows,embedded.alignClientRows);assert.equal(embedded.matchesRaw.OB[0].SourceMatchID,'o');
publicCjs.invalidateMatcherRdsSnapshot(['clientMatches']);assert.equal(clientInvalidations,1);assert.equal(networkAttempts,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node merge public export shares typed in-flight and plugin caches across ESM/CJS", () => {
  const source = `
import assert from 'node:assert/strict';import fs from 'node:fs';import net from 'node:net';import {createRequire,registerHooks} from 'node:module';
let networkAttempts=0,composeCount=0,loads=0,resets=0,revision='r1',installed;const options=[];
let release,entered;const gate=new Promise(resolve=>{release=resolve;}),started=new Promise(resolve=>{entered=resolve;});
globalThis.__mergeSmokeRevision=async()=>revision;
globalThis.__mergeSmokeLoad=async()=>{loads++;return {tag:loads};};
globalThis.__mergeSmokeSet=value=>{installed=value;};
globalThis.__mergeSmokeCompose=async opts=>{const index=++composeCount;options.push(opts);if(index===1){entered();await gate;}return {matchCount:index,builtAt:index,endedCount:0};};
globalThis.__mergeSmokeInvalidate=()=>{};globalThis.__mergeSmokeReset=()=>{resets++;};
const blocked=()=>{networkAttempts++;throw Error('Network forbidden');};globalThis.fetch=blocked;net.Socket.prototype.connect=blocked;console.log=()=>{};console.warn=()=>{};
const data=source=>({url:'data:text/javascript,'+encodeURIComponent(source),shortCircuit:true});
registerHooks({resolve(spec,ctx,next){
 if(spec==='@changmen/db')return data('export const fetchTeamMapsRevision=()=>globalThis.__mergeSmokeRevision();');
 if(spec==='@changmen/match-identity')return data('export const setTeamPlugin=value=>globalThis.__mergeSmokeSet(value);');
 if(spec==='@changmen/team-resolver/team_db')return data('export const loadAndCreatePlugin=()=>globalThis.__mergeSmokeLoad();');
 if(spec.endsWith('/compose_once.ts'))return data('export const composeOnce=opts=>globalThis.__mergeSmokeCompose(opts);');
 if(spec.endsWith('/rds_snapshot_cache.ts'))return data('export const invalidateMatcherRdsSnapshot=()=>globalThis.__mergeSmokeInvalidate();');
 if(spec.endsWith('/io/snapshot.ts'))return data('export const resetTeamPluginCache=()=>globalThis.__mergeSmokeReset();');
 if(spec.endsWith('/env.ts'))return data('export const MATCHER_ROOT="isolated";');
 if(spec.startsWith('@changmen/db/')||spec.startsWith('@changmen/storage'))throw Error('Real DB/storage forbidden');
 return next(spec,ctx);
}});
const require=createRequire(import.meta.url),typed=await import('./ops/match_merge_once.ts'),names=['ensureTeamPlugin','invalidateTeamPlugin','matchMergeOnce','resetTeamPluginCache'];
assert.deepEqual(Object.keys(typed).sort(),names);
for(const spec of ['./ops/match_merge_once.ts','@changmen/matcher/ops/match_merge_once.js']){const esm=await import(spec),cjs=require(spec);for(const name of names){assert.equal(esm[name],typed[name]);assert.equal(cjs[name],typed[name]);}}
assert(!fs.existsSync(new URL('./ops/match_merge_once.js',import.meta.url)));assert(!fs.existsSync(new URL('./ops/match_merge_once.d.ts',import.meta.url)));
await assert.rejects(import('./ops/match_merge_once.js'),{code:'ERR_MODULE_NOT_FOUND'});assert.throws(()=>require('./ops/match_merge_once.js'),{code:'MODULE_NOT_FOUND'});
const publicCjs=require('@changmen/matcher/ops/match_merge_once.js');
const a=typed.matchMergeOnce(),b=publicCjs.matchMergeOnce(),c=publicCjs.matchMergeOnce({afterInFlight:true});await started;assert.equal(composeCount,1);release();
const [first,shared,next]=await Promise.all([a,b,c]);assert.equal(first,shared);assert.notEqual(first,next);assert.equal(first.matchCount,1);assert.equal(next.matchCount,2);assert.equal(composeCount,2);
for(const value of options)assert.deepEqual(value,{write:true,registerTeams:true,viaMatcherWriter:true});
await typed.ensureTeamPlugin();await publicCjs.ensureTeamPlugin();assert.equal(loads,1);assert.equal(installed.tag,1);
revision='r2';await publicCjs.ensureTeamPlugin();assert.equal(loads,2);assert.equal(installed.tag,2);
publicCjs.invalidateTeamPlugin();await new Promise(resolve=>setImmediate(resolve));await new Promise(resolve=>setImmediate(resolve));assert.equal(resets,1);
await typed.ensureTeamPlugin();assert.equal(loads,3);assert.equal(networkAttempts,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node runtime public export and ESM/CJS share typed injected host state", () => {
  const source = `
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import {createRequire,registerHooks} from 'node:module';
let networkAttempts=0;const blocked=()=>{networkAttempts++;throw Error('Network forbidden');};
globalThis.fetch=blocked;net.Socket.prototype.connect=blocked;
registerHooks({resolve(spec,ctx,next){if(spec==='@changmen/db'||spec.startsWith('@changmen/db/')||spec.startsWith('@changmen/storage'))throw Error('DB/storage forbidden');return next(spec,ctx);}});
const require=createRequire(import.meta.url),typed=await import('./runtime_ports.ts');
const expected=['collectorRuntime','configureMatcherRuntime','isEmbeddedMatcher','matcherAuthPort','publishCommittedClientMatches','removeClientMatchFromMemory','setEmbeddedMatcher'].sort();
assert.deepEqual(Object.keys(typed).sort(),expected);
for(const spec of ['./runtime_ports.ts','@changmen/matcher/runtime_ports.js']){
 const esm=await import(spec),cjs=require(spec);assert.deepEqual(Object.keys(esm).sort(),expected);
 for(const key of expected){assert.equal(esm[key],typed[key]);assert.equal(cjs[key],typed[key]);}
}
assert(!fs.existsSync(new URL('./runtime_ports.js',import.meta.url)));
assert(!fs.existsSync(new URL('./runtime_ports.d.ts',import.meta.url)));
await assert.rejects(import('./runtime_ports.js'),{code:'ERR_MODULE_NOT_FOUND'});
assert.throws(()=>require('./runtime_ports.js'),{code:'MODULE_NOT_FOUND'});
const publicCjs=require('@changmen/matcher/runtime_ports.js');
assert.equal(typed.isEmbeddedMatcher(),false);assert.throws(()=>typed.matcherAuthPort(),{message:'Matcher host authentication is not configured'});
publicCjs.setEmbeddedMatcher();assert.equal(typed.isEmbeddedMatcher(),true);
const auth={tag:'auth'},rows=[{ID:7}],output={tag:'output'};let receiver,received;
const host={auth,getCollectorFullSnapshot(){receiver=this;return output;},patchCollectorMatchClientIds(value){received=value;return output;},clientMatchesCommitted:async()=>7,removeClientMatch:()=>99};
publicCjs.configureMatcherRuntime(host);
assert.equal(typed.collectorRuntime.getCollectorFullSnapshot(),output);assert.notEqual(receiver,host);assert.equal(receiver.auth,auth);
assert.equal(typed.collectorRuntime.patchCollectorMatchClientIds(rows),output);assert.equal(received,rows);
assert.equal(await typed.publishCommittedClientMatches(),undefined);assert.equal(typed.removeClientMatchFromMemory(7),undefined);
assert.equal(typed.matcherAuthPort(),auth);
typed.configureMatcherRuntime({auth:'replacement'});assert.equal(publicCjs.matcherAuthPort(),'replacement');assert.equal(publicCjs.collectorRuntime.getCollectorFullSnapshot(),undefined);
assert.throws(()=>typed.configureMatcherRuntime({get auth(){throw Error('fixture');}}),/fixture/);assert.equal(typed.matcherAuthPort(),'replacement');
publicCjs.configureMatcherRuntime();assert.throws(()=>typed.matcherAuthPort(),{message:'Matcher host authentication is not configured'});
assert.equal(typed.isEmbeddedMatcher(),true);typed.setEmbeddedMatcher(false);
assert.equal(networkAttempts,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node typed manual lifecycle preserves shared lock and post-merge behavior without DB IO", () => {
  const source = `
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import {createRequire,registerHooks} from 'node:module';
let networkAttempts=0,heartbeatCalls=0,mode='end',fetches=0,lock;const events=[];
const blocked=()=>{networkAttempts++;throw Error('Network forbidden');};globalThis.fetch=blocked;net.Socket.prototype.connect=blocked;
globalThis.__manualFetch=async(id,columns)=>{fetches++;events.push(['fetch',id,columns]);return mode==='restore'&&fetches>1?{title:'after',ended_at:0}:{title:'old',ended_at:mode==='visible'?null:1};};
globalThis.__manualEnd=async id=>{events.push(['end',id]);return {alreadyEnded:false,ended_at:123};};
globalThis.__manualClear=async id=>events.push(['clear',id]);
globalThis.__manualRemove=id=>events.push(['remove',id]);
globalThis.__manualInvalidate=keys=>events.push(['invalidate',keys]);
globalThis.__manualMerge=async opts=>{events.push(['merge',opts]);await lock.withMatcherWriteLock(()=>events.push(['merge:lockAvailable']));return {tag:'merged'};};
globalThis.__manualHeartbeat=()=>{heartbeatCalls++;throw Error('Heartbeat IO forbidden');};
const data=source=>({url:'data:text/javascript,'+encodeURIComponent(source),shortCircuit:true});
registerHooks({resolve(spec,ctx,next){
 if(spec==='@changmen/db')return data('export const fetchClientMatchRow=(...a)=>globalThis.__manualFetch(...a);export const forceEndClientMatch=(...a)=>globalThis.__manualEnd(...a);export const clearClientMatchEndedAt=(...a)=>globalThis.__manualClear(...a);');
 if(spec.endsWith('/runtime_ports.ts'))return data('export const removeClientMatchFromMemory=(...a)=>globalThis.__manualRemove(...a);');
 if(spec.endsWith('/rds_snapshot_cache.ts'))return data('export const invalidateMatcherRdsSnapshot=(...a)=>globalThis.__manualInvalidate(...a);');
 if(spec.endsWith('/match_merge_once.ts'))return data('export const matchMergeOnce=(...a)=>globalThis.__manualMerge(...a);');
 if(spec.endsWith('/env.ts'))return data('export const MATCHER_ROOT="isolated";');
 if(spec.endsWith('/heartbeat.ts'))return data('export const COMPOSER_HEARTBEAT_PATH="unused";export const isMatcherRunning=()=>globalThis.__manualHeartbeat();export const readMatcherHeartbeat=isMatcherRunning;export const sanitizeMatcherHeartbeat=isMatcherRunning;export const sanitizeComposerHeartbeat=isMatcherRunning;');
 if(spec.startsWith('@changmen/db/')||spec.startsWith('@changmen/storage'))throw Error('Real DB/storage forbidden');
 return next(spec,ctx);
}});
const require=createRequire(import.meta.url);
const end=await import('./ops/delete_client_match.ts'),restore=await import('./ops/restore_client_match.ts');
for(const [stem,module,names] of [['delete_client_match',end,['clientMatchToHistory','forceEndClientMatch']],['restore_client_match',restore,['restoreClientMatch']]]){
 assert.deepEqual(Object.keys(module).sort(),names);const cjs=require('./ops/'+stem+'.ts');
 for(const key of names)assert.equal(cjs[key],module[key]);
 assert(!fs.existsSync(new URL('./ops/'+stem+'.js',import.meta.url)));
 await assert.rejects(import('./ops/'+stem+'.js'),{code:'ERR_MODULE_NOT_FOUND'});
 assert.throws(()=>require('./ops/'+stem+'.js'),{code:'MODULE_NOT_FOUND'});
}
lock=await import('./lib/write_guard.ts');
let release,entered;const gate=new Promise(resolve=>{release=resolve;}),started=new Promise(resolve=>{entered=resolve;});
const writer=lock.withMatcherWriteLock(async()=>{entered();await gate;});await started;
const pending=require('./ops/delete_client_match.ts').forceEndClientMatch('7');await Promise.resolve();assert.equal(fetches,0);release();await writer;
const result=await pending;assert.equal(result.id,7);assert.equal(result.archived,true);assert.equal(result.ended_at,123);assert.equal(result.platformMatchesDeleted,0);
assert.deepEqual(events.map(e=>e[0]),['fetch','end','remove','invalidate','merge','merge:lockAvailable']);
assert.deepEqual(events[3][1],['platformMatches','clientMatches']);
mode='restore';fetches=0;events.length=0;
const restored=await restore.restoreClientMatch(7);assert.equal(restored.restored,true);assert.equal(restored.reEnded,true);assert.equal(restored.title,'after');
assert.deepEqual(events.map(e=>e[0]),['fetch','clear','invalidate','merge','merge:lockAvailable','fetch']);
assert.deepEqual(events[2][1],['clientMatches','platformMatches']);
mode='visible';fetches=0;events.length=0;
assert.deepEqual(await restore.restoreClientMatch(7),{ok:true,id:7,title:'old',alreadyVisible:true,matchMerge:null});assert.equal(events.length,1);
await assert.rejects(end.clientMatchToHistory('bad'),{message:'无效的赛事 ID'});
assert.equal(networkAttempts,0);assert.equal(heartbeatCalls,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node typed platform backfill preserves conflict and PB sibling writes without DB IO", () => {
  const source = `
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import {createRequire,registerHooks} from 'node:module';
let networkAttempts=0;const calls=[],warnings=[];
const bindings=new Map([['OB:locked',99],['IA:same',7]]);
globalThis.__backfillSmoke=async(platform,id,matchId,options)=>{
 calls.push([platform,id,matchId,options]);assert.deepEqual(options,{onlyIfNull:true});
 const key=platform+':'+id,current=bindings.get(key);
 if(current===matchId)return {updated:false,skipped:true,conflict:false};
 if(current!=null)return {updated:false,skipped:false,conflict:true};
 bindings.set(key,matchId);return {updated:true,skipped:false,conflict:false};
};
const blocked=()=>{networkAttempts++;throw Error('Network forbidden');};
globalThis.fetch=blocked;net.Socket.prototype.connect=blocked;
console.warn=(...args)=>warnings.push(args);
registerHooks({resolve(spec,ctx,next){
 if(spec==='@changmen/db')return {url:'data:text/javascript,export const DEFAULT_CLIENT_MATCH_ARCHIVE_INTERVAL_MS=3600000;export function setPlatformMatchId(...args){return globalThis.__backfillSmoke(...args);}',shortCircuit:true};
 if(spec==='@changmen/storage/predictfun_market_index')return {url:'data:text/javascript,export function readPredictFunMarketIndex(){throw Error("Storage reads forbidden");}',shortCircuit:true};
 if(spec.startsWith('@changmen/db/')||spec.startsWith('@changmen/storage'))throw Error('Real storage/DB forbidden');
 return next(spec,ctx);
}});
process.env.COMPOSER_PB_ROTNUM_COLLAPSE='1';
const require=createRequire(import.meta.url),spec='./ops/backfill_platform_match_ids.ts';
const esm=await import(spec),cjs=require(spec);
assert.deepEqual(Object.keys(esm).sort(),['backfillPlatformMatchIdsForIdMerges','sourceIdsToBackfill']);
for(const key of Object.keys(esm))assert.equal(esm[key],cjs[key]);
assert(!fs.existsSync(new URL('./ops/backfill_platform_match_ids.js',import.meta.url)));
await assert.rejects(import('./ops/backfill_platform_match_ids.js'),{code:'ERR_MODULE_NOT_FOUND'});
assert.throws(()=>require('./ops/backfill_platform_match_ids.js'),{code:'MODULE_NOT_FOUND'});
const pb=id=>Object.freeze({SourceMatchID:id,RotNum:'42',SourceGameID:'3',Home:'Alpha',Away:'Beta'});
const snapshot=Object.freeze({PB:Object.freeze({p:pb('p'),s:pb('s'),duplicate:pb('s')})});
const row=Object.freeze({ID:7,Matchs:Object.freeze({OB:'locked',IA:'same',PB:'p'})});
assert.deepEqual(await cjs.backfillPlatformMatchIdsForIdMerges(Object.freeze([row]),snapshot),{updated:2,skipped:1,conflicts:1});
assert.equal(bindings.get('OB:locked'),99);assert.equal(bindings.get('IA:same'),7);
assert.equal(bindings.get('PB:p'),7);assert.equal(bindings.get('PB:s'),7);
assert.deepEqual(calls.map(call=>call.slice(0,3)),[['OB','locked',7],['IA','same',7],['PB','p',7],['PB','s',7]]);
assert.equal(warnings.length,1);assert.match(warnings[0][0],/OB:locked/);
assert.deepEqual(await esm.backfillPlatformMatchIdsForIdMerges(null),{updated:0,skipped:0,conflicts:0});
process.env.COMPOSER_PB_ROTNUM_COLLAPSE='0';
assert.deepEqual(esm.sourceIdsToBackfill({Matchs:{PB:'p'}},snapshot),[{plat:'PB',srcId:'p'}]);
assert.equal(networkAttempts,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node PredictFun source ESM and CJS share one typed cache without storage IO", () => {
  const source = `
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import {createRequire,registerHooks} from 'node:module';
let networkAttempts=0,storageImports=0,reads=0;
let index={updatedAt:1,entries:[{homeTokenId:'h',awayTokenId:'a',homeMarketId:'H',awayMarketId:'A'}]};
globalThis.__pfSmokeRead=()=>{reads++;return index;};
const blocked=()=>{networkAttempts++;throw Error('Network forbidden');};
globalThis.fetch=blocked;net.Socket.prototype.connect=blocked;
registerHooks({resolve(spec,ctx,next){
 if(spec==='@changmen/storage/predictfun_market_index'){storageImports++;return {url:'data:text/javascript,export function readPredictFunMarketIndex(){return globalThis.__pfSmokeRead();}',shortCircuit:true};}
 if(spec.startsWith('@changmen/storage')||spec==='@changmen/db'||spec.startsWith('@changmen/db/'))throw Error('Real storage/DB forbidden');
 return next(spec,ctx);
}});
const require=createRequire(import.meta.url),spec='./ops/pf_bet_source.ts';
const esm=await import(spec),cjs=require(spec);
assert.deepEqual(Object.keys(esm).sort(),['__resetPfTokenMarketCacheForTests','attachPredictFunMarketIds','predictFunMarketIdByToken']);
for(const key of Object.keys(esm))assert.equal(esm[key],cjs[key]);
assert(!fs.existsSync(new URL('./ops/pf_bet_source.js',import.meta.url)));
await assert.rejects(import('./ops/pf_bet_source.js'),{code:'ERR_MODULE_NOT_FOUND'});
assert.throws(()=>require('./ops/pf_bet_source.js'),{code:'MODULE_NOT_FOUND'});
assert.equal(esm.predictFunMarketIdByToken(''), '');assert.equal(reads,0);
assert.equal(esm.predictFunMarketIdByToken(' h '),'H');
index={updatedAt:1,entries:[{homeTokenId:'h',homeMarketId:'new'}]};
assert.equal(cjs.predictFunMarketIdByToken('h'),'H');
cjs.__resetPfTokenMarketCacheForTests();assert.equal(esm.predictFunMarketIdByToken('h'),'new');
index={updatedAt:2,entries:[{homeTokenId:'h',awayTokenId:'a',homeMarketId:'H',awayMarketId:'A'}]};
const src={HomeID:'h',AwayID:'a',tag:{keep:7}};
assert.equal(cjs.attachPredictFunMarketIds(src,undefined),src);
assert.deepEqual(src,{HomeID:'h',AwayID:'a',tag:{keep:7},HomeMarketID:'H',AwayMarketID:'A'});
const direct={};assert.equal(esm.attachPredictFunMarketIds(direct,{MarketID:' m '},()=>{throw Error('lookup forbidden');}),direct);
assert.deepEqual(direct,{HomeMarketID:'m',AwayMarketID:'m'});
const locked=Object.freeze({HomeID:'h'});assert.equal(esm.attachPredictFunMarketIds(locked,{},()=>''),locked);
assert.throws(()=>esm.attachPredictFunMarketIds(locked,{MarketID:'m'}),TypeError);
assert.equal(storageImports,1);assert.equal(networkAttempts,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node environment TS loaders preserve order and share ESM/CJS side effects", () => {
  for (const name of ["env", "env_composer"]) {
    assert(fs.existsSync(new URL("../lib/" + name + ".ts", import.meta.url)));
    assert(!fs.existsSync(new URL("../lib/" + name + ".js", import.meta.url)));
  }
  const result = runEnvFixtures([
    { modules: ["env", "env", "env_composer"], checkCjs: true, files: { matcher: "DATABASE_URL=matcher\nSHARED=matcher", backend: "DATABASE_URL=backend\nSHARED=backend" } },
    { modules: ["env_composer", "env"], checkCjs: true, files: { matcher: "DATABASE_URL=matcher\nSHARED=matcher", backend: "DATABASE_URL=backend\nSHARED=backend" } },
    { modules: ["env"], checkCjs: true, files: { backend: "DATABASE_URL=backend" } },
    { modules: ["env_composer"], checkCjs: true, files: { root: "DATABASE_URL=root" } },
  ]);
  assert.equal(result.networkAttempts, 0);
  assert.equal(result.databaseImportAttempts, 0);
  assert.equal(result.realEnvAttempts, 0);
  assert.equal(result.cleanupVerified, true);
  const [matcherFirst, composerFirst, fallback, root] = result.observations;
  const configs = value => value.calls.filter(call => call[0] === "config").map(call => call[1]);
  assert.deepEqual(configs(matcherFirst), ["matcher", "backend"]);
  assert.equal(matcherFirst.stages.at(-1).env.SHARED, "matcher");
  assert.deepEqual(configs(composerFirst), ["backend", "matcher"]);
  assert.equal(composerFirst.stages.at(-1).env.SHARED, "backend");
  assert.deepEqual(configs(fallback), ["matcher", "backend"]);
  assert.equal(fallback.stages.at(-1).env.DATABASE_URL, "backend");
  assert.deepEqual(configs(root), ["root"]);
  assert.equal(root.stages.at(-1).env.DATABASE_URL, "root");
});

test("native Node typed write guard shares one queue across ESM and CJS", () => {
  const source = `
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import {createRequire,registerHooks} from 'node:module';
let networkAttempts=0;
const blocked=()=>{networkAttempts++;throw Error('Network forbidden in write guard smoke test');};
globalThis.fetch=blocked;net.Socket.prototype.connect=blocked;
registerHooks({resolve(spec,ctx,next){if(spec==='@changmen/db'||spec.startsWith('@changmen/db/'))throw Error('DB forbidden');return next(spec,ctx);}});
assert.equal(process.env.VITEST,'true');
delete process.env.MATCH_COMPOSER_FORCE_WRITE;
delete process.env.MATCH_COMPOSER_ALLOW_MULTI;
const require=createRequire(import.meta.url),spec='./lib/write_guard.ts';
const esm=await import(spec),cjs=require(spec);
assert.deepEqual(Object.keys(esm).sort(),['assertComposerMayWrite','isForceWriteEnabled','withMatcherWriteLock']);
for(const key of Object.keys(esm))assert.equal(esm[key],cjs[key]);
assert(!fs.existsSync(new URL('./lib/write_guard.js',import.meta.url)));
await assert.rejects(import('./lib/write_guard.js'),{code:'ERR_MODULE_NOT_FOUND'});
assert.throws(()=>require('./lib/write_guard.js'),{code:'MODULE_NOT_FOUND'});
const heartbeat=await import('./lib/heartbeat.ts');
const directory=path.dirname(heartbeat.HEARTBEAT_PATH);
assert.equal(path.dirname(directory),path.resolve(os.tmpdir()));
assert.match(path.basename(directory),/^changmen-test-heartbeat-/);
assert.equal(esm.assertComposerMayWrite().ok,false);
assert.deepEqual(esm.assertComposerMayWrite({skipMatcherHeartbeat:true}),{ok:true});
heartbeat.writeMatcherHeartbeat({pid:0,matchCount:1});
assert.deepEqual(cjs.assertComposerMayWrite({skipMatcherHeartbeat:true}),{ok:true});
const trace=[];let release,entered;
const gate=new Promise(resolve=>{release=resolve;}),started=new Promise(resolve=>{entered=resolve;});
const first=esm.withMatcherWriteLock(async()=>{trace.push('first:start');entered();await gate;trace.push('first:end');return 7;});
const second=cjs.withMatcherWriteLock(()=>{trace.push('second');return 8;});
assert.deepEqual(trace,[]);await started;assert.deepEqual(trace,['first:start']);
release();assert.deepEqual(await Promise.all([first,second]),[7,8]);
assert.deepEqual(trace,['first:start','first:end','second']);
const failure={message:'fixture'};
const rejected=esm.withMatcherWriteLock(()=>{throw failure;});
const recovered=cjs.withMatcherWriteLock(()=>9);
await assert.rejects(rejected,error=>error===failure);assert.equal(await recovered,9);
assert.equal(networkAttempts,0);
console.log(JSON.stringify({directory}));
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
    env: { ...process.env, VITEST: "true", NODE_ENV: "test" },
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
  const { directory } = JSON.parse(result.stdout);
  assert.equal(path.dirname(directory), path.resolve(os.tmpdir()));
  assert.match(path.basename(directory), /^changmen-test-heartbeat-/);
  assert.equal(fs.existsSync(directory), false);
});

test("native Node heartbeat public and file paths share one isolated TS implementation", () => {
  const source = `
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import {createRequire,registerHooks} from 'node:module';
let networkAttempts=0;
const blocked=()=>{networkAttempts++;throw Error('Network forbidden in heartbeat smoke test');};
globalThis.fetch=blocked;net.Socket.prototype.connect=blocked;
registerHooks({resolve(spec,ctx,next){if(spec==='@changmen/db'||spec.startsWith('@changmen/db/'))throw Error('DB forbidden');return next(spec,ctx);}});
assert.equal(process.env.VITEST,'true');
const require=createRequire(import.meta.url);
const typed=await import('./lib/heartbeat.ts');
const expected=['HEARTBEAT_PATH','COMPOSER_HEARTBEAT_PATH','STALE_FACTOR','isPidAlive','writeMatcherHeartbeat','isPanelProcessHeartbeat','sanitizeMatcherHeartbeat','readMatcherHeartbeat','isMatcherRunning','clearMatcherHeartbeat','writeComposerHeartbeat','readComposerHeartbeat','clearComposerHeartbeat','sanitizeComposerHeartbeat'].sort();
assert.deepEqual(Object.keys(typed).sort(),expected);
for(const spec of ['./lib/heartbeat.ts','./lib/heartbeat.js','@changmen/matcher/lib/heartbeat.js']){
 const esm=await import(spec),cjs=require(spec);
 assert.deepEqual(Object.keys(esm).sort(),expected);
 for(const key of expected){assert.equal(esm[key],typed[key]);assert.equal(cjs[key],typed[key]);}
}
const directory=path.dirname(typed.HEARTBEAT_PATH);
assert.equal(path.dirname(directory),path.resolve(os.tmpdir()));
assert.match(path.basename(directory),/^changmen-test-heartbeat-/);
assert.equal(path.dirname(typed.COMPOSER_HEARTBEAT_PATH),directory);
Date.now=()=>1800000000000;
typed.writeMatcherHeartbeat({pid:0,matchCount:3,intervalMs:20});
typed.writeComposerHeartbeat({pid:0,matchCount:7,wrote:true});
const matcher=typed.readMatcherHeartbeat(),composer=typed.sanitizeComposerHeartbeat();
assert.equal(matcher.mode,'embedded');assert.equal(composer.mode,'composer');
assert.equal(typed.sanitizeMatcherHeartbeat(matcher),matcher);
assert.equal(typed.isMatcherRunning(matcher,matcher.lastRun+50),true);
assert.equal(typed.isMatcherRunning(matcher,matcher.lastRun+51),false);
assert.equal(composer.wrote,true);
typed.clearMatcherHeartbeat();
assert.equal(typed.readMatcherHeartbeat(),null);assert.equal(typed.readComposerHeartbeat().matchCount,7);
assert.equal(networkAttempts,0);
console.log(JSON.stringify({directory}));
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
    env: { ...process.env, VITEST: "true", NODE_ENV: "test" },
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
  const { directory } = JSON.parse(result.stdout);
  assert.equal(path.dirname(directory), path.resolve(os.tmpdir()));
  assert.match(path.basename(directory), /^changmen-test-heartbeat-/);
  assert.equal(fs.existsSync(directory), false, "owned test heartbeat directory is removed on process exit");
});

test("native Node shares typed normalization/invariant entries, rejects old JS and imports without DB/network", () => {
  const source = `
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import {createRequire,registerHooks} from 'node:module';
let networkAttempts=0;
const blocked=()=>{networkAttempts++;throw Error('Network forbidden in normalization smoke test');};
globalThis.fetch=blocked;net.Socket.prototype.connect=blocked;
registerHooks({resolve(spec,ctx,next){if(spec==='@changmen/db')throw Error('DB must not load');return next(spec,ctx);}});
const require=createRequire(import.meta.url);
const spec='@changmen/matcher/compose/normalize/native_bets';
const esm=await import(spec),cjs=require(spec);
assert.deepEqual(Object.keys(esm).sort(),['betBucketKey','cloneRawSource','nativeSourcesByMap','rawSourceForMap','sourceFromBet'].sort());
for(const key of Object.keys(esm))assert.equal(esm[key],cjs[key]);
await assert.rejects(import(spec+'.js'),{code:'ERR_PACKAGE_PATH_NOT_EXPORTED'});
assert.throws(()=>require(spec+'.js'),{code:'ERR_PACKAGE_PATH_NOT_EXPORTED'});
for(const stem of ['native_bets','platform_entry','pb_rotnum_collapse']){
 assert(fs.existsSync(new URL('./compose/normalize/'+stem+'.ts',import.meta.url)));
 assert(!fs.existsSync(new URL('./compose/normalize/'+stem+'.js',import.meta.url)));
}
const {collectPlatformEntries,pairKeyName}=await import('./compose/normalize/platform_entry.ts');
const row={SourceMatchID:1,Home:'A',Away:'B'};
const [entry]=collectPlatformEntries({OB:{one:row}});
assert.equal(entry.nativeRow,row);assert.equal(entry.gameCode,null);assert.equal(pairKeyName(entry),'match:name::a:b');
const pbPath='./compose/normalize/pb_rotnum_collapse.ts';
const pb=await import(pbPath);
assert.equal(pb.collapsePbEntriesByRotNum,require(pbPath).collapsePbEntriesByRotNum);
const pbEntries=collectPlatformEntries({PB:{pre:{...row,SourceMatchID:'pre',IsLive:0},live:{...row,SourceMatchID:'live',IsLive:1}}});
assert.equal(pb.collapsePbEntriesByRotNum(pbEntries).entries[0].sourceMatchId,'live');
const idsPath='./compose/ids/resolve_ids.ts';
assert(!fs.existsSync(new URL('./compose/ids/resolve_ids.js',import.meta.url)));
const ids=await import(idsPath);
assert.equal(ids.resolveIdsDryRun,require(idsPath).resolveIdsDryRun);
const dry=ids.resolveIdsDryRun([{Matchs:{PB:'live'},Bets:[{Map:0}]}]);
assert.equal(dry[0].ID,-1);assert.equal(dry[0].Bets[0].MatchID,-1);
const orientationPath='./compose/sides/orientation_lock.ts';
const orientation=await import(orientationPath),requiredOrientation=require(orientationPath);
const orientationExports=['LOCK_ANCHOR_PLATFORMS','findPlatformMatch','isStickyOrientationEnabled','parseLockedGb','pickLockFromAnchors','resolveOrientationLock','sameTeamPair','sideModeAgainstLock','teamIdsFromPm','titleFromLock'];
assert.deepEqual(Object.keys(orientation).sort(),orientationExports.sort());
for(const key of orientationExports)assert.equal(orientation[key],requiredOrientation[key]);
assert(!fs.existsSync(new URL('./compose/sides/orientation_lock.js',import.meta.url)));
await assert.rejects(import('./compose/sides/orientation_lock.js'),{code:'ERR_MODULE_NOT_FOUND'});
assert.throws(()=>require('./compose/sides/orientation_lock.js'),{code:'MODULE_NOT_FOUND'});
const unlocked={HomeGbTeamId:'dirty',AwayGbTeamId:'dirty'};
assert.equal(orientation.resolveOrientationLock(unlocked,{}).locked,false);
assert(Object.hasOwn(unlocked,'HomeGbTeamId'));assert.equal(unlocked.HomeGbTeamId,undefined);
const shapePath='./compose/shape/live_shape.ts';
const shape=await import(shapePath),requiredShape=require(shapePath);
const shapeExports=['applyLiveShape','filterMultiPlatform','preserveInitialOddsFromSources','refreshBetNames','sortBets','stripOrphanPlatforms','trimMapZeroLive'];
assert.deepEqual(Object.keys(shape).sort(),shapeExports.sort());
for(const key of shapeExports)assert.equal(shape[key],requiredShape[key]);
assert(!fs.existsSync(new URL('./compose/shape/live_shape.js',import.meta.url)));
await assert.rejects(import('./compose/shape/live_shape.js'),{code:'ERR_MODULE_NOT_FOUND'});
assert.throws(()=>require('./compose/shape/live_shape.js'),{code:'MODULE_NOT_FOUND'});
const obSource={HomeOdds:2,AwayOdds:3},raySource={HomeOdds:4,AwayOdds:5};
const shapeRows=[{ID:'17',Round:1,Title:'A vs B',Matchs:{OB:'ob1',RAY:'gone'},Bets:[{Map:0,Sources:{OB:obSource,RAY:raySource}}]}];
assert.equal(shape.applyLiveShape(shapeRows,{matches:{OB:{ob1:{SourceMatchID:'ob1'}}}}),shapeRows);
assert.equal(shapeRows[0].Bets[0].Sources.OB,obSource);
assert.equal(shapeRows[0].Bets[0].InitialHomeOdds,4);assert.equal(shapeRows[0].Bets[0].MatchID,17);
const invariantPath='./compose/invariants.ts';
const invariants=await import(invariantPath),requiredInvariants=require(invariantPath);
const invariantExports=['checkHomeSlotConsistency','checkReverseSubsetOfSources','checkBetsWithinPeriods','resolveOidToGb','checkNotSamePhysicalSide','checkSourcesMatchLockTeams','checkUnlockedEmpty'];
assert.deepEqual(Object.keys(invariants).sort(),invariantExports.sort());
for(const name of invariantExports)assert.equal(invariants[name],requiredInvariants[name]);
assert(!fs.existsSync(new URL('./compose/invariants.js',import.meta.url)));
await assert.rejects(import('./compose/invariants.js'),{code:'ERR_MODULE_NOT_FOUND'});
assert.throws(()=>require('./compose/invariants.js'),{code:'MODULE_NOT_FOUND'});
const source=Object.freeze({HomeID:'h',AwayID:'a'});
const invariantRow=Object.freeze({ID:7,Reverse:Object.freeze(['OB']),_periods:Object.freeze([0]),Bets:Object.freeze([Object.freeze({Map:0,Sources:Object.freeze({OB:source})})])});
assert.equal(invariants.checkBetsWithinPeriods(invariantRow).ok,true);
assert.equal(invariants.checkReverseSubsetOfSources(invariantRow).ok,true);
assert.equal(invariants.checkHomeSlotConsistency(invariantRow,{'OB:0':{HomeID:'a',AwayID:'h'}}).ok,true);
assert.deepEqual(invariants.checkBetsWithinPeriods(undefined),{ok:true,violations:[],skipped:true});
const {setTeamPlugin}=await import('@changmen/match-identity/teams/team_key.js');
setTeamPlugin({lookupById(_platform,id){return id==='venue-h'?'gb-h':null;}});
assert.equal(invariants.resolveOidToGb('OB','h',source,{HomeID:'venue-h'}),'gb-h');
setTeamPlugin(null);
const gameUiPath='./lib/game_ui.ts',gameUi=await import(gameUiPath),requiredGameUi=require(gameUiPath);
assert.deepEqual(Object.keys(gameUi).sort(),['getGameCodeForPlatformId','resolveUiGame']);
for(const name of Object.keys(gameUi))assert.equal(gameUi[name],requiredGameUi[name]);
const sharedCatalog=await import('@changmen/shared/catalog/game_catalog');
assert.equal(gameUi.getGameCodeForPlatformId,sharedCatalog.getGameCodeForPlatformId);
assert(!fs.existsSync(new URL('./lib/game_ui.js',import.meta.url)));
await assert.rejects(import('./lib/game_ui.js'),{code:'ERR_MODULE_NOT_FOUND'});
assert.throws(()=>require('./lib/game_ui.js'),{code:'MODULE_NOT_FOUND'});
assert.deepEqual(gameUi.resolveUiGame('RAY',140),{code:'cs2',name:'CS:GO'});
assert.deepEqual(gameUi.resolveUiGame('Polymarket','nba'),{code:'nba',name:'美职篮'});
assert.equal(gameUi.resolveUiGame('RAY','missing'),null);
const buckets={'OB:m':[{SourceBetID:1,SourceHomeID:2,SourceAwayID:3,HomeOdds:'1.2349',AwayOdds:2,BetName:'[全场]-获胜'}]};
assert.equal(esm.rawSourceForMap('OB','m',0,buckets).HomeOdds,1.235);
assert.equal(esm.sourceFromBet('Polymarket',buckets['OB:m'][0]).HomeOdds,1.234);
assert.equal(networkAttempts,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node shares typed write/lifecycle entries and imports without DB/network", () => {
  const source = `
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import {createRequire,registerHooks} from 'node:module';
let networkAttempts=0,externalAttempts=0;
const blocked=()=>{networkAttempts++;throw Error('Network forbidden in write payload smoke test');};
globalThis.fetch=blocked;net.Socket.prototype.connect=blocked;
registerHooks({resolve(spec,context,next){
 if(spec.startsWith('@changmen/')){externalAttempts++;throw Error('Runtime workspace imports forbidden in write payload smoke test');}
 return next(spec,context);
}});
const require=createRequire(import.meta.url),path='./compose/write_payload.ts';
const esm=await import(path),cjs=require(path);
assert.deepEqual(Object.keys(esm).sort(),['clientMatchWriteRow','gbTeamIdForWrite']);
for(const name of Object.keys(esm))assert.equal(esm[name],cjs[name]);
assert(!fs.existsSync(new URL('./compose/write_payload.js',import.meta.url)));
await assert.rejects(import('./compose/write_payload.js'),{code:'ERR_MODULE_NOT_FOUND'});
assert.throws(()=>require('./compose/write_payload.js'),{code:'MODULE_NOT_FOUND'});
const bets=Object.freeze([{Map:0}]),matchs=Object.freeze({OB:'o'}),reverse=Object.freeze(['OB']);
const row=Object.freeze({ID:'7',HomeGbTeamId:'h',AwayGbTeamId:'a',Bets:bets,Matchs:matchs,Reverse:reverse});
const payload=esm.clientMatchWriteRow(row,123,{endedAt:'invalid'});
assert.equal(payload.id,7);assert.equal(payload.ended_at,123);
assert.equal(payload.bets,bets);assert.equal(payload.matchs,matchs);assert.equal(payload.reverse,reverse);
assert.equal(payload.home_gb_team_id,'h');
assert.equal(esm.gbTeamIdForWrite({_clearGbLock:'0'},'home'),0);
assert.equal(esm.gbTeamIdForWrite({},'away'),null);
const lifecyclePath='./lib/match_lifecycle.ts';
const lifecycleEsm=await import(lifecyclePath),lifecycleCjs=require(lifecyclePath);
const lifecycleExports=['buildEndedSourceOwners','isEndedClientMatch','matchingPlatformSources'];
assert.deepEqual(Object.keys(lifecycleEsm).sort(),lifecycleExports.sort());
for(const name of lifecycleExports)assert.equal(lifecycleEsm[name],lifecycleCjs[name]);
assert(!fs.existsSync(new URL('./lib/match_lifecycle.js',import.meta.url)));
assert(!fs.existsSync(new URL('./lib/match_lifecycle.d.ts',import.meta.url)));
await assert.rejects(import('./lib/match_lifecycle.js'),{code:'ERR_MODULE_NOT_FOUND'});
assert.throws(()=>require('./lib/match_lifecycle.js'),{code:'MODULE_NOT_FOUND'});
const native=Object.freeze({source_match_id:'o',ClientMatchId:'8',metadata:Object.freeze({keep:true})});
const history=Object.freeze([Object.freeze({id:7,ended_at:0,matchs:Object.freeze({OB:'o'})}),Object.freeze({id:8})]);
assert.deepEqual([...lifecycleEsm.buildEndedSourceOwners(history)],[['OB:o',7]]);
const view=lifecycleEsm.matchingPlatformSources(Object.freeze({OB:Object.freeze({key:native})}),history);
assert.equal(view.OB.key,native);assert.equal(view.OB.key.metadata,native.metadata);
assert.equal(networkAttempts,0);assert.equal(externalAttempts,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});

test("native Node shares typed composer entries with only the config DB constant stubbed", () => {
  const source = `
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import {createRequire,registerHooks} from 'node:module';
let networkAttempts=0,dbStubs=0;
const blocked=()=>{networkAttempts++;throw Error('Network forbidden in structure smoke test');};
globalThis.fetch=blocked;net.Socket.prototype.connect=blocked;
// config.js imports one DB constant. Keep the actual configuration code while
// preventing the database module (and its environment/connection setup) loading.
registerHooks({resolve(spec,context,next){
 if(spec==='@changmen/db'){dbStubs++;return {url:'data:text/javascript,export const DEFAULT_CLIENT_MATCH_ARCHIVE_INTERVAL_MS=3600000;',shortCircuit:true};}
 return next(spec,context);
}});
const require=createRequire(import.meta.url),path='./compose/structure/resolve_structure.ts';
const esm=await import(path),cjs=require(path);
const exports=['liveRound','refreshRoundsFromTimers','applyObLiveRoundGate','resolveRowBo','collectPeriods','resolveRowStructure','resolveMatchStructure'];
assert.deepEqual(Object.keys(esm).sort(),exports.sort());
for(const key of exports)assert.equal(esm[key],cjs[key]);
assert(!fs.existsSync(new URL('./compose/structure/resolve_structure.js',import.meta.url)));
await assert.rejects(import('./compose/structure/resolve_structure.js'),{code:'ERR_MODULE_NOT_FOUND'});
assert.throws(()=>require('./compose/structure/resolve_structure.js'),{code:'MODULE_NOT_FOUND'});
const rows=[{Matchs:{OB:'o'},Round:0,metadata:{keep:true}}],row=rows[0],metadata=row.metadata;
assert.equal(esm.resolveMatchStructure(rows,{matches:{OB:{o:{BO:'3',IsLive:2}}},timers:{OB:{timer:[{MatchID:'o',roundId:'3',RoundStart:'42'}]}}}),rows);
assert.equal(rows[0],row);assert.equal(row.metadata,metadata);
assert.deepEqual([row.Round,row.RoundStart,row.BO,row._deciderMap,row._periods],[3,42,3,3,[0,3]]);
process.env.COMPOSER_PB_ROTNUM_COLLAPSE='0';
const pb={Matchs:{PB:'p'},_pbSiblingSourceMatchIds:['s']},bets={'PB:p':[{Map:1}],'PB:s':[{Map:3}]};
assert.deepEqual(esm.collectPeriods(pb,bets),[0,1]);
delete process.env.COMPOSER_PB_ROTNUM_COLLAPSE;
assert.deepEqual(esm.collectPeriods(pb,bets),[0,1,3]);
const config=await import('./lib/config.ts');
const publicConfig=await import('@changmen/matcher/lib/config.js'),requiredConfig=require('@changmen/matcher/lib/config.js');
assert.equal(publicConfig,config);
for(const name of Object.keys(config))assert.equal(publicConfig[name],requiredConfig[name]);
const authConfig=await import('./lib/auth_config.ts');
assert.equal(config.isMatcherSkipAuthEnabled,authConfig.isMatcherSkipAuthEnabled);
assert.equal(authConfig.isMatcherSkipAuthEnabled,require('./lib/auth_config.ts').isMatcherSkipAuthEnabled);
for(const oldPath of ['./lib/config.js','./lib/auth_config.js']){
 assert(!fs.existsSync(new URL(oldPath,import.meta.url)));
 await assert.rejects(import(oldPath),{code:'ERR_MODULE_NOT_FOUND'});
 assert.throws(()=>require(oldPath),{code:'MODULE_NOT_FOUND'});
}
assert(!fs.existsSync(new URL('./lib/config.d.ts',import.meta.url)));
await assert.rejects(import('@changmen/matcher/lib/config.ts'),{code:'ERR_PACKAGE_PATH_NOT_EXPORTED'});
for(const name of ['MATCHER_INTERVAL_MS','MATCHER_CLIENT_MATCH_ARCHIVE_INTERVAL_MS','MATCHER_UI_PORT','COMPOSER_INTERVAL_MS','COMPOSER_ARCHIVE_INTERVAL_MS'])assert.equal(typeof config[name],'number');
for(const name of ['isMatcherSkipAuthEnabled','isMatcherProduction','isComposerWriteEnabled','isComposerStickyOrientation','isComposerForceReanchor','isComposerPbRotnumCollapse'])assert.equal(typeof config[name](),'boolean');
const projectionPath='./compose/sides/project_sources.ts';
const projection=await import(projectionPath),requiredProjection=require(projectionPath);
const projectionExports=['normalizeOverrideMode','applyOverride','betHasOdds','resolveRawSourceForMap','projectPlatformSource','projectClientMatchSides','projectList'];
assert.deepEqual(Object.keys(projection).sort(),projectionExports.sort());
for(const name of projectionExports)assert.equal(projection[name],requiredProjection[name]);
assert(!fs.existsSync(new URL('./compose/sides/project_sources.js',import.meta.url)));
await assert.rejects(import('./compose/sides/project_sources.js'),{code:'ERR_MODULE_NOT_FOUND'});
assert.throws(()=>require('./compose/sides/project_sources.js'),{code:'MODULE_NOT_FOUND'});
const projectedRow={ID:'7',Title:'Alpha vs Beta',Matchs:{OB:'o',Polymarket:'p'},Round:3};
const saved=(h,a)=>({Map:0,SourceBetID:'bet',SourceHomeID:h,SourceAwayID:a,HomeOdds:'1.2349',AwayOdds:2,BetName:'[全场]-获胜'});
const projected=projection.projectClientMatchSides(projectedRow,{
 matches:{OB:{o:{Home:'Alpha',Away:'Beta',BO:3}},Polymarket:{p:{Home:'Beta',Away:'Alpha'}}},
 bets:{'OB:o':[saved('oh','oa')],'Polymarket:p':[saved('ph','pa')]},
 existingRow:{home_gb_team_id:'h',away_gb_team_id:'a'},
});
assert.equal(projected.locked,true);
assert.equal(projectedRow.Bets.find(b=>b.Map===0).Sources.Polymarket,undefined);
assert.equal(projectedRow.Bets.find(b=>b.Map===3).Sources.Polymarket.HomeID,'pa');
assert.equal(projectedRow.Bets.find(b=>b.Map===3).Sources.Polymarket.HomeOdds,2);
assert.equal(projectedRow.Bets.find(b=>b.Map===3).Sources.Polymarket.AwayOdds,1.234);
assert.deepEqual(projected.reverse,['Polymarket']);assert.equal(projected.reverse,projectedRow.Reverse);
const endedPath='./compose/shape/ended_filter.ts';
const ended=await import(endedPath),requiredEnded=require(endedPath);
const endedExports=['ALL_SOURCES_GONE_MS','allMapBetsClosed','allPlatformSourcesGone','pmSportMatchesLink','isClientMatchPmEnded','buildEndedSourceTombstones','buildEndedPmSportByPolymarketLink','isClientMatchEnded','buildPmSportByClientId','filterActiveClientMatches','buildEndedAtByClientId'];
assert.deepEqual(Object.keys(ended).sort(),endedExports.sort());
for(const name of endedExports)assert.equal(ended[name],requiredEnded[name]);
assert(!fs.existsSync(new URL('./compose/shape/ended_filter.js',import.meta.url)));
await assert.rejects(import('./compose/shape/ended_filter.js'),{code:'ERR_MODULE_NOT_FOUND'});
assert.throws(()=>require('./compose/shape/ended_filter.js'),{code:'MODULE_NOT_FOUND'});
const now=1800000000000,live=Object.freeze({ID:1,StartTime:now+1}),gone=Object.freeze({ID:2,StartTime:now-ended.ALL_SOURCES_GONE_MS});
const partition=ended.filterActiveClientMatches(Object.freeze([live,gone,live]),{now});
assert.deepEqual(partition,{list:[live,live],endedList:[gone],endedCount:1});
assert.equal(partition.list[0],live);assert.equal(partition.endedList[0],gone);
assert.equal(ended.isClientMatchEnded({StartTime:now,Round:2,Matchs:{Polymarket:'p',OB:'o'}},{OB:{o:{IsLive:2}}},{},now,{slug:'p',ended:true}),true);
const lifecycle=await import('./lib/match_lifecycle.ts');
assert.equal(lifecycle.isEndedClientMatch({ended_at:0}),true);
const history=[{id:1,ended_at:0,matchs:{OB:'o'}}],native={SourceMatchID:'o',tag:'keep'};
assert.deepEqual([...lifecycle.buildEndedSourceOwners(history)],[['OB:o',1]]);
assert.deepEqual(lifecycle.matchingPlatformSources({OB:{o:native}},history),{OB:{}});
const restored=lifecycle.matchingPlatformSources({OB:{o:native}},[...history,{id:2,matchs:{OB:'o'}}]);
assert.equal(restored.OB.o,native);
assert.equal(dbStubs,1);assert.equal(networkAttempts,0);
`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", timeout: 15000, windowsHide: true,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
});
