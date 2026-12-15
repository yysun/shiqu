// 仅标签钩子复用整次结果。干净候选可复用 Main CI 的类型检查、lint 和完整发布冒烟。
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {closeSync,openSync,readFileSync,unlinkSync,writeFileSync} from 'node:fs';
import path from 'node:path';

export function git(args,options={}){
 const result=spawnSync('git',args,{encoding:'utf8',...options});
 if(result.status!==0)throw Error(result.stderr||result.error?.message||'Git command failed.');
 return result.stdout.trim();
}
function pnpm(args,cwd,env,capture=false){
 // Windows 的 pnpm.cmd 需要 shell，只传入固定参数。
 const result=spawnSync('pnpm',args,{cwd,env,shell:process.platform==='win32',encoding:'utf8',stdio:capture?'pipe':'inherit'});
 if(result.status!==0)throw Error(result.stderr||result.error?.message||`pnpm ${args.join(' ')} failed.`);
 return result.stdout?.trim();
}

// 不按成功状态过滤，避免最新一次推送或重试失败时误用旧结果。
export function verifiedMainCi(sha,get){
 const repo='yysun/shiqu',api='repos/'+repo+'/actions';
 const passed=item=>item?.status==='completed'&&item.conclusion==='success';
 const unique=(items,name)=>{
  const matches=items.filter(item=>item.name===name);
  return matches.length===1&&passed(matches[0])?matches[0]:null;
 };
 const run=get(api+'/workflows/main-ci.yml/runs?branch=main&event=push&head_sha='+sha+'&per_page=1').workflow_runs[0];
 if(!passed(run)||run.repository?.full_name!==repo||run.head_repository?.full_name!==repo||
    run.path!=='.github/workflows/main-ci.yml'||run.event!=='push'||run.head_branch!=='main'||run.head_sha!==sha||
    ![run.id,run.run_attempt].every(n=>Number.isSafeInteger(n)&&n>0))return null;
 const attempt='/runs/'+run.id+'/attempts/'+run.run_attempt;
 const {jobs,total_count}=get(api+attempt+'/jobs?per_page=100');
 if(jobs.length!==total_count)return null;
 const js=unique(jobs,'JavaScript checks'),shared=unique(jobs,'Shared checks');
 if(![js,shared].every(job=>job?.head_sha===sha&&job.run_id===run.id&&job.run_attempt===run.run_attempt))return null;
 // 文档提交的整个任务可以成功，但两个步骤都被跳过。
 if(!unique(js.steps,'Run pnpm typecheck')||!unique(js.steps,'Run pnpm lint'))return null;
 const suites=Boolean(unique(js.steps,'Affected JavaScript suites'));
 const smoke=suites&&Boolean(unique(js.steps,'Release smoke coverage (macOS)'));
 return {url:'https://github.com/'+repo+'/actions'+attempt,run:run.id,attempt:run.run_attempt,suites,smoke};
}

export function githubApi(route,{cwd=process.cwd(),env=process.env,binary=false}={}){
 const result=spawnSync('gh',['api','--hostname','github.com',route],{
  cwd,env:{...env,GH_PROMPT_DISABLED:'1'},timeout:binary?15000:5000,maxBuffer:16*1024*1024
 });
 if(result.status!==0||result.error)throw Error('GitHub Actions unavailable');
 return binary?result.stdout:JSON.parse(result.stdout.toString('utf8'));
}

function mainCi(sha,cwd,env){
 try{return verifiedMainCi(sha,route=>githubApi(route,{cwd,env}));}catch{return null;}
}

function fingerprint(commit,packageManager,cwd,env){
 const node=readFileSync(path.join(cwd,'.nvmrc'),'utf8').trim();
 if(process.versions.node!==node)throw Error(`Release checks require Node ${node}. Run nvm use first.`);
 const version=pnpm(['--version'],cwd,env,true);
 if(!version||version!==packageManager?.match(/^pnpm@([^+]+)/)?.[1])throw Error(`Use ${packageManager} for release checks.`);
 const fmt=spawnSync('cargo',['fmt','--version'],{cwd,env,encoding:'utf8'});
 if(fmt.status!==0||!fmt.stdout.trim())return null;
 return createHash('sha256').update(JSON.stringify([commit,node,version,fmt.stdout.trim(),process.platform,process.arch]))
  .update(readFileSync(import.meta.filename)).digest('hex');
}

export function checkRelease({cwd=process.cwd(),env=process.env,commit}={}){
 const options={cwd,env};
 const head=()=>git(['rev-parse','HEAD'],options);
 const sha=commit??head();
 const clean=()=>head()===sha&&!git(['status','--porcelain','--untracked-files=all'],options);
 const receipt=path.join(git(['rev-parse','--path-format=absolute','--git-common-dir'],options),'shiqu-release-'+sha);
 const {scripts,packageManager}=JSON.parse(readFileSync(path.join(cwd,'package.json'),'utf8'));
 const signature=()=>fingerprint(sha,packageManager,cwd,env);
 // 旧标签仍按当时的入口执行，不用当前版本的脚本代替历史门禁。
 const current=scripts?.['release:check']==='node scripts/release-check.mjs';
 const key=commit?signature():null;
 if(commit&&current&&key){
  try{
   if(readFileSync(receipt,'utf8')===key){
    console.log(`Reusing successful release:check for ${sha}.`);
    return;
   }
  }catch(error){if(error.code!=='ENOENT')throw error;}
 }
 try{unlinkSync(receipt);}catch(error){if(error.code!=='ENOENT')throw error;}
 if(!clean()){
  if(commit)throw Error(`Expected a clean checkout of ${sha}.`);
  console.log('Working tree has changes. Checking locally without saving a release result.');
  pnpm(['run','release:verify'],cwd,env);
  return;
 }
 const before=commit?key:signature();
 console.log(`Checking release commit ${sha}.`);
 // 新检查会移除旧路径。并发的早期检查即使晚结束，也只能写入已解绑的文件。
 const fd=openSync(receipt,'wx',0o600);
 try{
  pnpm(['install','--frozen-lockfile'],cwd,env);
  // 旧版或新增门禁的提交必须保留原有检查链。
  const canSplit=current&&scripts['release:verify']==='pnpm typecheck && pnpm lint && pnpm run release:smoke';
  const ci=canSplit&&mainCi(sha,cwd,env);
  const reuse=ci&&clean();
  const smoke=reuse&&ci.smoke&&process.platform==='darwin'&&scripts['release:smoke']==='pnpm test:e2e --gate=release && pnpm run release:format';
  if(reuse){
   console.log(`Reusing Main CI typecheck and lint for ${sha} from ${ci.url}`);
   console.log(smoke?'Reusing full release smoke coverage from the same Main CI attempt.':'Running release smoke locally.');
   pnpm(['run',smoke?'release:format':'release:smoke'],cwd,env);
  }else{
   if(canSplit)console.log('No verified Main CI typecheck and lint pair. Running both locally.');
   pnpm(['run',current?'release:verify':'release:check'],cwd,env);
  }
  if(current&&before&&clean()&&before===signature()){
   writeFileSync(fd,before);
   // 验收工具仅保留日志末尾，随结果保留复用证据。
   console.log(`Recorded successful release:check for ${sha}.`+(reuse?' Main CI '+ci.url:''));
  }
 }finally{closeSync(fd);}
}

if(import.meta.main)checkRelease();
