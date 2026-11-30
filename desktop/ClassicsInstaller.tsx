// 控制台提供向量下载和既有的逐书建库入口。预制资源使用程序管理的用户目录。
import {useEffect,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {listen} from '@tauri-apps/api/event';
import type {ClassicsProgress} from '../server/classics-package';

type Installed={version:string;directory:string|null;available:boolean};
type Release={bytes:number|null};
const size=(bytes:number)=>`${(bytes/1024/1024).toLocaleString('zh-CN',{maximumFractionDigits:1})} MB`;
const command=<T,>(operation:'status'|'info'|'install')=>invoke<T>('classics_operation',{request:{operation}});

export function ClassicsInstaller({native,running}:{native:boolean;running:boolean}){
 const [status,setStatus]=useState<Installed|null>(null),[release,setRelease]=useState<Release|null>(null);
 const [busy,setBusy]=useState(false),[checking,setChecking]=useState(native),[error,setError]=useState(''),[feedback,setFeedback]=useState('');
 const [progress,setProgress]=useState<ClassicsProgress|null>(null);
 useEffect(()=>{
  if(!native)return;
  let alive=true;
  void (async()=>{
   try{
    const installed=await command<Installed>('status');
    if(!alive)return;
    setStatus(installed);
    // 大小仅供参考，下载错误由点击下载后就地显示。
    if(!installed.directory)void command<Release>('info').then(info=>{if(alive)setRelease(info);}).catch(()=>{});
   }catch(error){if(alive)setError(String(error));}
   finally{if(alive)setChecking(false);}
  })();
  const unlisten=listen<ClassicsProgress>('classics-progress',event=>{if(alive)setProgress(event.payload);});
  return()=>{alive=false;void unlisten.then(stop=>stop()).catch(()=>{});};
 },[native]);
 async function install(){
  setError('');setFeedback('');setBusy(true);setProgress(null);
  try{
   const result=await command<Omit<Installed,'available'>>('install');
   setStatus({...result,available:true});
   setFeedback(`已安装。请${running?'重启服务':'启动服务'}，在嵌入模型设置中启用向量检索。`);
  }catch(error){setError(String(error));}
  finally{setBusy(false);setProgress(null);}
 }
 async function openEmbeddingSettings(){
  setError('');
  try{await invoke('open_reader',{embeddingSettings:true});}
  catch(error){setError(String(error));}
 }
 return <section className="card" aria-labelledby="classics-heading">
  <h2 id="classics-heading">故事卡向量检索</h2>
  <div className="classics-resource-row">
   <div>
    <p className="help">使用本机 Ollama。下载预制向量需 qwen3-embedding:0.6b。</p>
    {status?.directory
     ?<p className="backup-location"><strong>{status.available?'已安装':'已安装，当前书库不匹配'} · 书库 {status.version}</strong> {status.directory}</p>
     :checking?<p className="help">正在读取安装状态…</p>:status&&<p className="help">书库 {status.version}{release?.bytes?' · '+size(release.bytes):''}</p>}
    {!native?<p className="help">请在拾趣桌面应用中操作。</p>:!running&&<p className="help">启动服务后可自建向量索引。</p>}
   </div>
   <div className="classics-actions">
    {!status?.directory&&<button className="secondary" disabled={!native||busy||checking} onClick={()=>void install()}>{error?'重试下载预制向量':'下载预制向量'}</button>}
    <button className="secondary" disabled={!native||!running} onClick={()=>void openEmbeddingSettings()}>自建向量索引</button>
   </div>
  </div>
  {busy&&<p role="status">{progress?.phase==='downloading'?`正在下载 · ${size(progress.bytes??0)}${progress.total?' / '+size(progress.total):''}`:progress?.phase==='installing'?'正在安装…':'正在检查和校验…'}</p>}
  {error&&<p className="error" role="alert">{error}</p>}
  {feedback&&<p role="status">{feedback}</p>}
 </section>;
}
