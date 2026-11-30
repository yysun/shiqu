// 使用隔离夹具验证真实生产流程，保持适配器契约可独立快速运行。
import test from 'node:test';

import assert from 'node:assert/strict';
import path from 'node:path';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';

import {productionFixture,until} from './fixtures/production.mjs';
import {liveReaderProvider} from '../server/app.ts';
import {ReaderProductionCoordinator} from '../server/reader-production.ts';
import {executeHeadless} from '../server/headless-cli.ts';
import {SystemSettingsStore} from '../server/system-settings.ts';
import {effectiveProviderVariables} from '../server/cli-setup.ts';

test('production queue draws every frame through the separate image provider and keeps text on the text provider',async t=>{
 const f=await productionFixture(t,'codex',{},{imageProvider:'gemini'}),id=await f.create();
 f.control.hold=false;await f.demand(id);await until(async()=>(await f.read(id)).ready===7);
 assert.equal(f.control.calls.length,7);assert.ok(f.control.calls.every(call=>call.via==='gemini'));
 assert.deepEqual([...f.control.textVia],['codex']);assert.equal(f.control.dagCalls.filter(name=>name==='storyboard').length,1);
});


test('saved provider snapshots keep an in-flight image and its timeout while new jobs wait through readonly',async t=>{
 const f=await productionFixture(t,'codex');f.app.stopGeneration();await f.app.services.production.close();
 let variables={SHIQU_AI_PROVIDER:'codex',CODEX_MODEL:'old-model'};const models=[];
 const live=liveReaderProvider(variables,()=>variables,values=>{
  const model=values.CODEX_MODEL,base=f.generation;
  return {...base,generationTimeoutMs:()=>model==='old-model'?111000:222000,safeError:error=>model+': '+base.safeError(error),generator(){const generator=base.generator();return {...generator,async image(...args){models.push(model);return generator.image(...args);}};}};
 });
 const coordinator=new ReaderProductionCoordinator(f.app.services.database,live,f.media,{tickMs:1});f.coordinators.push(coordinator);f.app.services.production=coordinator;
 const id=await f.create();await f.demand(id);await until(()=>f.control.calls.length===1);
 const pending=await f.read(id);assert.equal(pending.generationProgress.timeoutAt-pending.generationProgress.startedAt,111000);
 variables={SHIQU_AI_PROVIDER:'readonly',CODEX_MODEL:'new-model'};
 const changed=await f.read(id);assert.equal(changed.generationProgress.timeoutAt-changed.generationProgress.startedAt,111000);
 f.control.calls[0].resolve();await until(async()=>(await f.read(id)).ready===1);
 const jobs=await coordinator.queue.jobs(id,f.app.services.ownerId);const queued=jobs.filter(job=>job.kind==='dag-draw'&&job.state==='queued');assert.ok(queued.every(job=>job.attempts===0));assert.deepEqual(models,['old-model']);
 variables={SHIQU_AI_PROVIDER:'codex',CODEX_MODEL:'new-model'};f.control.hold=false;
 await until(async()=>(await f.read(id)).ready===8);
 assert.equal(models[0],'old-model');assert.ok(models.slice(1).every(model=>model==='new-model'));assert.equal(models.length,8,'a background story draws every frame');
});

for(const base of ['http://127.0.0.1:11434/v1','https://compatible-model.example.test/service/v1'])test(`OpenAI 兼容文字完成审片后等待绘图授权（${new URL(base).protocol}）`,async t=>{
 const directory=await mkdtemp(path.join(tmpdir(),'shiqu compatible flow '));
 const store=new SystemSettingsStore(path.join(directory,'settings','desktop.sqlite'),path.join(directory,'library'));
 t.after(async()=>{store.close();await rm(directory,{recursive:true,force:true});});
 const remote=base.startsWith('https:'),secret='fixture-private-compatible';
 store.save({provider:'local',providerConfigured:true,localModel:'fixture:local',localModelBaseUrl:base},remote?{provider:'local',value:secret}:undefined);
 const resolve=()=>effectiveProviderVariables(store,{SHIQU_LOCAL_API_KEY:'legacy-key',OPENAI_API_KEY:'unrelated-key'});
 let variables=resolve();
 const f=await productionFixture(t,'local',variables,{liveVariables:()=>variables}),id=crypto.randomUUID();
 const created=await f.app.handle(new Request('http://localhost/api/reader/sessions',{method:'POST',body:JSON.stringify({requestId:id,original:{kind:'original',title:'庄周梦蝶',text:'庄周在柳下睡着，梦见自己化为蝴蝶。醒来后，他记得梦里的自在，心中仍有疑问。'}})}),true);
 assert.equal(created.status,201);
 f.control.hold=false;await f.json(`sessions/${id}/production-control`,'POST',{action:'resume'});await f.demand(id);
 await until(async()=>(await f.read(id)).intake?.phase==='confirming');
 const {intake}=await f.read(id);
 await f.json(`sessions/${id}/setup`,'POST',{action:'confirm',requestId:crypto.randomUUID(),generation:intake.generation,draftToken:intake.draftToken,settings:{...intake.draft,length:4}});
 await until(async()=>(await f.read(id)).lifecycle.review==='approved');
 assert.deepEqual([...f.control.textVia],['local']);assert.equal(f.control.calls.length,0);
 assert.deepEqual(f.control.compatibleRequests.map(call=>call.url),Array(f.control.compatibleRequests.length).fill(base+'/chat/completions'));
 assert.ok(f.control.compatibleRequests.every(call=>call.redirect==='error'&&call.authorization===(remote?'Bearer '+secret:null)));
 assert.ok(!JSON.stringify(await f.read(id)).includes(secret));
 assert.equal((await f.read(id)).lifecycle.service,'snapshot-unavailable');
 variables={...variables,SHIQU_IMAGE_PROVIDER:'gemini',GEMINI_API_KEY:'controlled'};
 await f.restart();await f.demand(id);await f.app.services.production.tick();assert.equal(f.control.calls.length,0);
 await f.json(`sessions/${id}/production-control`,'POST',{action:'apply-model'});
 assert.equal((await f.read(id)).generationControl,'paused');
 await f.app.services.production.tick();assert.equal(f.control.calls.length,0);
 const previousReviews=f.control.reviews.length;
 await f.json(`sessions/${id}/production-control`,'POST',{action:'resume'});
 await until(async()=>(await f.read(id)).ready===4);
 assert.ok(f.control.calls.every(call=>call.via==='gemini'));assert.equal(f.control.reviews.length,previousReviews);
});

test('Claude API 在正式流程保存分镜并通过审片与修订，绘图保持待配置',async t=>{
 const variables={SHIQU_AI_PROVIDER:'claude-api',ANTHROPIC_TEXT_MODEL:'claude-fixture',ANTHROPIC_API_KEY:'controlled-claude-api'};
 const f=await productionFixture(t,'claude-api',variables,{liveVariables:()=>variables}),id=crypto.randomUUID();
 const created=await f.app.handle(new Request('http://localhost/api/reader/sessions',{method:'POST',body:JSON.stringify({requestId:id,original:{kind:'original',title:'庄周梦蝶',text:'庄周在柳下睡着，梦见自己化为蝴蝶，醒来后还记得梦中的自在。'}})}),true);
 assert.equal(created.status,201);
 f.control.beforeText=(name)=>name==='review'&&f.control.reviews.length===1?{
  issues:[{page:2,category:'caption',problem:'配文没有交代庄周醒来',instruction:'补写醒来的动作',requiresReplan:false}],
 }:undefined;
 await f.json(`sessions/${id}/production-control`,'POST',{action:'resume'});await f.demand(id);
 await until(async()=>(await f.read(id)).intake?.phase==='confirming');
 const {intake}=await f.read(id);
 await f.json(`sessions/${id}/setup`,'POST',{action:'confirm',requestId:crypto.randomUUID(),generation:intake.generation,draftToken:intake.draftToken,settings:{...intake.draft,length:4,acceptancePrompt:''}});
 await until(async()=>(await f.read(id)).lifecycle.review==='approved');
 assert.deepEqual([...f.control.textVia],['claude-api']);assert.equal(f.control.reviews.length,2);
 assert.equal(f.control.dagCalls.filter(name=>name==='sceneRepair').length,1);
 assert.equal((await f.read(id)).lifecycle.service,'snapshot-unavailable');assert.equal(f.control.calls.length,0);
});

test('已保存的 DeepSeek 完成文字审核，旧无图快照首次换图等待继续授权',async t=>{
 const directory=await mkdtemp(path.join(tmpdir(),'shiqu saved deepseek '));
 const store=new SystemSettingsStore(path.join(directory,'settings','desktop.sqlite'),path.join(directory,'library'));
 t.after(async()=>{store.close();await rm(directory,{recursive:true,force:true});});
 store.save({provider:'deepseek',deepSeekTextModel:'deepseek-pro',imageProvider:'openai'},{provider:'deepseek',value:'controlled'});
 const readVariables=()=>effectiveProviderVariables(store,{});
 const f=await productionFixture(t,'deepseek',readVariables(),{liveVariables:readVariables}),id=crypto.randomUUID();
 const created=await f.app.handle(new Request('http://localhost/api/reader/sessions',{method:'POST',body:JSON.stringify({requestId:id,original:{kind:'original',title:'庄周梦蝶',text:'庄周在柳下睡着，梦见自己化为蝴蝶。醒来后，他记得梦里的自在，心中仍有疑问。'}})}),true);
 assert.equal(created.status,201);
 await f.json(`sessions/${id}/production-control`,'POST',{action:'resume'});await f.demand(id);
 await until(async()=>(await f.read(id)).intake?.phase==='confirming');
 store.save({imageProvider:null});
 const {intake}=await f.read(id);
 await f.json(`sessions/${id}/setup`,'POST',{action:'confirm',requestId:crypto.randomUUID(),generation:intake.generation,draftToken:intake.draftToken,settings:{...intake.draft,length:4}});
 await until(async()=>(await f.read(id)).lifecycle.review==='approved');
 assert.deepEqual([...f.control.textVia],['deepseek']);assert.equal(f.control.calls.length,0);
 const reviewed=await f.read(id);
 assert.ok(reviewed.story.generationModels.some(entry=>entry.model==='deepseek-pro'));
 const oldSnapshot=JSON.stringify({provider:'deepseek',models:{image:null}});
 await f.app.services.database.prepare("UPDATE stories SET document=json_set(document,'$.dag.modelSnapshot',json(?)) WHERE id=?").bind(oldSnapshot,id).run();
 store.save({imageProvider:'openai'},{provider:'openai',value:'controlled-image'});
 await f.restart();await f.demand(id);await f.app.services.production.tick();
 assert.equal(f.control.calls.length,0);
 await f.json(`sessions/${id}/production-control`,'POST',{action:'apply-model'});
 assert.equal((await f.read(id)).generationControl,'paused');
 await f.app.services.production.tick();assert.equal(f.control.calls.length,0);
 const reviewCount=f.control.reviews.length;
 await f.json(`sessions/${id}/production-control`,'POST',{action:'resume'});
 await until(async()=>(await f.read(id)).ready===4);
 assert.ok(f.control.calls.every(call=>call.via==='openai'));assert.equal(f.control.reviews.length,reviewCount);
});

test('浏览器可先完成本地文字，切换后独立 CLI 仍用版本的绘图密钥',async t=>{
 const variables={SHIQU_AI_PROVIDER:'local',SHIQU_LOCAL_MODEL:'fixture:local',SHIQU_IMAGE_PROVIDER:'gemini'};
 const f=await productionFixture(t,'local',variables,{liveVariables:()=>variables}),id=crypto.randomUUID();
 const created=await f.app.handle(new Request('http://localhost/api/reader/sessions',{method:'POST',body:JSON.stringify({requestId:id,original:{kind:'original',title:'买椟还珠',text:'郑人买下装珠子的木盒，把珠子还给了楚商。'}})}),true);
 assert.equal(created.status,201);assert.equal((await f.app.services.generation.status()).configured,false);
 await f.json(`sessions/${id}/production-control`,'POST',{action:'resume'});await f.demand(id);
 await until(async()=>(await f.read(id)).intake?.phase==='confirming');
 const {intake}=await f.read(id);
 await f.json(`sessions/${id}/setup`,'POST',{action:'confirm',requestId:crypto.randomUUID(),generation:intake.generation,draftToken:intake.draftToken,settings:{...intake.draft,length:4}});
 await until(async()=>(await f.read(id)).lifecycle.review==='approved');
 assert.deepEqual([...f.control.textVia],['local']);assert.equal(f.control.calls.length,0);
 await f.stop();
 const context={home:path.join(f.root,'private-home'),cwd:f.root,host:{directory:f.dataDirectory},variables:{}};
 const cli=(args,input,overrides={})=>executeHeadless(path.resolve(import.meta.dirname,'..'),args,{...context,input,variables:overrides});
 await cli(['config','set'],{settings:{provider:'gemini',providerConfigured:true,imageModel:'retained-image'},key:{provider:'gemini',value:'controlled-retained-key'}});
 await cli(['config','set'],{settings:{provider:'local',localModel:'fixture:local',imageProvider:null}});
 const reviews=f.control.reviews.length;
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  assert.match(String(url),/^https:\/\/generativelanguage.googleapis.com\//);
  assert.equal(new Headers(options.headers).get('x-goog-api-key'),'controlled-retained-key');
  return f.options.transport(url,options);
 });
 const result=await cli(['run',id,'--until','completed','--timeout','10'],undefined,{GEMINI_API_KEY:''});
 assert.equal(result.reason,'completed');assert.equal(result.session.ready,4);assert.equal(f.control.reviews.length,reviews);
 assert.equal(f.control.calls.length,4);
});

test('an image error uses its captured provider after defaults change',async t=>{
 const f=await productionFixture(t,'codex');f.app.stopGeneration();await f.app.services.production.close();let model='old-model';
 const live=liveReaderProvider({SHIQU_AI_PROVIDER:'codex',CODEX_MODEL:model},()=>({SHIQU_AI_PROVIDER:'codex',CODEX_MODEL:model}),values=>({...f.generation,safeError:()=>values.CODEX_MODEL+' failure'}));
 const coordinator=new ReaderProductionCoordinator(f.app.services.database,live,f.media,{tickMs:1});f.coordinators.push(coordinator);f.app.services.production=coordinator;
 const id=await f.create();await f.demand(id);await until(()=>f.control.calls.length===1);model='new-model';await live.status();
 f.control.calls[0].reject(Error('controlled old-image failure'));await until(async()=>(await coordinator.queue.jobs(id,f.app.services.ownerId)).some(job=>job.kind==='dag-draw'&&job.state==='failed'));
 const failed=(await coordinator.queue.jobs(id,f.app.services.ownerId)).find(job=>job.kind==='dag-draw'&&job.state==='failed');assert.equal(failed.error,'old-model failure');
 await coordinator.queue.settle();assert.equal(coordinator.jobProviders.size,0);
});
