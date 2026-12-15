// 通过临时 Git 仓库与受控测试文件验证发布门禁、扩展 E2E 的执行范围及失败传播。
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtemp,mkdir,writeFile,copyFile,chmod,readFile,readdir,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {verifiedMainCi} from '../scripts/release-check.mjs';
import {loadMetadata} from '../scripts/test-metadata.mjs';
import {userFlowTests,extendedFlowTests,selectFiles,selectTests} from '../scripts/test-story-e2e.mjs';

const fullOnly='tests/local-image-batches.test.mjs';

test('tag and npm gates keep their focused production-backed release flows',async()=>{
 const manifest=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
 assert.equal(manifest.scripts['release:check'],'node scripts/release-check.mjs');
 assert.equal(manifest.scripts['release:verify'],'pnpm typecheck && pnpm lint && pnpm run release:smoke');
 assert.equal(manifest.scripts['release:smoke'],'pnpm test:e2e --gate=release && pnpm run release:format');
 assert.equal(manifest.scripts['release:format'],'cargo fmt --manifest-path src-tauri/Cargo.toml --check');
 assert.match(manifest.scripts['npm:check'],/^pnpm typecheck && pnpm lint && pnpm test:e2e --gate=npm$/);
 for(const name of ['release:smoke','npm:check']){
  assert.equal((manifest.scripts[name].match(/pnpm (?:run )?test\b/g)||[]).length,1,'one combined test invocation per gate');
 }
 assert.match(manifest.scripts['test:e2e'],/scripts\/test-story-e2e\.mjs/);
 for(const gate of ['release','npm']){
  const selected=await selectTests(gate);
  assert.ok(selected.includes('tests/npm-publish.test.mjs'),'npm publish flow must gate '+gate);
  assert.ok(!selected.includes('tests/story-generation-state-machine.e2e.mjs'),'real-loopback service flow is manual-only');
  if(gate==='release')assert.ok(selected.includes('tests/release-pre-push.test.mjs'));
  else assert.ok(!selected.includes('tests/release-pre-push.test.mjs'));
  for(const filename of ['tests/headless-cli.test.mjs','tests/npm-cli.test.mjs','tests/system-settings.test.mjs','tests/settings-faults.test.mjs'])assert.ok(!selected.includes(filename),filename+' is on demand and must stay out of '+gate);
 }
});

test('smoke gates stay focused while the explicit full selection preserves all regression coverage',async()=>{
 const manifest=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
 assert.match(manifest.scripts['test:full'],/test:e2e --gate=full$/);
 const full=await selectTests('full');
 const available=loadMetadata().tests.filter(entry=>entry.level!=='native'&&entry.platforms.includes(process.platform));
 assert.equal(full.length,new Set(full).size);assert.deepEqual(new Set(full),new Set(available.filter(entry=>!entry.manualOnly).map(entry=>entry.file)));
 for(const entry of available.filter(entry=>entry.manualOnly))assert.ok(!full.includes(entry.file),entry.file+' must stay manual-only');
 assert.ok(available.filter(entry=>entry.suite==='books').every(entry=>entry.manualOnly),'every book corpus check is manual-only');
 for(const gate of ['release','npm','full'])for(const entry of available.filter(entry=>entry.manualOnly))assert.ok(!(await selectTests(gate)).includes(entry.file),entry.file+' must stay out of '+gate);
 assert.ok(!full.includes(fullOnly));assert.ok(!(await selectTests('release')).includes(fullOnly));
 for(const gate of ['release','npm']){
  const selected=await selectTests(gate);
  assert.equal(selected.length,new Set(selected).size);
  assert.ok(selected.length<=8,'release gates must stay small');
  for(const filename of ['tests/startup-matrix.test.mjs','tests/startup-pty.test.mjs']){
   assert.ok(!selected.includes(filename),filename+' is on demand');assert.ok(!full.includes(filename));
  }
  for(const filename of ['tests/incremental-story-library.e2e.mjs','tests/story-discovery-speed-accuracy.e2e.mjs']){
   assert.ok(!selected.includes(filename),filename+' is on demand');assert.ok(!full.includes(filename));
  }
  assert.ok(!selected.includes('tests/local-library-all-books.test.mjs'));
  assert.ok(!full.includes('tests/local-library-all-books.test.mjs'),'book corpus check stays manual-only');
 }
 assert.ok((await selectTests('release')).includes('tests/release-pre-push.test.mjs'));
 assert.deepEqual(await selectTests(),userFlowTests,'standalone E2E keeps its existing scope');
 for(const retired of ['tests/desktop-responsive-layout.playwright.e2e.mjs','tests/phone-navigation.playwright.e2e.mjs'])assert.ok(!loadMetadata().tests.some(entry=>entry.file===retired),retired+' has been retired');
 assert.deepEqual(await selectFiles(['tests/browser-provider-settings.e2e.mjs','tests/story-generation-state-machine.e2e.mjs']),['tests/browser-provider-settings.e2e.mjs','tests/story-generation-state-machine.e2e.mjs']);
 await assert.rejects(selectFiles(['tests/test-pr.test.mjs']),/registered service or browser E2E/);
 await assert.rejects(selectTests('typo'),/Usage:/);
});

test('all E2E files have an aggregate runner and the three on-demand extended service files have a dedicated command',async()=>{
 const manifest=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
 assert.match(manifest.scripts['test:e2e:extended'],/^pnpm test:e2e --gate=extended$/);
 const extended=await selectTests('extended'),full=await selectTests('full');
 assert.deepEqual(new Set(extended),new Set([
  'tests/book-reference-star.e2e.mjs',
  'tests/incremental-story-library.e2e.mjs','tests/story-discovery-speed-accuracy.e2e.mjs',
 ]));
 assert.equal(extended.length,new Set(extended).size);
 for(const filename of extended){assert.ok(!full.includes(filename));assert.ok(!userFlowTests.includes(filename));assert.ok(loadMetadata().tests.find(entry=>entry.file===filename)?.manualOnly);}
 const owned=new Set([...full,...await selectTests('release'),...await selectTests('npm')]);
 for(const name of (await readdir(new URL('./',import.meta.url))).filter(name=>name.endsWith('.e2e.mjs'))){
  const file='tests/'+name,entry=loadMetadata().tests.find(test=>test.file===file);
  assert.ok(owned.has(file)||entry?.manualOnly,name+' needs an aggregate runner or an explicit manual-only path');
 }
});

function ciEvidence(sha){
 const passed={status:'completed',conclusion:'success'};
 const repository={full_name:'yysun/shiqu'};
 const run={...passed,id:42,run_attempt:2,head_sha:sha,repository,head_repository:repository,path:'.github/workflows/main-ci.yml',event:'push',head_branch:'main'};
 const job={...passed,head_sha:sha,run_id:42,run_attempt:2};
 const steps=['Run pnpm typecheck','Run pnpm lint'].map(name=>({...passed,name}));
 return {run,js:{...job,name:'JavaScript checks',steps},shared:{...job,name:'Shared checks'}};
}

const smokeSteps=['Affected JavaScript suites','Release smoke coverage (macOS)'].map(name=>({name,status:'completed',conclusion:'success'}));
function ciEnv(sha,{skipLint=false,smoke=false}={}){
 const {run,js,shared}=ciEvidence(sha);
 if(skipLint)js.steps[1].conclusion='skipped';
 if(smoke)js.steps.push(...smokeSteps);
 return {TEST_RUNS:JSON.stringify({workflow_runs:[run]}),TEST_JOBS:JSON.stringify({jobs:[js,shared],total_count:2})};
}

test('only the exact latest successful Main CI push with both steps completed qualifies',()=>{
 const sha='a'.repeat(40),other='b'.repeat(40);
 const {run,js,shared}=ciEvidence(sha);
 function verify(runs=[run],jobs=[js,shared],total_count=jobs.length){
  return verifiedMainCi(sha,route=>{
   if(route==='repos/yysun/shiqu/actions/workflows/main-ci.yml/runs?branch=main&event=push&head_sha='+sha+'&per_page=1')return {workflow_runs:runs};
   assert.equal(route,'repos/yysun/shiqu/actions/runs/42/attempts/2/jobs?per_page=100');
   return {jobs,total_count};
  });
 }
 const url='https://github.com/yysun/shiqu/actions/runs/42/attempts/2';
 const base={url,run:42,attempt:2};
 assert.deepEqual(verify(),{...base,suites:false,smoke:false});
 const coverage=steps=>verify([run],[{...js,steps:[...js.steps,...steps]},shared]);
 assert.deepEqual(coverage(smokeSteps),{...base,suites:true,smoke:true});
 for(const [step,otherStep] of [smokeSteps,[...smokeSteps].reverse()]){
  for(const steps of [[otherStep],[step,step,otherStep],[{...step,conclusion:'skipped'},otherStep],[{...step,conclusion:'failure'},otherStep],[{...step,status:'in_progress'},otherStep]]){
   assert.equal(coverage(steps).smoke,false);
  }
 }
 assert.equal(verify([]),null);
 for(const change of [{repository:{}},{head_repository:{}},{path:'other.yml'},{event:'workflow_dispatch'},{event:'pull_request'},{head_sha:other},{head_branch:'dev'},{status:'in_progress'},{conclusion:'failure'},{conclusion:'cancelled'},{run_attempt:0}]){
  assert.equal(verify([{...run,...change},run]),null);
 }
 assert.equal(verify([run],[js,shared],3),null);
 for(const jobs of [[js],[shared],[js,js,shared],[js,shared,shared]])assert.equal(verify([run],jobs),null);
 for(const change of [{head_sha:other},{run_attempt:1},{run_id:41},{status:'queued'},{conclusion:'failure'}]){
  assert.equal(verify([run],[{...js,...change},shared]),null);
  assert.equal(verify([run],[js,{...shared,...change}]),null);
 }
 for(const [step,otherStep] of [js.steps,[...js.steps].reverse()]){
  for(const steps of [[otherStep],[step,step,otherStep],[{...step,conclusion:'skipped'},otherStep],[{...step,conclusion:'failure'},otherStep],[{...step,status:'in_progress'},otherStep]]){
   assert.equal(verify([run],[{...js,steps},shared]),null);
  }
 }
});

async function fixture(t,{failedFlow}={}){
 const root=await mkdtemp(path.join(os.tmpdir(),'shiqu hook test '));t.after(()=>rm(root,{recursive:true,force:true}));
 const checkout=path.join(root,'checkout'),remote=path.join(root,'remote.git'),bin=path.join(root,'bin'),log=path.join(root,'checks.log');
 await mkdir(checkout);await mkdir(bin);await mkdir(path.join(checkout,'scripts'));await mkdir(path.join(checkout,'.githooks'));
 for(const file of ['scripts/pre-push.mjs','scripts/release-check.mjs','scripts/main-ci-coverage.mjs','scripts/test-story-e2e.mjs','scripts/test-metadata.mjs','scripts/test-source.mjs','scripts/test-pr.mjs','scripts/test-plan.mjs','scripts/node-version.mjs','scripts/ci-scope.mjs','.githooks/pre-push'])await copyFile(new URL('../'+file,import.meta.url),path.join(checkout,file));
 // 发布与扩展执行器使用临时用例，验证失败传播时不递归运行真实套件。
 await mkdir(path.join(checkout,'tests'));
 const owned=new Set(['tests/book-integrity-smoke.test.mjs',fullOnly,...userFlowTests,...extendedFlowTests,...await selectTests('release'),'tests/browser-provider-settings.e2e.mjs','tests/story-generation-state-machine.e2e.mjs']);
 for(const file of owned)await writeFile(path.join(checkout,file),`import test from 'node:test';\ntest(${JSON.stringify('release flow probe: '+file)},()=>{${file===failedFlow?"throw Error('CONTROLLED_USER_FLOW_FAILURE');":''}});\n`);
 const metadata=loadMetadata();await writeFile(path.join(checkout,'tests/manifest.json'),JSON.stringify({...metadata,tests:metadata.tests.filter(entry=>owned.has(entry.file))}));
 await chmod(path.join(checkout,'.githooks/pre-push'),0o755);
 await writeFile(path.join(checkout,'.nvmrc'),process.versions.node);
 const manifest=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
 await writeFile(path.join(checkout,'package.json'),JSON.stringify({packageManager:manifest.packageManager,scripts:manifest.scripts}));
 await writeFile(path.join(checkout,'marker'),'tagged content');
 await writeFile(path.join(checkout,'.gitignore'),'/.data/\n');
 await writeFile(path.join(bin,'pnpm'),`#!/usr/bin/env node
const fs=require('node:fs');
const args=process.argv.slice(2);
const manifest=JSON.parse(fs.readFileSync('package.json','utf8'));
if(args[0]==='--version'){console.log(manifest.packageManager.slice(5));process.exit(0);}
fs.appendFileSync(process.env.PRE_PUSH_LOG,JSON.stringify({args,marker:fs.readFileSync('marker','utf8'),cwd:process.cwd(),gitDir:process.env.GIT_DIR})+'\\n');
if(args[0]==='run'&&process.env.PRE_PUSH_FAIL==='1')process.exit(1);
if(args[0]==='run'&&['release:verify','release:smoke'].includes(args[1])&&process.env.PRE_PUSH_REAL_FLOWS==='1'){
 const check=manifest.scripts['release:smoke'].split(' && ').find(command=>command.startsWith('pnpm test:e2e --gate=release'));
 if(!check)throw Error('Missing release smoke gate');
 const result=require('node:child_process').spawnSync(process.execPath,['scripts/test-story-e2e.mjs',...check.split(' ').slice(2)],{env:process.env,stdio:'inherit'});
 process.exit(result.status??1);
}
`);
 await chmod(path.join(bin,'pnpm'),0o755);
 await writeFile(path.join(bin,'cargo'),'#!/bin/sh\necho "${PRE_PUSH_FMT:-rustfmt fixture}"\n');
 await chmod(path.join(bin,'cargo'),0o755);
 // 模拟 gh 缺失或返回指定记录，所有钩子测试都不访问网络。
 await writeFile(path.join(bin,'gh'),`#!/bin/sh
[ "$1 $2 $3" = "api --hostname github.com" ] && [ -n "$TEST_RUNS" ] || exit 1
case "$4" in
 */workflows/main-ci.yml/runs*) echo "$TEST_RUNS";;
 */runs/42/attempts/2/jobs*) echo "$TEST_JOBS";;
 */runs/42/artifacts?name=javascript-test-evidence-2) echo "$TEST_ARTIFACTS";;
 */artifacts/73/zip) cat "$TEST_ZIP";;
 *) exit 1;;
esac
`);
 await chmod(path.join(bin,'gh'),0o755);
 const env={...process.env,PATH:bin+path.delimiter+process.env.PATH,PRE_PUSH_LOG:log};
 // A hook can inherit Git-local variables; fixture commands must target only their own repository.
 for(const name of spawnSync('git',['rev-parse','--local-env-vars'],{encoding:'utf8'}).stdout.trim().split('\n'))delete env[name];
 function git(args,extra={},success=true){
  const result=spawnSync('git',args,{cwd:checkout,env:{...env,...extra},encoding:'utf8'});
  if(success)assert.equal(result.status,0,result.stdout+result.stderr);
  return result;
 }
 git(['init','--initial-branch=main']);git(['config','user.name','Hook test']);git(['config','user.email','hook@example.invalid']);
 git(['config','core.hooksPath','.githooks']);git(['add','.']);git(['commit','-m','Fixture']);
 git(['init','--bare',remote]);git(['remote','add','origin',remote]);
 const receipts=async()=>{try{return (await readFile(log,'utf8')).trim().split('\n').filter(Boolean).map(line=>JSON.parse(line));}catch(error){if(error.code==='ENOENT')return [];throw error;}};
 function check(cwd=checkout,extra={}){
  return spawnSync(process.execPath,['scripts/release-check.mjs'],{cwd,env:{...env,...extra},encoding:'utf8'});
 }
 return {checkout,git,receipts,check,env};
}

test('the CI runner reports full release coverage only for the clean pushed commit',async t=>{
 const f=await fixture(t),sha=f.git(['rev-parse','HEAD']).stdout.trim();
 const output=path.join(f.checkout,'..','output');
 const files=await selectTests('release');
 async function run(selected,commit=sha){
  await writeFile(output,'');
  const result=spawnSync(process.execPath,['scripts/test-pr.mjs','--files',...selected],{
   cwd:f.checkout,encoding:'utf8',env:{...process.env,GITHUB_EVENT_NAME:'push',GITHUB_SHA:commit,GITHUB_OUTPUT:output}
  });
  assert.equal(result.status,0,result.stdout+result.stderr);
  return (await readFile(output,'utf8')).trim();
 }
 assert.equal(await run(files.slice(1)),'');
 assert.equal(await run(files,'b'.repeat(40)),'');
 assert.equal(await run(files),'release_smoke=true');
 await writeFile(path.join(f.checkout,'marker'),'dirty');
 assert.equal(await run(files),'');
});

test('extended runner executes all three files under inherited test context and records a failing exit',async t=>{
 const f=await fixture(t,{failedFlow:extendedFlowTests[0]});
 const result=spawnSync(process.execPath,['scripts/test-story-e2e.mjs','--gate=extended'],{cwd:f.checkout,env:{...process.env,NODE_TEST_CONTEXT:'child-v8'},encoding:'utf8',timeout:15000});
 assert.equal(result.error,undefined);assert.equal(result.status,1,result.stdout+result.stderr);assert.match(result.stdout+result.stderr,/CONTROLLED_USER_FLOW_FAILURE/);
 const directory=path.join(f.checkout,'.data/e2e'),runs=await readdir(directory);assert.equal(runs.length,1);
 const report=JSON.parse(await readFile(path.join(directory,runs[0],'run.json'),'utf8'));
 assert.deepEqual(report.tests,extendedFlowTests);assert.equal(report.gate,'extended');assert.equal(report.exitCode,1);assert.equal(report.browser,'none (service/engine E2E)');
 assert.match(await readFile(path.join(directory,runs[0],'test.log'),'utf8'),/pass 2/);
});

test('file-scoped E2E runs only the requested registered service suite',async t=>{
 const selected='tests/story-generation-state-machine.e2e.mjs',f=await fixture(t);
 const result=spawnSync(process.execPath,['scripts/test-story-e2e.mjs','--files',selected],{cwd:f.checkout,env:{...process.env,NODE_TEST_CONTEXT:'child-v8'},encoding:'utf8',timeout:15000});
 assert.equal(result.error,undefined);assert.equal(result.status,0,result.stdout+result.stderr);
 const directory=path.join(f.checkout,'.data/e2e'),runs=await readdir(directory);assert.equal(runs.length,1);
 const report=JSON.parse(await readFile(path.join(directory,runs[0],'run.json'),'utf8'));
 assert.deepEqual(report.tests,[selected]);assert.equal(report.gate,'files');assert.equal(report.exitCode,0);assert.equal(report.concurrency,2);assert.equal(report.browser,'none (service/engine E2E)');
});

test('release pushes check the tagged snapshot once for lightweight and annotated tags; branches and deletions bypass', {skip:process.platform==='win32'},async t=>{
 const f=await fixture(t);
 f.git(['push','origin','main']);assert.deepEqual(await f.receipts(),[]);
 f.git(['tag','notes']);f.git(['push','origin','notes']);assert.deepEqual(await f.receipts(),[]);
 f.git(['tag','v0.0.1']);f.git(['tag','-a','v0.0.2','-m','Annotated release']);
 await writeFile(path.join(f.checkout,'marker'),'uncommitted content');
 await writeFile(path.join(f.checkout,'untracked'),'keep this file');
 f.git(['push','origin','--tags']);
 const receipts=await f.receipts();assert.deepEqual(receipts.map(r=>r.args),[['install','--frozen-lockfile'],['run','release:verify']]);
 assert.ok(receipts.every(r=>r.marker==='tagged content'&&r.cwd!==f.checkout&&!r.gitDir));
 assert.equal(await readFile(path.join(f.checkout,'marker'),'utf8'),'uncommitted content');
 assert.equal(await readFile(path.join(f.checkout,'untracked'),'utf8'),'keep this file');
 f.git(['push','origin',':refs/tags/v0.0.1']);assert.equal((await f.receipts()).length,2);
 assert.equal((f.git(['worktree','list','--porcelain']).stdout.match(/^worktree /gm)||[]).length,1);
});

for(const failedFlow of ['tests/npm-publish.test.mjs'])test('release gate failure rejects a real v* tag push: '+failedFlow,{skip:process.platform==='win32'},async t=>{
 const f=await fixture(t,{failedFlow});f.git(['tag','v0.0.4']);
 await writeFile(path.join(f.checkout,'marker'),'uncommitted content');
 const pushed=f.git(['push','origin','v0.0.4'],{...ciEnv(f.git(['rev-parse','HEAD']).stdout.trim()),PRE_PUSH_REAL_FLOWS:'1'},false);
 assert.match(pushed.stdout+pushed.stderr,/Reusing Main CI typecheck and lint/);
 assert.notEqual(pushed.status,0,pushed.stdout+pushed.stderr);assert.match(pushed.stdout+pushed.stderr,/CONTROLLED_USER_FLOW_FAILURE/);
 assert.match(pushed.stderr,/Release pre-push check failed/);assert.equal(f.git(['ls-remote','--tags','origin']).stdout,'');
 assert.equal(await readFile(path.join(f.checkout,'marker'),'utf8'),'uncommitted content');
 assert.equal((f.git(['worktree','list','--porcelain']).stdout.match(/^worktree /gm)||[]).length,1);
});

test('passing release gate executes under an inherited test environment before a v* tag is accepted',{skip:process.platform==='win32'},async t=>{
 const f=await fixture(t);f.git(['tag','v0.0.5']);
 const pushed=f.git(['push','origin','v0.0.5'],{PRE_PUSH_REAL_FLOWS:'1'});
 assert.ok((pushed.stdout+pushed.stderr).includes('release flow probe: tests/npm-publish.test.mjs'));assert.match(pushed.stdout+pushed.stderr,/Story E2E PASS/);
 assert.match(f.git(['ls-remote','--tags','origin']).stdout,/refs\/tags\/v0\.0\.5/);
 assert.equal((f.git(['worktree','list','--porcelain']).stdout.match(/^worktree /gm)||[]).length,1);
});

test('failed checks reject the actual tag push and clean up the isolated worktree', {skip:process.platform==='win32'},async t=>{
 const f=await fixture(t);f.git(['tag','v0.0.3']);
 const pushed=f.git(['push','origin','v0.0.3'],{...ciEnv(f.git(['rev-parse','HEAD']).stdout.trim(),{skipLint:true}),PRE_PUSH_FAIL:'1'},false);
 assert.deepEqual((await f.receipts()).at(-1).args,['run','release:verify']);
 assert.notEqual(pushed.status,0);assert.match(pushed.stderr,/Release pre-push check failed/);
 assert.equal(f.git(['ls-remote','--tags','origin']).stdout,'');
 assert.equal((f.git(['worktree','list','--porcelain']).stdout.match(/^worktree /gm)||[]).length,1);
});

test('a clean candidate worktree qualifies its exact tag after main gains signoff commits',{skip:process.platform==='win32'},async t=>{
 const f=await fixture(t),candidate=path.join(f.checkout,'..','candidate');
 const sha=f.git(['rev-parse','HEAD']).stdout.trim();
 f.git(['worktree','add','--detach',candidate,sha]);
 const checked=f.check(candidate,ciEnv(sha,{smoke:true}));
 assert.match(checked.stdout,/Reusing Main CI typecheck and lint .*actions\/runs\/42\/attempts\/2/);
 assert.equal(checked.status,0,checked.stderr);assert.match(checked.stdout,/Recorded successful release:check/);
 f.git(['worktree','remove',candidate]);
 await mkdir(path.join(f.checkout,'.tests'));await writeFile(path.join(f.checkout,'.tests','signoff.md'),'Evidence');
 f.git(['add','.tests']);f.git(['commit','-m','Signoff']);
 f.git(['tag','-a','v0.1.0',sha,'-m','Qualified release']);
 const pushed=f.git(['push','origin','v0.1.0'],{PRE_PUSH_FAIL:'1'});
 assert.match(pushed.stdout+pushed.stderr,new RegExp('Reusing successful release:check for '+sha));
 assert.deepEqual((await f.receipts()).map(r=>r.args),[['install','--frozen-lockfile'],['run',process.platform==='darwin'?'release:format':'release:smoke']]);
 f.git(['tag','v0.1.1']);
 assert.notEqual(f.git(['push','origin','v0.1.1'],{PRE_PUSH_FAIL:'1'},false).status,0);
 assert.doesNotMatch(f.git(['ls-remote','--tags','origin']).stdout,/v0\.1\.1/);
});

for(const scenario of ['failed recheck','dirty check','corrupt receipt','different rustfmt']){
 test('release push falls back to isolated checks after '+scenario,{skip:process.platform==='win32'},async t=>{
  const f=await fixture(t),sha=f.git(['rev-parse','HEAD']).stdout.trim();
  f.git(['tag','v0.2.0']);
  const checked=f.check();assert.equal(checked.status,0,checked.stderr);
  const extra={PRE_PUSH_FAIL:'1'};
  if(scenario==='failed recheck'){
   assert.notEqual(f.check(f.checkout,{...extra,...ciEnv(sha,{smoke:true})}).status,0);
   assert.deepEqual((await f.receipts()).at(-1).args,['run',process.platform==='darwin'?'release:format':'release:smoke']);
  }
  if(scenario==='dirty check'){
   await writeFile(path.join(f.checkout,'untracked'),'local only');
   const dirty=f.check(f.checkout,ciEnv(sha));assert.equal(dirty.status,0,dirty.stderr);assert.doesNotMatch(dirty.stdout,/Recorded successful|Reusing Main CI/);
   assert.deepEqual((await f.receipts()).at(-1).args,['run','release:verify']);
  }
  if(scenario==='corrupt receipt')await writeFile(path.join(f.checkout,'.git','shiqu-release-'+sha),'PASS');
  if(scenario==='different rustfmt')extra.PRE_PUSH_FMT='other rustfmt';
  const pushed=f.git(['push','origin','v0.2.0'],extra,false);
  assert.notEqual(pushed.status,0);assert.match(pushed.stderr,/Release pre-push check failed/);
  assert.equal(f.git(['ls-remote','--tags','origin']).stdout,'');
  const last=(await f.receipts()).slice(-2);
  assert.deepEqual(last.map(r=>r.args),[['install','--frozen-lockfile'],['run','release:verify']]);
  assert.ok(last.every(r=>r.cwd!==f.checkout));
 });
}

test('full runner reuses only verified full batches and still propagates local failures',{skip:process.platform!=='darwin'},async t=>{
 const files=await selectTests('release'),f=await fixture(t,{failedFlow:files[1]});
 const sha=f.git(['rev-parse','HEAD']).stdout.trim(),root=path.dirname(f.checkout);
 const archive=path.join(root,'report.zip'),file='test-plans/example/run.json';
 await mkdir(path.dirname(path.join(root,file)),{recursive:true});
 const ci={run:42,attempt:2,arch:process.arch,node:process.versions.node};
 const report={commit:sha,platform:process.platform,ci,exitCode:0,
  tests:files.map(file=>({file,level:'integration',mode:'full'})),
  batches:[{runtime:'source',mode:'full',exitCode:0,files:[files[0]]},{runtime:'source',mode:'fast',exitCode:0,files:[files[1]]}]};
 async function run(changes={},artifact={}){
  await writeFile(path.join(root,file),JSON.stringify({...report,...changes}));
  execFileSync('zip',['-q',archive,file],{cwd:root});
  const digest='sha256:'+createHash('sha256').update(await readFile(archive)).digest('hex');
  const item={name:'javascript-test-evidence-2',id:73,expired:false,digest,workflow_run:{id:42,head_branch:'main',head_sha:sha},...artifact};
  const env={...f.env,...ciEnv(sha,{smoke:true}),TEST_ZIP:archive,TEST_ARTIFACTS:JSON.stringify({total_count:1,artifacts:[item]})};
  const result=spawnSync(process.execPath,['scripts/test-story-e2e.mjs','--gate=full'],{cwd:f.checkout,env,encoding:'utf8'});
  const dir=result.stdout.match(/Evidence: (.+)/)?.[1];
  assert.ok(dir,result.stderr);
  const record=JSON.parse(await readFile(path.join(dir,'run.json'),'utf8'));
  assert.equal(result.status,record.exitCode);
  return record;
 }
 const partial=await run();
 assert.equal(partial.exitCode,1);assert.deepEqual(partial.reused.files,[files[0]]);
 assert.deepEqual(partial.tests,partial.requested.filter(file=>file!==files[0]));
 const all=await run({batches:[{...report.batches[0],files:partial.requested}],tests:partial.requested.map(file=>({file,mode:'full',level:'integration'}))});
 assert.deepEqual(all.tests,[]);assert.equal(all.exitCode,0);
 for(const [changes,artifact] of [[{ci:{...ci,attempt:1}}],[{exitCode:1}],[{commit:'a'.repeat(40)}],[{ci:{...ci,node:'0'}}],[{},{expired:true}],[{},{digest:'wrong'}]]){
  const fallback=await run(changes,artifact);
  assert.equal(fallback.reused,null);assert.deepEqual(fallback.tests,partial.requested);assert.equal(fallback.exitCode,1);
 }
});
