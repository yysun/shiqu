// 固定手动套件的选择边界，避免它们进入常规影响计划、CI 或发布门禁。
import test from 'node:test';
import assert from 'node:assert/strict';
import {chmod,copyFile,mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {execFileSync,spawnSync} from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import {regressionStages} from '../scripts/test-regression.mjs';
import {selectAssuranceTests} from '../scripts/test-assurance.mjs';
import {automaticRegressionTests,tierTests} from '../scripts/test-tiers.mjs';
import {createPlan,changeScope} from '../scripts/test-plan.mjs';
import {loadMetadata} from '../scripts/test-metadata.mjs';
import {selectTests} from '../scripts/test-story-e2e.mjs';

test('safety, startup, and loopback assurance suites stay manual and retain dedicated runners',async()=>{
 const metadata=loadMetadata(),assurance=metadata.tests.filter(entry=>entry.groups.some(group=>['safety','startup'].includes(group))||entry.requiresLoopback);
 assert.ok(assurance.length>0);
 assert.ok(assurance.every(entry=>entry.manualOnly),assurance.filter(entry=>!entry.manualOnly).map(entry=>entry.file).join(', '));
 for(const group of ['safety','startup','loopback']){
  const expected=assurance.filter(entry=>(group==='loopback'?entry.requiresLoopback:entry.groups.includes(group))&&entry.level!=='native').map(entry=>entry.file);
  assert.deepEqual(selectAssuranceTests([group],metadata),expected);
 }
 const javascript=assurance.filter(entry=>entry.level!=='native').map(entry=>entry.file),automatic=await automaticRegressionTests(),unit=await tierTests('unit'),flows=await tierTests('flows');
 for(const file of javascript){
  assert.ok(!automatic.includes(file),file+' must stay out of the aggregate automatic suite');
  assert.ok(!unit.includes(file),file+' must stay out of the automatic contract suite');
  assert.ok(!flows.includes(file),file+' must stay out of the automatic flow suite');
  assert.ok(!(await selectTests()).includes(file),file+' must stay out of the default service gate');
  for(const gate of ['release','npm','full'])assert.ok(!(await selectTests(gate)).includes(file),file+' must stay out of '+gate);
 }
 for(const source of ['README.md','server/system-settings.ts','tests/book-integrity-smoke.test.mjs']){
  const plan=createPlan(changeScope([source]),metadata);
  assert.ok(plan.tests.every(entry=>!assurance.some(manual=>manual.file===entry.file)),source+' selected an on-demand suite');
 }
 const packageJson=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
 assert.match(packageJson.scripts['test:safety'],/scripts\/test-assurance\.mjs safety/);
 assert.match(packageJson.scripts['test:startup'],/scripts\/test-assurance\.mjs startup/);
 assert.match(packageJson.scripts['test:loopback'],/scripts\/test-assurance\.mjs loopback/);
 assert.match(packageJson.scripts['test:assurance'],/scripts\/test-assurance\.mjs safety startup loopback.*desktop:test/);
 const workflow=await readFile(new URL('../.github/workflows/main-ci.yml',import.meta.url),'utf8');
 assert.match(workflow,/--skip config::tests/,'native startup settings tests stay out of automatic CI');
 assert.doesNotMatch(workflow,/tests\/desktop-service-console\.test\.mjs/,'loopback integration tests stay out of main CI');
 const releaseWorkflow=await readFile(new URL('../.github/workflows/desktop-release.yml',import.meta.url),'utf8');
 assert.doesNotMatch(releaseWorkflow,/tests\/desktop-service-console\.test\.mjs/,'loopback integration tests stay out of desktop release automation');
 assert.match(releaseWorkflow,/cargo test .*--skip config::tests/,'startup configuration tests stay manual during desktop release');
 assert.doesNotMatch(releaseWorkflow,/pnpm @\(['"]run['"], ['"]desktop:test['"]\)/,'desktop release must not rerun on-demand config tests');
});

test('model-dependent provider and generation suites are manual-only and retain explicit runners',async()=>{
 const metadata=loadMetadata(),models=metadata.tests.filter(entry=>entry.modelRelated);
 assert.ok(models.length>=60,'provider and controlled-generation tests remain registered');
 assert.ok(models.every(entry=>entry.manualOnly),models.filter(entry=>!entry.manualOnly).map(entry=>entry.file).join(', '));
 assert.deepEqual(selectAssuranceTests(['models'],metadata),models.filter(entry=>entry.level!=='native'&&entry.platforms.includes(process.platform)).map(entry=>entry.file));
 const automatic=await automaticRegressionTests(),unit=await tierTests('unit'),flows=await tierTests('flows'),full=await selectTests('full');
 for(const entry of models){
  assert.ok(!automatic.includes(entry.file),entry.file+' must stay out of automatic regression');
  assert.ok(!unit.includes(entry.file),entry.file+' must stay out of automatic unit tests');
  assert.ok(!flows.includes(entry.file),entry.file+' must stay out of automatic flows');
  assert.ok(!full.includes(entry.file),entry.file+' must stay out of the full automatic gate');
  for(const gate of ['release','npm'])assert.ok(!(await selectTests(gate)).includes(entry.file),entry.file+' must stay out of '+gate);
 }
 const extended=await selectTests('extended');
 for(const entry of models.filter(entry=>entry.suite==='e2e'&&entry.gates.includes('extended')))assert.ok(extended.includes(entry.file),entry.file+' remains available through the explicit extended E2E command');
 assert.ok(models.some(entry=>entry.file==='tests/local-image-batches.test.mjs'));
 const impact=createPlan(changeScope(['server/generation.ts']),metadata);
 assert.ok(models.every(entry=>!impact.tests.some(selected=>selected.file===entry.file)), 'generation source changes must not auto-run model-related tests');
 const packageJson=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
 assert.match(packageJson.scripts['test:models'],/scripts\/test-assurance\.mjs models/);
});

test('regression owns every requested file once and leaves model-only files opt-in',()=>{
 const base=selectAssuranceTests(),models=selectAssuranceTests(['models']);
 const stages=regressionStages(true),files=stages.flatMap(stage=>stage.files??[]);
 assert.deepEqual(regressionStages(false).flatMap(stage=>stage.files??[]),base);
 assert.equal(new Set(files).size,files.length);
 assert.deepEqual(new Set(files),new Set([...base,...models]));
 assert.deepEqual(stages.find(stage=>stage.name==='shared').files,base.filter(file=>models.includes(file)));
 assert.deepEqual(stages.filter(stage=>stage.script).map(stage=>stage.script),['release:check','test:full','desktop:test']);
});

test('regression CLI retries failed stages, checks logs and rejects changed candidates',{skip:process.platform==='win32'},async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'shiqu regression ')),cwd=path.join(root,'repo'),bin=path.join(root,'bin');
 t.after(()=>rm(root,{recursive:true,force:true}));
 await mkdir(bin);await mkdir(path.join(cwd,'scripts'),{recursive:true});await mkdir(path.join(cwd,'tests'));
 for(const script of ['test-regression','test-assurance','test-metadata','node-version','main-ci-coverage','release-check']){
  const file='scripts/'+script+'.mjs';
  await copyFile(new URL('../'+file,import.meta.url),path.join(cwd,file));
 }
 const metadata=loadMetadata(),files=['tests/book-integrity-smoke.test.mjs','tests/codex-provider.test.mjs','tests/local-image-batches.test.mjs'];
 await writeFile(path.join(cwd,'tests/manifest.json'),JSON.stringify({...metadata,tests:metadata.tests.filter(t=>files.includes(t.file))}));
 await writeFile(path.join(cwd,'.gitignore'),'/.data/\n');
 for(const file of files)await writeFile(path.join(cwd,file),`import {appendFileSync} from 'node:fs';import assert from 'node:assert/strict';
 assert.equal(process.env.SHIQU_TEST_TIER,'full');appendFileSync(process.env.PROBE_LOG,'${file}\\n');`);
 for(const tool of ['pnpm','cargo','rustfmt','rustc']){
  const file=path.join(bin,tool);
  await writeFile(file,'#!/bin/sh\nif [ "$1" = --version ]; then echo fixture; exit 0; fi\necho "$2" >> "$PROBE_LOG"\n[ "$2" != "$FAIL" ]\n');
  await chmod(file,0o755);
 }
 const env={...process.env,PATH:bin+path.delimiter+process.env.PATH,PROBE_LOG:path.join(root,'commands')};
 for(const name of execFileSync('git',['rev-parse','--local-env-vars'],{encoding:'utf8'}).trim().split('\n'))delete env[name];
 const git=(...args)=>execFileSync('git',args,{cwd,env,stdio:'pipe'});
 git('init');git('config','user.name','Regression');git('config','user.email','test@example.invalid');
 git('add','.');git('commit','-m','Fixture');
 async function run(arg,fail='',status=0){
  await writeFile(env.PROBE_LOG,'');
  const result=spawnSync(process.execPath,['scripts/test-regression.mjs',arg],{cwd,env:{...env,FAIL:fail},encoding:'utf8'});
  assert.equal(result.status,status,result.stdout+result.stderr);
  return (await readFile(env.PROBE_LOG,'utf8')).trim().split('\n').filter(Boolean);
 }
 const checkpoint=async()=>JSON.parse(await readFile(path.join(cwd,'.git/shiqu-regression.json'),'utf8'));
 const initial=await run('--models','desktop:test',1);
 assert.deepEqual(initial,['release:check','test:full',files[1],files[0],'desktop:test',files[2]]);
 const first=await checkpoint();
 assert.equal(first.exitCode,1);
 assert.deepEqual(await run('--retry','desktop:test',1),['desktop:test']);
 await writeFile(path.join(cwd,'.data/regression',first.id,'full.log'),'changed');
 assert.deepEqual(await run('--retry'),['test:full','desktop:test']);
 const last=await checkpoint();
 assert.equal(last.exitCode,0);assert.equal(last.results.find(r=>r.name==='shared').source,first.id);
 assert.equal(JSON.parse(await readFile(path.join(cwd,'.data/regression',first.id,'run.json'),'utf8')).exitCode,1);
 await run('--models','test:full',1);
 await writeFile(path.join(cwd,'changed'),'local');
 assert.deepEqual(await run('--retry','',1),[]);
 git('add','changed');git('commit','-m','Changed candidate');
 assert.deepEqual(await run('--retry','',1),[]);
});
