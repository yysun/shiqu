// 用本地归档覆盖真实解压、校验及拒绝路径，不访问 GitHub 或发布安装包。
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFileSync,existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {checkInstaller,evidence,prepare,releaseTag,selectArtifacts} from '../scripts/desktop-candidate.mjs';

const sha='a'.repeat(40),head='b'.repeat(40),repo='yysun/shiqu';
const workflow='https://github.com/'+repo+'/actions/runs/123';
const run={id:123,path:'.github/workflows/desktop-release.yml',head_repository:{full_name:repo},head_branch:'main',head_sha:sha,event:'workflow_dispatch',status:'completed',conclusion:'success'};
const files=['shiqu-standard-macos-arm64.dmg','shiqu-standard-windows-x64-setup.exe'];
const hash=data=>createHash('sha256').update(data).digest('hex');
const metadata=files.map((file,i)=>({id:i+1,name:file.replace(/(?:-setup\.exe|\.dmg)$/,''),digest:'sha256:'+hash(file),expired:false}));
function lookup(source=run,items=metadata){
 return route=>{
  if(route==='actions/runs/123')return source;
  assert.equal(route,'actions/runs/123/artifacts?per_page=100');
  return {artifacts:items,total_count:items.length};
 };
}
function fixture(t){
 const root=mkdtempSync(path.join(tmpdir(),'shiqu candidate '));
 t.after(()=>rmSync(root,{force:true,recursive:true}));
 return name=>path.join(root,name);
}

test('sign-off evidence resolves against one pinned main revision and the full candidate SHA',()=>{
 const dir={name:'20261215-aaaaaaaa',type:'dir'};
 function read(dirs,overrides={}){
  return evidence(sha,route=>{
   if(route==='git/ref/heads/main')return {object:{sha:head}};
   if(route==='contents/.tests/regression/evidence?ref='+head)return dirs;
   assert.equal(route,'contents/.tests/regression/evidence/'+dir.name+'/installers.json?ref='+head);
   const record={candidate:sha,event:'workflow_dispatch',workflow,installers:files.map(file=>({file})),...overrides};
   return {encoding:'base64',content:Buffer.from(JSON.stringify(record)).toString('base64')};
  });
 }
 assert.equal(read([dir,{name:'20261216-bbbbbbbb',type:'dir'}]).workflow,workflow);
 assert.throws(()=>read([]),/one verified/);
 assert.throws(()=>read([dir,{...dir,name:'20261216-aaaaaaaa'}]),/one verified/);
 assert.throws(()=>read([dir],{candidate:sha.slice(0,8)+head.slice(8)}),/SHA mismatch/);
 assert.throws(()=>read([dir],{installers:[]}),/Missing installer/);
});

test('only a successful desktop dispatch on main in this repository at this commit is eligible',()=>{
 for(const change of [{id:234},{path:'other.yml'},{head_repository:{full_name:'fork/shiqu'}},{event:'push'},{head_branch:'other'},{head_sha:head},{status:'in_progress'},{conclusion:'failure'},{conclusion:'cancelled'}]){
  assert.throws(()=>selectArtifacts(sha,workflow,null,lookup({...run,...change})));
 }
 assert.throws(()=>selectArtifacts(sha,workflow.replace(repo,'fork/shiqu'),null,lookup()),/Invalid desktop run URL/);
 for(const items of [metadata.slice(1),[...metadata,metadata[0]],[metadata[0],{...metadata[1],expired:true}],[metadata[0],{...metadata[1],digest:null}]]){
  assert.throws(()=>selectArtifacts(sha,workflow,null,lookup(run,items)));
 }
 const receipt=selectArtifacts(sha,workflow,null,lookup());
 for(const change of [{id:3},{zip:'sha256:'+hash('changed')},{file:'other.exe'}]){
  assert.throws(()=>selectArtifacts(sha,workflow,[receipt[0],{...receipt[1],...change}],lookup()),/changed/);
 }
});

test('candidate bytes survive promotion exactly, corrupt or unexpected files never get a checksum manifest',async t=>{
 const dir=fixture(t);
 function pack(i,names){
  for(const file of names)writeFileSync(dir(file),'original '+file);
  const zip=dir(i+'.zip');
  execFileSync('zip',['-q',zip,...names],{cwd:dir('.')});
  return {...metadata[i-1],digest:'sha256:'+hash(readFileSync(zip))};
 }
 const items=files.map((file,i)=>pack(i+1,[file]));
 const get=lookup(run,[items[1],{name:'javascript-test-evidence'},items[0]]);
 const download=(id,to)=>copyFileSync(dir(id+'.zip'),to);
 const initial=await prepare(dir('initial'),selectArtifacts(sha,workflow,null,get),download);
 const selected=selectArtifacts(sha,workflow,initial,get);
 assert.deepEqual(await checkInstaller(dir('initial'),selected[0]),initial[0]);
 writeFileSync(dir('initial/'+files[0]),'modified '+files[0]);
 await assert.rejects(checkInstaller(dir('initial'),selected[0]),/checksum mismatch/);
 assert.deepEqual(await prepare(dir('release'),selected,download),initial);
 for(const file of files)assert.deepEqual(readFileSync(dir('release/'+file)),readFileSync(dir(file)));
 assert.equal(readFileSync(dir('release/SHA256SUMS.txt'),'utf8'),files.map(file=>hash('original '+file)+'  '+file+'\n').join(''));
 for(const [label,change] of [['hash',{sha256:'wrong'}],['size',{bytes:0}]]){
  const bad=selectArtifacts(sha,workflow,[initial[0],{...initial[1],...change}],get);
  await assert.rejects(prepare(dir(label),bad,download),/mismatch/);
  assert.ok(!existsSync(dir(label+'/SHA256SUMS.txt')));
 }
 await assert.rejects(prepare(dir('corrupt'),selected,(_,to)=>writeFileSync(to,'bad')),/archive mismatch/);
 const extra=pack(1,[files[0],'extra']);
 await assert.rejects(prepare(dir('extra-files'),selectArtifacts(sha,workflow,null,lookup(run,[extra,items[1]])),download),/Unexpected archive/);
});

test('the tag must match all four version files before fetching release assets',()=>{
 const commit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
 const version=JSON.parse(execFileSync('git',['show',commit+':package.json'])).version;
 assert.equal(releaseTag(commit),'v'+version);
 assert.throws(()=>releaseTag('HEAD'));
 assert.throws(()=>execFileSync(process.execPath,['scripts/desktop-candidate.mjs','verify',commit,'v'+version+'-rc','unused'],{stdio:'pipe'}),e=>e.stderr.toString().includes('Tag must match'));
});

test('candidate packaging reuses only the latest successful main push and its own Shared checks attempt',t=>{
 const dir=fixture(t);
 const workflow=readFileSync('.github/workflows/desktop-release.yml','utf8');
 const shell=workflow.split('\n  checks:\n')[1].split('\n  build:\n')[0].split('        run: |\n')[1].replace(/^ {10}/gm,'');
 const push={id:42,run_attempt:2,path:'.github/workflows/main-ci.yml',repository:{full_name:repo},head_repository:{full_name:repo},head_sha:sha,head_branch:'main',event:'push',status:'completed',conclusion:'success'};
 const shared={name:'Shared checks',run_id:42,run_attempt:2,head_sha:sha,status:'completed',conclusion:'success'};
 // 执行工作流里的原始脚本，只替换两个只读 API。旧记录始终成功，不能掩盖新失败。
 const stub=`function gh() {
  [[ "$1" == api ]] || return 1
  case "$2" in
   "repos/$GITHUB_REPOSITORY/actions/workflows/main-ci.yml/runs?branch=main&event=push&head_sha=$GITHUB_SHA&per_page=1") echo "$RUNS";;
   "repos/$GITHUB_REPOSITORY/actions/runs/42/attempts/2/jobs?per_page=100") echo "$JOBS";;
   *) return 1;;
  esac
 }`
 function check(runs,jobs=[shared],ref='refs/heads/main',total_count=jobs.length){
  writeFileSync(dir('outputs'),'');
  execFileSync('bash',['-eo','pipefail','-c',stub+'\n'+shell],{stdio:'pipe',env:{
   PATH:process.env.PATH,GITHUB_REPOSITORY:repo,GITHUB_SHA:sha,GITHUB_REF:ref,GITHUB_SERVER_URL:'https://github.com',
   GITHUB_STEP_SUMMARY:dir('summary'),GITHUB_OUTPUT:dir('outputs'),RUNS:JSON.stringify({workflow_runs:runs}),JOBS:JSON.stringify({jobs,total_count}),
  }});
  return readFileSync(dir('outputs'),'utf8').trim();
 }
 assert.throws(()=>check([]));
 assert.throws(()=>check([push],[shared],'refs/heads/topic'));
 for(const changes of [{event:'pull_request'},{event:'workflow_dispatch'},{head_sha:head},{head_branch:'topic'},{path:'other.yml'},{repository:{full_name:'fork/shiqu'}},{head_repository:{full_name:'fork/shiqu'}},{status:'in_progress',conclusion:null},{conclusion:'failure'},{conclusion:'cancelled'}]){
  assert.throws(()=>check([{...push,...changes},push]));
 }
 for(const jobs of [[],[shared,shared],[{...shared,head_sha:head}],[{...shared,name:'JavaScript checks'}],[{...shared,conclusion:'skipped'}],[{...shared,conclusion:'failure'}]]){
  assert.throws(()=>check([push],jobs));
 }
 assert.throws(()=>check([push],[shared],'refs/heads/main',2));
 assert.throws(()=>check([push],[{...shared,run_attempt:1}]));
 assert.equal(existsSync(dir('summary')),false);
 assert.equal(check([push]),'macos=false\nwindows=false');
 assert.match(readFileSync(dir('summary'),'utf8'),new RegExp('actions/runs/42/attempts/2.*'+sha));
 const steps=['Check Rust formatting','Native source tests without bundle preparation'].map(name=>({name,status:'completed',conclusion:'success'}));
 const mac={...shared,name:'Native source / macos-15 arm64',steps};
 const windows={...shared,name:'Native source / windows-2022 x64',steps};
 assert.equal(check([push],[shared,mac,windows]),'macos=true\nwindows=true');
 assert.equal(check([push],[shared,mac]),'macos=true\nwindows=false');
 assert.equal(check([push],[shared,windows,mac,mac]),'macos=false\nwindows=true');
 for(const change of [
  {head_sha:head},{run_id:41},{run_attempt:1},{name:'Native source / macos-15 x64'},
  {status:'queued'},{conclusion:'skipped'},{conclusion:'failure'},
  {steps:[]},{steps:[steps[0]]},{steps:[...steps,steps[0]]},{steps:[steps[0],{...steps[1],conclusion:'skipped'}]},
 ]){
  assert.equal(check([push],[shared,windows,{...mac,...change}]),'macos=false\nwindows=true');
 }
});

test('candidate runs the bundled runtime test on both paths and rejects an empty or failed test run',t=>{
 const dir=fixture(t);
 const workflow=readFileSync('.github/workflows/desktop-release.yml','utf8');
 const shell=workflow.split('      - name: Test native desktop with bundled runtime\n')[1].split('        run: |\n')[1].split('\n      - name:')[0].replace(/^ {10}/gm,'');
 const bundle='runtime::tests::desktop_uses_verified_bundle_and_ignores_saved_system_path';
 const stub=`function cargo() {
  echo "$*" > args
  echo "$TEST_OUTPUT"
  return "$TEST_EXIT"
 }`;
 function run(reuse,output='test '+bundle+' ... ok',exit=0){
  execFileSync('bash',['-eo','pipefail','-c',stub+'\n'+shell],{cwd:dir('.'),stdio:'pipe',env:{
   PATH:process.env.PATH,GITHUB_STEP_SUMMARY:dir('summary'),REUSE_NATIVE:reuse,TEST_OUTPUT:output,TEST_EXIT:String(exit),
  }});
  return readFileSync(dir('args'),'utf8').trim();
 }
 const command='test --manifest-path src-tauri/Cargo.toml --locked --lib -- ';
 assert.equal(run('true'),command+'--exact '+bundle);
 for(const value of ['false','','unknown'])assert.equal(run(value),command+'--skip config::tests');
 for(const value of ['true','false']){
  assert.throws(()=>run(value,'running 0 tests'));
  assert.throws(()=>run(value,undefined,101));
 }
});
