// 手动构建后记录实际验收的安装包。标签发布只能取同一运行、同一构件和同一字节。
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {closeSync,createReadStream,mkdirSync,openSync,rmSync,statSync,writeFileSync} from 'node:fs';
import path from 'node:path';

const repo='yysun/shiqu';
const packages=[
 ['shiqu-standard-macos-arm64','shiqu-standard-macos-arm64.dmg'],
 ['shiqu-standard-windows-x64','shiqu-standard-windows-x64-setup.exe'],
];
const endpoint='repos/'+repo+'/';
const runPrefix='https://github.com/'+repo+'/actions/runs/';
const api=route=>JSON.parse(execFileSync('gh',['api',endpoint+route],{encoding:'utf8',maxBuffer:8*1024*1024}));

export function releaseTag(sha){
 assert.match(sha,/^[a-f0-9]{40}$/);
 const read=file=>execFileSync('git',['show',sha+':'+file],{encoding:'utf8'});
 const version=JSON.parse(read('package.json')).version;
 assert.match(version,/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
 assert.equal(JSON.parse(read('src-tauri/tauri.conf.json')).version,version,'Tauri version mismatch');
 for(const file of ['src-tauri/Cargo.toml','src-tauri/Cargo.lock']){
  assert.equal(read(file).match(/^name = "shiqu-desktop"\r?\nversion = "([^"]+)"/m)?.[1],version,file+' version mismatch');
 }
 return 'v'+version;
}

// 签核记录在候选提交之后推送。固定一次 main 快照，不按时间猜测最近一次构建。
export function evidence(sha,get=api){
 const head=get('git/ref/heads/main').object.sha;
 assert.match(head,/^[a-f0-9]{40}$/);
 const root='contents/.tests/regression/evidence';
 const dirs=get(root+'?ref='+head).filter(entry=>entry.type==='dir'&&/^\d{8}-[0-9a-f]{8}$/.test(entry.name)&&entry.name.endsWith('-'+sha.slice(0,8)));
 assert.equal(dirs.length,1,'Expected one verified evidence directory for '+sha);
 const record=get(root+'/'+dirs[0].name+'/installers.json?ref='+head);
 assert.equal(record.encoding,'base64');
 const data=JSON.parse(Buffer.from(record.content,'base64').toString());
 assert.equal(data.candidate,sha,'Candidate SHA mismatch');
 assert.equal(data.event,'workflow_dispatch');
 assert.ok(Array.isArray(data.installers)&&data.installers.length===packages.length,'Missing installer evidence');
 return data;
}

export function selectArtifacts(sha,workflow,verified,get=api){
 const id=workflow.slice(runPrefix.length);
 assert.ok(workflow===runPrefix+id&&/^[1-9]\d*$/.test(id),'Invalid desktop run URL');
 const route='actions/runs/'+id;
 const run=get(route);
 assert.equal(String(run.id),id);
 assert.equal(run.path,'.github/workflows/desktop-release.yml');
 assert.equal(run.head_repository.full_name,repo);
 assert.equal(run.event,'workflow_dispatch');
 assert.equal(run.head_branch,'main');
 assert.equal(run.head_sha,sha);
 assert.equal(run.status,'completed');
 assert.equal(run.conclusion,'success');
 const {artifacts,total_count}=get(route+'/artifacts?per_page=100');
 assert.equal(artifacts.length,total_count,'Incomplete artifact list');
 return packages.map(([name,file])=>{
  const matches=artifacts.filter(item=>item.name===name);
  assert.equal(matches.length,1,'Expected one artifact for '+name);
  const item=matches[0];
  assert.equal(item.expired,false,'Expired artifact: '+name);
  assert.ok(Number.isSafeInteger(item.id)&&item.id>0);
  assert.match(item.digest,/^sha256:[0-9a-f]{64}$/);
  const expected=verified?.find(entry=>entry.file===file);
  if(verified){
   assert.equal(expected?.id,item.id,'Artifact ID changed: '+file);
   assert.equal(expected.zip,item.digest,'Archive digest changed: '+file);
  }
  return {file,id:item.id,zip:item.digest,expected};
 });
}

function redirect(command,args,filename){
 const fd=openSync(filename,'wx');
 try{execFileSync(command,args,{stdio:['ignore',fd,'inherit']});}finally{closeSync(fd);}
}
async function digest(file){
 const hash=createHash('sha256');
 for await(const chunk of createReadStream(file))hash.update(chunk);
 return hash.digest('hex');
}

// 打标签前复查已验收的本地文件及远端构件身份，无需再下载两份安装包。
export async function checkInstaller(directory,{file,id,zip,expected}){
 const installer=path.join(directory,file);
 const bytes=statSync(installer).size,sha256=await digest(installer);
 assert.ok(bytes>0,'Empty installer: '+file);
 if(expected){
  assert.equal(bytes,expected.bytes,'Installer size mismatch: '+file);
  assert.equal(sha256,expected.sha256,'Installer checksum mismatch: '+file);
 }
 return {file,id,zip,bytes,sha256};
}

export async function prepare(directory,artifacts,download=(id,file)=>redirect('gh',['api',endpoint+'actions/artifacts/'+id+'/zip'],file)){
 mkdirSync(directory);
 const installers=[];
 for(const artifact of artifacts){
  const {file,id,zip}=artifact;
  const archive=path.resolve(directory,id+'.zip'),installer=path.join(directory,file);
  download(id,archive);
  assert.equal('sha256:'+await digest(archive),zip,'Downloaded archive mismatch: '+file);
  // 只允许预期的单个文件，解压到固定目标，不采用归档内的路径。
  assert.equal(execFileSync('unzip',['-Z1',archive],{encoding:'utf8'}).trimEnd(),file,'Unexpected archive contents');
  redirect('unzip',['-p',archive,file],installer);
  rmSync(archive);
  installers.push(await checkInstaller(directory,artifact));
 }
 writeFileSync(path.join(directory,'SHA256SUMS.txt'),installers.map(i=>i.sha256+'  '+i.file+'\n').join(''));
 return installers;
}

if(import.meta.main){
 const [mode,sha,source,output,...rest]=process.argv.slice(2);
 assert.ok(['collect','preflight','verify'].includes(mode)&&output&&!rest.length,'Usage: node scripts/desktop-candidate.mjs collect|preflight|verify <commit> <run-id|tag> <directory>');
 const tag=releaseTag(sha);
 if(mode!=='collect')assert.equal(source,tag,'Tag must match the candidate version');
 const record=mode==='collect'?null:evidence(sha);
 const workflow=record?record.workflow:runPrefix+source;
 const artifacts=selectArtifacts(sha,workflow,record?.installers);
 const installers=mode==='preflight'?await Promise.all(artifacts.map(item=>checkInstaller(output,item))):await prepare(output,artifacts);
 if(!record)writeFileSync(path.join(output,'installers.json'),JSON.stringify({candidate:sha,event:'workflow_dispatch',workflow,time:new Date().toISOString(),installers},null,2)+'\n');
 console.log('Verified',tag,sha,workflow,installers);
}
