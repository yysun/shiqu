// 每个标签提交在隔离工作区核对通过记录，未命中时执行完整发布检查。
import {git,checkRelease} from './release-check.mjs';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';

try{
 const commits=new Set();
 for(const line of readFileSync(0,'utf8').trim().split('\n')){
  const [,oid,remoteRef]=line.trim().split(/\s+/);
  if(!remoteRef?.startsWith('refs/tags/v')||/^0+$/.test(oid))continue;
  commits.add(git(['rev-parse','--verify',`${oid}^{commit}`]));
 }
 if(commits.size){
  const env={...process.env};
  // 清除钩子专用的 Git 变量，防止嵌套测试仓库误用当前检出。
  for(const name of git(['rev-parse','--local-env-vars']).split('\n'))delete env[name];
  for(const commit of commits){
   const temporary=mkdtempSync(path.join(os.tmpdir(),'shiqu-release-check-')),checkout=path.join(temporary,'checkout');
   let added=false;
   try{
    git(['worktree','add','--quiet','--detach',checkout,commit],{env});added=true;
    checkRelease({cwd:checkout,env,commit});
   }finally{
    if(added)git(['worktree','remove','--force',checkout],{env});
    rmSync(temporary,{recursive:true,force:true});
   }
  }
 }
}catch(error){
 console.error(`Release pre-push check failed: ${error.message}`);
 process.exitCode=1;
}
