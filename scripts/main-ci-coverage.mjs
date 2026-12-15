// 复用同一次 Main CI 实际跑完的文件。只读取 ZIP 中的报告，任何异常都回退到本地。
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {git,githubApi,verifiedMainCi} from './release-check.mjs';

export function cleanCommit(sha){
 return git(['rev-parse','HEAD'])===sha&&!git(['status','--porcelain','--untracked-files=all']);
}

function readReport(bytes){
 const directory=mkdtempSync(path.join(os.tmpdir(),'shiqu-ci-'));
 try{
  const archive=path.join(directory,'evidence.zip');
  writeFileSync(archive,bytes);
  return JSON.parse(execFileSync('unzip',['-p',archive,'test-plans/*/run.json'],{encoding:'utf8',stdio:'pipe',timeout:5000}));
 }finally{rmSync(directory,{recursive:true,force:true});}
}

export function verifiedCoverage(sha,tests,get=githubApi){
 const ci=verifiedMainCi(sha,get);
 if(!ci?.suites)return null;
 const api='repos/yysun/shiqu/actions',name='javascript-test-evidence-'+ci.attempt;
 const {artifacts,total_count}=get(api+'/runs/'+ci.run+'/artifacts?name='+name);
 if(total_count!==1||artifacts.length!==1)return null;
 const [item]=artifacts;
 if(item.name!==name||item.expired!==false||!Number.isSafeInteger(item.id)||item.id<1||
    item.workflow_run?.id!==ci.run||item.workflow_run.head_sha!==sha||item.workflow_run.head_branch!=='main')return null;
 const bytes=get(api+'/artifacts/'+item.id+'/zip',{binary:true});
 if('sha256:'+createHash('sha256').update(bytes).digest('hex')!==item.digest)return null;
 const report=readReport(bytes);
 if(report.commit!==sha||report.exitCode!==0||report.ci?.run!==ci.run||report.ci.attempt!==ci.attempt||
    report.platform!==process.platform||report.ci.arch!==process.arch||report.ci.node!==process.versions.node)return null;
 if(!report.batches.every(batch=>batch.exitCode===0))return null;
 const planned=new Set(report.tests.filter(test=>test.mode==='full'&&test.level!=='browser-e2e').map(test=>test.file));
 const passed=new Set(report.batches.filter(batch=>batch.mode==='full'&&batch.runtime==='source').flatMap(batch=>batch.files));
 const files=tests.filter(file=>planned.has(file)&&passed.has(file));
 return files.length?{url:ci.url,artifact:item.id,digest:item.digest,files}:null;
}

export function mainCiCoverage(sha,tests){
 try{
  if(process.platform!=='darwin'||!cleanCommit(sha))return null;
  const coverage=verifiedCoverage(sha,tests);
  return coverage&&cleanCommit(sha)?coverage:null;
 }catch{return null;}
}
