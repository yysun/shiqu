// 一键下载同版本原典。书库由程序定位，安装结果不写入作品库。
import {useEffect,useRef,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {listen} from '@tauri-apps/api/event';
import type {ClassicsProgress} from '../server/classics-package';

type Installed={version:string;directory:string|null};
type Release={version:string;bytes:number|null};
const size=(bytes:number)=>`${(bytes/1024/1024).toLocaleString('zh-CN',{maximumFractionDigits:1})} MB`;
const command=<T,>(operation:'status'|'info'|'install')=>invoke<T>('classics_operation',{request:{operation}});

export function ClassicsInstaller({native,running,onClose}:{native:boolean;running:boolean;onClose:()=>void}){
 const [status,setStatus]=useState<Installed|null>(null),[release,setRelease]=useState<Release|null>(null);
 const [busy,setBusy]=useState(false),[checking,setChecking]=useState(false),[error,setError]=useState(''),[feedback,setFeedback]=useState('');
 const [progress,setProgress]=useState<ClassicsProgress|null>(null),heading=useRef<HTMLHeadingElement>(null);
 async function refresh(){
  setChecking(true);setError('');
  try{
   const installed=await command<Installed>('status');
   setStatus(installed);
   if(!installed.directory)setRelease(await command<Release>('info'));
  }catch(error){setRelease(null);setError(String(error));}
  finally{setChecking(false);}
 }
 useEffect(()=>{
  heading.current?.focus();
  if(!native)return;
  let alive=true;
  void refresh();
  const unlisten=listen<ClassicsProgress>('classics-progress',event=>{if(alive)setProgress(event.payload);});
  return()=>{alive=false;void unlisten.then(stop=>stop()).catch(()=>{});};
 },[native]);
 async function install(){
  setError('');setFeedback('');setBusy(true);setProgress(null);
  try{
   setStatus(await command<Installed>('install'));
   setFeedback(running?'已安装。重启服务后可以按书选材。':'已安装。启动服务后可以按书选材。');
  }catch(error){setError(String(error));}
  finally{setBusy(false);setProgress(null);}
 }
 return <section className="card" aria-labelledby="classics-heading">
  <div className="section-heading"><h2 id="classics-heading" ref={heading} tabIndex={-1}>安装古典书库</h2><p>从 GitHub 下载同版本的原典、故事卡和预制向量。</p></div>
  <div className="backup-panel">
   {status?.directory?<p className="backup-location"><strong>已安装 · 拾趣 {status.version}</strong> {status.directory}</p>:<>
    {release?<p>拾趣 {release.version}{release.bytes===null?'':' · '+size(release.bytes)}</p>:<p className="help">{checking?'正在读取发行资源…':'下载版本及大小由桌面应用读取。'}</p>}
    <div className="backup-actions"><button className="secondary" disabled={!native||busy||checking} onClick={()=>void install()}>{error?'重试下载':'下载并安装'}</button></div>
   </>}
   {busy&&<p role="status">{progress?.phase==='downloading'?`正在下载 · ${size(progress.bytes??0)}${progress.total?' / '+size(progress.total):''}`:progress?.phase==='installing'?'正在安装原典…':'正在校验书库…'}</p>}
   {error&&<p className="error" role="alert">{error}</p>}
   {feedback&&<p role="status">{feedback}</p>}
  </div>
  <div className="save-row"><button className="secondary" disabled={busy} onClick={onClose}>返回控制台</button></div>
 </section>;
}
