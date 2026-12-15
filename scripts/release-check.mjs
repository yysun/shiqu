// 只有标签钩子能复用结果。手动运行始终重测，并先撤销该提交的旧记录。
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
  pnpm(['run',current?'release:verify':'release:check'],cwd,env);
  if(current&&before&&clean()&&before===signature()){
   writeFileSync(fd,before);
   console.log(`Recorded successful release:check for ${sha}.`);
  }
 }finally{closeSync(fd);}
}

if(import.meta.main)checkRelease();
