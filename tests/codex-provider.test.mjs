// Verify subscription routing, native image validation and subprocess isolation without live inference.
import {PaidDispatchDenied,withPaidDispatch} from '../server/paid-dispatch.ts';
import test from 'node:test';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,chmod,rm,access,readdir,cp,mkdir} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createCodexRunner,CodexError,codexEnvironment,stopCodexProcesses} from '../server/codex-runner.ts';
import {createReaderProvider,safeCodexError} from '../server/generation.ts';
import {createApplication} from '../server/app.ts';
import {startDesktop} from '../server/desktop.ts';
import {DatabaseSync} from 'node:sqlite';
import {createServer} from 'node:net';
import {planSchema,selectionSchema} from '../lib/reader-model.ts';

import {png} from './fixtures/images.mjs';
import {settingsFixture} from './fixtures/startup.mjs';
const selection=selectionSchema.parse({bookId:'zhuangzi',storyTitle:'庄周梦蝶',theme:'放下执念',length:8,voice:false});
const plan={title:'庄周梦蝶',summary:'梦醒之后',sourceReference:'《庄子·齐物论》庄周梦蝶',adaptationNote:'现代改编',reflection:'谁在梦中？',characters:'An adult Chinese philosopher in a plain linen robe in ancient China.',pages:Array.from({length:8},()=>({caption:'庄周梦见自己成为一只蝴蝶，自由自在地飞来飞去。',prompt:'An adult philosopher dreams of becoming a butterfly in an ancient garden.'}))};
function assets(){const values=new Map();return {values,async get(key){const item=values.get(key);return item?{body:item.bytes,contentType:item.contentType,async arrayBuffer(){return item.bytes.slice().buffer;}}:null;},async put(key,value,{contentType}){values.set(key,{bytes:new Uint8Array(value),contentType});}};}
async function fakeCli(t,mode='text'){
 const root=await mkdtemp(path.join(os.tmpdir(),'shiqu fake codex '));t.after(()=>rm(root,{recursive:true,force:true}));
 const binary=path.join(root,'codex fake.mjs'),capture=path.join(root,'capture.jsonl');
 const script=`#!${process.execPath}
import {createInterface} from 'node:readline';import fs from 'node:fs';
const mode=${JSON.stringify(mode)},capture=${JSON.stringify(capture)};
const override=process.argv.find(arg=>arg.startsWith('model_reasoning_effort=')),effort=override?JSON.parse(override.split('=').slice(1).join('=')):'high';
function log(data){fs.appendFileSync(capture,JSON.stringify(data)+'\\n');}function send(data){process.stdout.write(JSON.stringify(data)+'\\n');}
log({args:process.argv.slice(2),cwd:process.cwd(),pid:process.pid,credentials:{OPENAI_API_KEY:!!process.env.OPENAI_API_KEY,CODEX_API_KEY:!!process.env.CODEX_API_KEY,GEMINI_API_KEY:!!process.env.GEMINI_API_KEY,CODEX_ACCESS_TOKEN:!!process.env.CODEX_ACCESS_TOKEN},home:process.env.CODEX_HOME});
for await(const line of createInterface({input:process.stdin})){
 const m=JSON.parse(line);log(m);if(!m.id)continue;
 let result={};
 if(m.method==='account/read')result={account:mode==='signed-out'?null:{type:mode==='api-key'?'apiKey':'chatgpt'}};
 if(m.method==='config/read')result={config:{model_reasoning_effort:mode==='ignored-effort-config'?'high':effort,...(mode==='configured-model'?{model:'configured-text-model'}:{}),features:Object.fromEntries(process.argv.flatMap((arg,i)=>arg==='--disable'?[[process.argv[i+1],false]]:[])),mcp_servers:{'inherited-private-server':{enabled:true}}}};
 if(m.method==='thread/start')result={thread:{id:'fake-thread'},model:mode==='ignored-model'?'other-model':m.params.model||'test-codex-model',modelProvider:'openai',reasoningEffort:mode==='ignored-effort-thread'?'high':effort};
 if(m.method==='mcpServerStatus/list')result={data:mode==='unsafe'?[{tools:{read_secret:{}}}]:[{name:'inherited-private-server',tools:{}}],nextCursor:null};
 send({id:m.id,result});
 if(m.method==='turn/start'){
  if(mode==='hang')continue;
  if(mode==='large'){process.stdout.write('x'.repeat(33*1024*1024));continue;}
  if(mode==='exit'){process.exit(3);}
  if(mode==='tool'){send({method:'item/started',params:{threadId:'fake-thread',item:{type:'commandExecution'}}});continue;}
  const item=mode==='image'||mode==='path-only'?{type:'imageGeneration',status:'completed',failure:null,savedPath:'/private/secret.png',...(mode==='image'?{result:${JSON.stringify(Buffer.from(png).toString('base64'))}}:{})}:{type:'agentMessage',text:'{"ok":true}'};
  send({method:'item/completed',params:{threadId:'fake-thread',item}});send({method:'turn/completed',params:{threadId:'fake-thread',turn:{id:'fake-turn',status:'completed'}}});
 }
}
`;
 await writeFile(binary,script);await chmod(binary,0o700);
 return {binary,capture,async log(){return (await readFile(capture,'utf8')).trim().split('\n').map(JSON.parse);}};
}
test('runner uses ChatGPT auth, isolated stdin jobs, effective tool restrictions and dynamically disabled MCP',async t=>{
 const fake=await fakeCli(t),runner=createCodexRunner({CODEX_BIN:fake.binary,SHIQU_CODEX_HOME:os.tmpdir()},{environment:{PATH:process.env.PATH,HOME:os.homedir(),OPENAI_API_KEY:'must-not-inherit',CODEX_API_KEY:'must-not-inherit',GEMINI_API_KEY:'must-not-inherit',CODEX_ACCESS_TOKEN:'must-not-inherit'}});
 assert.equal((await runner.status()).configured,true);
 const result=await runner.run({instructions:'Return JSON only',prompt:'private story; $(do-not-execute)',schema:{type:'object'}});assert.equal(result.text,'{"ok":true}');assert.equal(result.model,'test-codex-model');
 const logs=await fake.log(),processes=logs.filter(item=>item.args);
 assert.ok(processes.length>0);assert.ok(processes.every(process=>process.home===os.tmpdir()));
 for(const process of processes){assert.ok(process.args.includes('shell_tool'));assert.ok(process.args.includes('view_image'));assert.ok(process.args.includes('plugins'));assert.ok(process.args.includes('code_mode'));assert.ok(process.args.includes('features.code_mode_host=true'));assert.ok(!process.args.some(arg=>arg.includes('private story')));assert.deepEqual(Object.values(process.credentials),[false,false,false,false]);await assert.rejects(access(process.cwd));}
 const start=logs.find(item=>item.method==='thread/start');assert.equal(start.params.config.mcp_servers['inherited-private-server'].enabled,false);assert.equal(start.params.config.forced_login_method,'chatgpt');assert.equal(start.params.approvalPolicy,'never');assert.equal(start.params.ephemeral,true);
 assert.equal(logs.find(item=>item.method==='turn/start').params.input[0].text,'private story; $(do-not-execute)');
 const ordinary=await fakeCli(t),defaultHome=createCodexRunner({CODEX_BIN:ordinary.binary},{environment:{PATH:process.env.PATH,HOME:os.homedir(),CODEX_HOME:'/legacy-codex-home'}});
 assert.equal((await defaultHome.status()).configured,true);
 assert.equal((await defaultHome.run({instructions:'Return JSON only',prompt:'test'})).model,'test-codex-model');
 const defaults=(await ordinary.log()).filter(item=>item.args);
 assert.ok(defaults.length>0);assert.ok(defaults.every(process=>process.home==='/legacy-codex-home'));
});
test('signed-out and API-key Codex logins never start inference or fall back to an API key',async t=>{
 for(const mode of ['signed-out','api-key']){
  const fake=await fakeCli(t,mode),runner=createCodexRunner({CODEX_BIN:fake.binary});assert.deepEqual(await runner.status(),{configured:false,reason:'CHATGPT_LOGIN_REQUIRED'});
  await assert.rejects(runner.run({instructions:'test',prompt:'test'}),error=>error.message==='CHATGPT_LOGIN_REQUIRED');assert.ok(!(await fake.log()).some(row=>row.method==='turn/start'));
 }
 const missing=createCodexRunner({CODEX_BIN:'/missing/codex'});assert.equal((await missing.status()).reason,'CLI_UNAVAILABLE');
});

test('explicit effort reaches CLI config and thread; omitted or blank effort keeps inherited high',async t=>{
 for(const value of [undefined,'','   ','low','medium','high','xhigh','max',' low ']){
  const fake=await fakeCli(t),effort=value?.trim()||'';
  const runner=createCodexRunner({CODEX_BIN:fake.binary,CODEX_REASONING_EFFORT:value});
  assert.equal((await runner.status()).configured,true);
  await runner.run({instructions:'JSON',prompt:'effort fixture'});
  const rows=await fake.log(),override=rows.find(row=>row.args).args.filter(arg=>arg.startsWith('model_reasoning_effort='));
  assert.deepEqual(override,effort?[`model_reasoning_effort=${JSON.stringify(effort)}`]:[]);
  assert.equal(rows.filter(row=>row.method==='turn/start').length,1,'status must not infer');
 }
});
test('invalid effort fails before spawn and ignored config/thread fail before inference',async t=>{
 for(const value of ['light','LOW','none','minimal','low\n-c injected=true'])assert.throws(()=>createCodexRunner({CODEX_BIN:'/must-not-start',CODEX_REASONING_EFFORT:value}),error=>error.message==='INVALID_REASONING_EFFORT');
 for(const mode of ['ignored-effort-config','ignored-effort-thread']){
  const fake=await fakeCli(t,mode),runner=createCodexRunner({CODEX_BIN:fake.binary,CODEX_REASONING_EFFORT:'low'});
  await assert.rejects(runner.run({instructions:'JSON',prompt:'fixture'}),error=>error.message==='REASONING_EFFORT_UNAVAILABLE');
  assert.ok(!(await fake.log()).some(row=>row.method==='turn/start'));
  if(mode==='ignored-effort-config')assert.equal((await runner.status()).reason,'REASONING_EFFORT_UNAVAILABLE');
 }
 assert.match(safeCodexError(new CodexError('REASONING_EFFORT_UNAVAILABLE')),/推理档位/);
});

test('per-job effort isolates parallel requests and does not change the runner fallback',async t=>{
 const fake=await fakeCli(t),runner=createCodexRunner({CODEX_BIN:fake.binary,CODEX_REASONING_EFFORT:'low'});
 const results=await Promise.all(['medium','high','xhigh'].map(reasoningEffort=>runner.run({instructions:'JSON',prompt:reasoningEffort,reasoningEffort})));
 assert.deepEqual(results.map(result=>result.reasoningEffort),['medium','high','xhigh']);
 assert.equal((await runner.run({instructions:'JSON',prompt:'fallback'})).reasoningEffort,'low');
 const logs=await fake.log(),configs=logs.filter(row=>row.args).map(row=>row.args.find(arg=>arg.startsWith('model_reasoning_effort='))).sort();
 assert.deepEqual(configs,['high','low','medium','xhigh'].map(effort=>`model_reasoning_effort=${JSON.stringify(effort)}`).sort());
 await assert.rejects(runner.run({instructions:'JSON',prompt:'bad',reasoningEffort:'invalid'}),error=>error.message==='INVALID_REASONING_EFFORT');
 const ignored=await fakeCli(t,'ignored-effort-thread');
 await assert.rejects(createCodexRunner({CODEX_BIN:ignored.binary}).run({instructions:'JSON',prompt:'bad',reasoningEffort:'medium'}),error=>error.message==='REASONING_EFFORT_UNAVAILABLE');
 assert.ok(!(await ignored.log()).some(row=>row.method==='turn/start'));
});

test('status exposes the configured text model for cache identity without starting inference',async t=>{
 const fake=await fakeCli(t,'configured-model'),runner=createCodexRunner({CODEX_BIN:fake.binary});
 assert.equal((await runner.status()).model,'configured-text-model');
 const provider=createReaderProvider({SHIQU_AI_PROVIDER:'codex'},assets(),fetch,runner);
 assert.equal((await provider.status()).models.text,'configured-text-model');
 assert.ok(!(await fake.log()).some(row=>row.method==='turn/start'));
 const explicit=createCodexRunner({CODEX_BIN:fake.binary,CODEX_MODEL:'explicit-text-model'});
 assert.equal((await explicit.status()).model,'explicit-text-model');
});

test('text and image jobs wait fifteen minutes without the old five-minute cap; status and shorter limits remain',async t=>{
 const fake=await fakeCli(t),image=await fakeCli(t,'image'),original=setTimeout,delays=[];
 globalThis.setTimeout=(callback,delay,...args)=>{delays.push(delay);return original(callback,delay,...args);};
 try{
  for(const timeoutMs of [180000,300000,900000,1200000]){
   await createCodexRunner({CODEX_BIN:fake.binary}).run({instructions:'JSON',prompt:'storyboard fixture',timeoutMs});
   assert.ok(delays.includes(Math.min(timeoutMs,900000)));delays.length=0;
  }
  for(const [binary,generateImage] of [[fake.binary,false],[image.binary,true]]){
   await createCodexRunner({CODEX_BIN:binary}).run({instructions:'fixture',prompt:'default fixture',generateImage});
   assert.ok(delays.includes(900000));assert.ok(!delays.includes(120000));delays.length=0;
  }
  await createCodexRunner({CODEX_BIN:fake.binary}).status();assert.ok(delays.includes(10000));delays.length=0;
  await createCodexRunner({CODEX_BIN:fake.binary},{timeoutMs:2000}).run({instructions:'JSON',prompt:'storyboard fixture',timeoutMs:900000});
  assert.ok(delays.includes(2000));assert.ok(!delays.includes(900000));
 }finally{globalThis.setTimeout=original;}
});
test('runner rejects unsafe tools, oversized output, process failure and missing image bytes, then removes jobs',async t=>{
 for(const [mode,code] of [['unsafe','UNSAFE_CONFIGURATION'],['tool','UNEXPECTED_TOOL'],['large','OUTPUT_LIMIT'],['exit','PROCESS_EXIT'],['path-only','IMAGE_UNAVAILABLE']]){
  const fake=await fakeCli(t,mode),runner=createCodexRunner({CODEX_BIN:fake.binary},{timeoutMs:5000});
  await assert.rejects(runner.run({instructions:'test',prompt:'test',generateImage:true}),error=>error.message===code,mode);
  const spawned=(await fake.log()).find(row=>row.cwd);await assert.rejects(access(spawned.cwd));
 }
});
test('runner times out a hanging turn and removes its job directory',{timeout:15000},async t=>{
 const fake=await fakeCli(t,'hang'),timeoutMs=2000,runner=createCodexRunner({CODEX_BIN:fake.binary},{timeoutMs});
 const realTimeout=setTimeout;
 t.mock.timers.enable({apis:['setTimeout']});
 const call=runner.run({instructions:'test',prompt:'test',generateImage:true});
 void call.catch(()=>{});
 try{
  // 等子进程进入推理轮次再推进时钟，避免机器忙时把进程启动耗时当成推理超时。
  const deadline=Date.now()+10000;
  let rows=await fake.log().catch(()=>[]);
  while(!rows.some(row=>row.method==='turn/start')){
   assert.ok(Date.now()<deadline,'the fake CLI never received turn/start');
   await new Promise(resolve=>realTimeout(resolve,20));
   rows=await fake.log().catch(()=>[]);
  }
  t.mock.timers.tick(timeoutMs);
  await assert.rejects(call,error=>error instanceof CodexError&&error.message==='TIMEOUT');
  await assert.rejects(access(rows.find(row=>row.cwd).cwd));
 }finally{
  t.mock.timers.reset();
  await stopCodexProcesses();
  await call.catch(()=>{});
 }
});
test('stopping Codex processes rejects the in-flight call, which is how a desktop quit reaches the queue',async t=>{
 const fake=await fakeCli(t,'hang'),runner=createCodexRunner({CODEX_BIN:fake.binary},{timeoutMs:60000});
 const call=runner.run({instructions:'test',prompt:'test',generateImage:true}),rejected=assert.rejects(call,error=>error instanceof CodexError&&error.message==='PROCESS_EXIT');
 const end=Date.now()+10000;while(!(await fake.log().catch(()=>[])).some(row=>row.method==='turn/start')){assert.ok(Date.now()<end);await new Promise(resolve=>setTimeout(resolve,20));}
 await stopCodexProcesses();await rejected;
});

test('a real desktop quit during Codex work is recorded as an interruption, not a provider failure',async t=>{
 const fake=await fakeCli(t,'hang'),root=await mkdtemp(path.join(os.tmpdir(),'shiqu desktop quit '));t.after(()=>rm(root,{recursive:true,force:true}));
 await cp('drizzle',path.join(root,'drizzle'),{recursive:true});await mkdir(path.join(root,'docker'));await cp('docker/seed.sql',path.join(root,'docker/seed.sql'));
 await mkdir(path.join(root,'dist/client'),{recursive:true});await writeFile(path.join(root,'dist/client/index.html'),'<html></html>');
 const socket=createServer();await new Promise(resolve=>socket.listen(0,'127.0.0.1',resolve));const port=socket.address().port;await new Promise(resolve=>socket.close(resolve));
 const dataDirectory=path.join(root,'library'),running=await startDesktop({nodePath:process.execPath,dataDirectory,port,internetEnabled:false,cloudflaredPath:'',provider:'codex',textModel:'gemini-3.8-flash',imageModel:'gemini-nano-banana-2.1',codexPath:fake.binary,codexModel:'',codexHome:path.join(root,'codex')},'',root);
 t.after(()=>running.stop());
 const id=crypto.randomUUID(),origin=new URL(running.status.url).origin,created=await fetch(origin+'/api/reader/sessions',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify({requestId:id,selection:{...selection,bookId:'other',customBook:'一本未收录的书'}})});assert.equal(created.status,201);
 const seed=new DatabaseSync(path.join(dataDirectory,'shiqu.sqlite'));seed.prepare("UPDATE stories SET document=json_set(document,'$.original',json(?)),production_complete=0 WHERE id=?").run(JSON.stringify({title:'《未收录书》选篇',text:'一个人在梦中经历变化，醒来后重新思考眼前的处境。',url:'https://example.org/pinned',kind:'passage',provider:'fixture',retrievedAt:'2026-11-01'}),id);seed.close();
 const end=Date.now()+15000;while(!(await fake.log().catch(()=>[])).some(row=>row.method==='turn/start')){assert.ok(Date.now()<end,'Codex work never started: '+JSON.stringify(await(await fetch(origin+'/api/reader/sessions/'+id)).json()).slice(0,400));await new Promise(resolve=>setTimeout(resolve,20));}
 await running.stop();
 const saved=new DatabaseSync(path.join(dataDirectory,'shiqu.sqlite'));t.after(()=>saved.close());
 const job=saved.prepare('SELECT id,state,interrupted,error FROM production_jobs WHERE session_id=?').get(id);
 assert.equal(job.state,'failed');assert.equal(job.interrupted,1,'A restart can resume this job');assert.doesNotMatch(job.error,/订阅|登录/);
 const fault=saved.prepare('SELECT kind,state,job_id FROM production_faults WHERE session_id=?').get(id);
 assert.deepEqual({...fault},{kind:'interrupted',state:'pending',job_id:job.id});
});

test('runner accepts native image bytes and attaches the first scene without reading returned paths',async t=>{
 const fake=await fakeCli(t,'image'),runner=createCodexRunner({CODEX_BIN:fake.binary});
 const result=await runner.run({instructions:'image only',prompt:'scene',image:{bytes:png,contentType:'image/png'},generateImage:true});assert.deepEqual(Buffer.from(result.image,'base64'),Buffer.from(png));
 const turn=(await fake.log()).find(row=>row.method==='turn/start');assert.equal(turn.params.input[1].type,'image');assert.match(turn.params.input[1].url,/^data:image\/png;base64,/);
});
test('provider defaults to Gemini, rejects invalid config and uses Codex for all generation with no Gemini calls',async()=>{
 const store=assets();assert.equal((await createReaderProvider({},store,fetch).status()).provider,'gemini');assert.equal((await createReaderProvider({},store,fetch).status()).configured,false);
 assert.throws(()=>createReaderProvider({SHIQU_AI_PROVIDER:'invalid'},store,fetch),/SHIQU_AI_PROVIDER/);
 const jobs=[];const runner={async status(){return {configured:true};},async run(job){jobs.push(job);return {text:JSON.stringify(job.schema?.properties?.stories?{stories:[{title:'庄周梦蝶',description:'梦醒后的疑问'}],note:''}:plan),image:job.generateImage?Buffer.from(png).toString('base64'):null,model:'actual-codex',requestId:'turn',usage:{totalTokens:10}};}};
 const provider=createReaderProvider({SHIQU_AI_PROVIDER:'codex',GEMINI_API_KEY:'do-not-use'},store,async()=>{assert.fail('No Gemini request');},runner);
 assert.equal((await provider.status()).configured,true);assert.equal((await provider.suggestions(selection,[])).stories.length,1);
 const generator=provider.generator(),generated=await generator.textCall('plan','指令',{},{type:'object',properties:{title:{type:'string'}},additionalProperties:false},4096);assert.equal(generated.model,'actual-codex');
 assert.equal(jobs.at(-1).timeoutMs,900000);assert.equal(jobs[0].timeoutMs,900000);
 await generator.image(plan,0,'story','',selection.artStyle,'quiet narration');await generator.image(plan,1,'story','/api/reader/media/story/0.png',selection.artStyle,'quiet narration');
 assert.ok(store.values.has('reader/story/1.png'));assert.equal(jobs.at(-1).image.contentType,'image/png');assert.match(jobs.at(-1).prompt,/quiet narration/);assert.match(jobs.at(-1).prompt,/Art direction/);
 assert.equal(jobs.at(-1).timeoutMs,undefined);
 await assert.rejects(provider.suggestions({...selection,bookId:'other',customBook:'http://127.0.0.1/private'},[]),error=>error.status===400);
 await assert.rejects(generator.image(plan,1,'story','/api/reader/media/other/not-anchor.png'),/INVALID_ANCHOR/);
 const before=jobs.length;assert.equal((await provider.suggestions(selection,['庄周梦蝶'])).stories.length,0);assert.equal(jobs.length,before+1);
});
test('invalid Codex JSON and non-image results never reach storage or another provider',async()=>{
 for(const mode of ['json','image']){
  const store=assets(),runner={async status(){return {configured:true};},async run(){return {text:mode==='json'?'invalid':JSON.stringify({...plan,pages:plan.pages.slice(0,7)}),image:'dGV4dA==',model:'test',requestId:'test',usage:null};}};
  const provider=createReaderProvider({SHIQU_AI_PROVIDER:'codex'},store,async()=>assert.fail('No fallback'),runner),generator=provider.generator();
  if(mode==='image')await assert.rejects(generator.image(plan,0,'story',''),/INVALID_IMAGE/);else await assert.rejects(generator.textCall('plan','指令',{},{type:'object',properties:{},additionalProperties:false},4096));
  assert.equal(store.values.size,0);
 }
 const message=safeCodexError(new Error('secret-token-and-prompt'));
 assert.match(message,/未通过格式或内容校验/);
 assert.doesNotMatch(message,/secret-token|prompt|额度|登录/);
});
test('REST reports Codex readiness without a Gemini key and routes production text calls through the selected provider',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'shiqu provider rest '));t.after(()=>rm(root,{recursive:true,force:true}));await cp('drizzle',path.join(root,'drizzle'),{recursive:true});await mkdir(path.join(root,'docker'));await cp('docker/seed.sql',path.join(root,'docker/seed.sql'));
 const store=assets();let calls=0;const runner={async status(){return {configured:true};},async run(job){calls++;return {text:JSON.stringify(job.schema?.properties?.count?{count:8,reason:'按完整主线编排。',storySummary:plan.summary,storyMatchReason:'按原文展开。'}:job.schema?.properties?.candidates?{title:plan.title,candidates:[plan.reflection,'醒来之后，梦中的自在仍值得回味。','梦与醒的分界，也未必是心境的分界。']}:plan),image:job.generateImage?Buffer.from(png).toString('base64'):null,model:'codex-test',requestId:'turn',usage:null};}};
 const generation=createReaderProvider({SHIQU_AI_PROVIDER:'codex'},store,fetch,runner),app=createApplication({root,dataDirectory:path.join(root,'data'),generation});t.after(()=>app.close());
 const request=(pathname,method='GET',value)=>app.handle(new Request('http://localhost/api/reader/'+pathname,{method,headers:{'Content-Type':'application/json'},body:value?JSON.stringify(value):undefined}));
 const status=await(await request('status')).json();assert.equal(status.provider,'codex');assert.equal(status.configured,true);
 const id=crypto.randomUUID();assert.equal((await request('sessions','POST',{requestId:id,selection})).status,201);
 const result=await request(`sessions/${id}/advance`,'POST',{throughPage:0});assert.ok([200,202].includes(result.status));
 // 制作 DAG 的文字调用经所选的 Codex 提供方发出；回答不合契约时按故障记录，不改用其他提供方。
 const deadline=Date.now()+5000;
 while(calls<1){assert.ok(Date.now()<deadline,'Codex runner was not called');await new Promise(resolve=>setImmediate(resolve));}
 assert.ok(calls>=1);
});

test('pnpm login helper shares the configured home, strips API keys and rejects API-key login flags',async t=>{
 const fake=await fakeCli(t),fixture=await settingsFixture(t),loginHome=path.join(fixture.root,'saved-login');
 const store=fixture.store();store.save({provider:'codex',codexPath:fake.binary,codexHome:loginHome});store.close();
 const env={...fixture.env,CODEX_BIN:'/unused-legacy-binary',SHIQU_CODEX_HOME:'/legacy-cli-home',CODEX_HOME:'/legacy-codex-home',OPENAI_API_KEY:'do-not-pass',CODEX_API_KEY:'do-not-pass',GEMINI_API_KEY:'do-not-pass'};
 const status=spawnSync(process.execPath,['scripts/codex-login.mjs','status'],{env,encoding:'utf8'});assert.equal(status.status,0,status.stderr);
 const child=(await fake.log()).find(row=>row.args);assert.deepEqual(child.args,['login','status']);assert.equal(child.home,loginHome);assert.ok(Object.values(child.credentials).every(value=>value===false));
 const login=spawnSync(process.execPath,['scripts/codex-login.mjs','login','--','--device-auth'],{env,encoding:'utf8'});assert.equal(login.status,0,login.stderr);assert.deepEqual((await fake.log()).filter(row=>row.args).at(-1).args,['login','--device-auth']);
 const rejected=spawnSync(globalThis.process.execPath,['scripts/codex-login.mjs','login','--with-api-key'],{env,encoding:'utf8'});assert.equal(rejected.status,1);assert.match(rejected.stderr,/codex:login/);
});

test('per-job model routing uses Luna only for matching and rejects ignored overrides before inference',async t=>{
 const fake=await fakeCli(t),runner=createCodexRunner({CODEX_BIN:fake.binary,CODEX_MODEL:'main-text-model'});
 const result=await runner.run({model:'gpt-6-luna',instructions:'JSON',prompt:'match',reasoningEffort:'low'});assert.equal(result.model,'gpt-6-luna');
 await runner.run({instructions:'JSON',prompt:'normal'});const starts=(await fake.log()).filter(row=>row.method==='thread/start');assert.deepEqual(starts.map(row=>row.params.model),['gpt-6-luna','main-text-model']);
 await assert.rejects(runner.run({model:'bad model',instructions:'JSON',prompt:'invalid'}),error=>error.message==='INVALID_MODEL');
 const ignored=await fakeCli(t,'ignored-model');await assert.rejects(createCodexRunner({CODEX_BIN:ignored.binary}).run({model:'gpt-6-luna',instructions:'JSON',prompt:'match',reasoningEffort:'low'}),error=>error.message==='MODEL_UNAVAILABLE');
 assert.ok(!(await ignored.log()).some(row=>row.method==='turn/start'));
});

test('Codex fences turn/start after free thread setup and preserves the denial',async t=>{
 const fake=await fakeCli(t),runner=createCodexRunner({CODEX_BIN:fake.binary});
 const deny=new PaidDispatchDenied('yield');
 await assert.rejects(withPaidDispatch({authorize:()=>{throw deny;},receipt:()=>assert.fail('no paid receipt')},
  ()=>runner.run({instructions:'controlled',prompt:'controlled'})),error=>error===deny);
 const calls=await fake.log();
 assert.ok(calls.some(call=>call.method==='thread/start'));
 assert.equal(calls.filter(call=>call.method==='turn/start').length,0);
});
