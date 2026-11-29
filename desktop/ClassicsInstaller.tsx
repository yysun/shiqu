// 独立原典安装页复用本机选择器和 Node 安装进程，状态不进入作品库。
import {useEffect,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {listen} from '@tauri-apps/api/event';
import type {ClassicsProgress} from '../server/classics-package';

type Installed={version:string;directory:string|null};
type Release=Installed&{bytes:number|null};
const size=(bytes:number)=>`${(bytes/1024/1024).toLocaleString('zh-CN',{maximumFractionDigits:1})} MB`;

export function ClassicsInstaller({native,running,onClose}:{native:boolean;running:boolean;onClose:()=>void}){
 const [installed,setInstalled]=useState<Installed|null>(null),[release,setRelease]=useState<Release|null>(null);
 const [target,setTarget]=useState(''),[zip,setZip]=useState(''),[busy,setBusy]=useState(false),[checking,setChecking]=useState(false);
 const [error,setError]=useState(''),[downloadError,setDownloadError]=useState(''),[feedback,setFeedback]=useState(''),[progress,setProgress]=useState<ClassicsProgress|null>(null);
 const command=<T,>(operation:string,fields:object={})=>invoke<T>('classics_operation',{request:{operation,...fields}});
 async function checkRelease(){
  setChecking(true);setDownloadError('');
  try{setRelease(await command<Release>('info'));}catch(error){setRelease(null);setDownloadError(String(error));}
  finally{setChecking(false);}
 }
 useEffect(()=>{
  if(!native)return;
  let alive=true;
  void command<Installed>('status').then(value=>{if(alive)setInstalled(value);}).catch(error=>{if(alive)setError(String(error));});
  void checkRelease();
  const unlisten=listen<ClassicsProgress>('classics-progress',event=>{if(alive)setProgress(event.payload);});
  return()=>{alive=false;void unlisten.then(stop=>stop()).catch(()=>{});};
 },[native]);
 async function browse(kind:string,save:(value:string)=>void){
  try{const chosen=await invoke<string|null>('choose_path',{kind});if(chosen)save(chosen);}catch(error){setError(String(error));}
 }
 async function install(operation:'install'|'attach',local?:string){
  setError('');setFeedback('');setBusy(true);setProgress(null);
  try{
   const result=await command<Installed>(operation,{target:target.trim(),...(local?{zip:local}:{})});
   setInstalled(result);
   setFeedback(running?'已保存原典位置。重启服务后可按书选材。':'已保存原典位置。启动服务后可按书选材。');
  }catch(error){setError(String(error));}
  finally{setBusy(false);setProgress(null);}
 }
 return <section className="card" aria-labelledby="classics-heading">
  <div className="section-heading"><h2 id="classics-heading">安装古典书库</h2><p>原典、故事卡与预制向量安装在所选目录。</p></div>
  {installed&&<p className="backup-location"><strong>当前目录</strong> {installed.directory||'尚未安装'}</p>}
  <fieldset disabled={!native||busy}><legend className="sr-only">古典书库安装方式</legend>
   <label>目标目录<div className="input-row"><input value={target} onChange={event=>setTarget(event.target.value)}/><button type="button" className="secondary" onClick={()=>void browse('data',setTarget)}>选择目录</button></div></label>
   <div className="backup-panel">
    <h3>从 GitHub 下载</h3>
    {release?<p className="help">拾趣 {release.version} {release.bytes===null?'· 下载时读取大小':'· '+size(release.bytes)}</p>:<p className="help">{checking?'正在读取发行资源…':downloadError||'发布版本及大小将在桌面应用显示。'}</p>}
    <div className="backup-actions"><button className="secondary" disabled={!release||!target.trim()} onClick={()=>void install('install')}>下载并安装</button>
     {!release&&<button className="secondary" disabled={checking} onClick={()=>void checkRelease()}>重试检查下载</button>}</div>
   </div>
   <div className="backup-panel"><h3>本地资源</h3>
    <label>古典书库 ZIP<div className="input-row"><input value={zip} onChange={event=>setZip(event.target.value)}/><button className="secondary" onClick={()=>void browse('classicsZip',setZip)}>选择 ZIP</button></div></label>
    <div className="backup-actions"><button className="secondary" disabled={!target.trim()||!zip.trim()} onClick={()=>void install('install',zip.trim())}>安装本地 ZIP</button>
     <button className="secondary" disabled={!target.trim()} onClick={()=>void install('attach')}>使用目标目录中的原典</button></div>
   </div>
  </fieldset>
  {busy&&<p role="status">{progress?.phase==='downloading'?`正在下载 · ${size(progress.bytes??0)}${progress.total?' / '+size(progress.total):''}`:progress?.phase==='installing'?'正在安装原典…':'正在校验书库…'}</p>}
  {error&&<p className="error" role="alert">{error}</p>}
  {feedback&&<p role="status">{feedback}</p>}
  <div className="save-row"><button className="secondary" disabled={busy} onClick={onClose}>返回控制台</button></div>
 </section>;
}
