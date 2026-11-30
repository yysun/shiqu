// 原典和向量各自下载到程序管理的书库版本目录。
import {useEffect,useRef,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {listen} from '@tauri-apps/api/event';
import type {ClassicsProgress} from '../server/classics-package';
import type {ClassicsResource} from '../server/classics-paths';

type Installed={version:string;directory:string|null};
type Release={version:string;bytes:number|null};
const size=(bytes:number)=>`${(bytes/1024/1024).toLocaleString('zh-CN',{maximumFractionDigits:1})} MB`;
const command=<T,>(resource:ClassicsResource,operation:'status'|'info'|'install')=>invoke<T>('classics_operation',{request:{resource,operation}});

function ResourcePanel({resource,native,running,locked,setInstalling,onInstalled,requiresBooks=false}:{resource:ClassicsResource;native:boolean;running:boolean;locked:boolean;setInstalling:(resource:ClassicsResource|null)=>void;onInstalled?:()=>void;requiresBooks?:boolean}){
 const vectors=resource==='vectors',title=vectors?'预制向量':'原典和故事卡';
 const [status,setStatus]=useState<Installed|null>(null),[release,setRelease]=useState<Release|null>(null);
 const [busy,setBusy]=useState(false),[checking,setChecking]=useState(native),[error,setError]=useState(''),[feedback,setFeedback]=useState('');
 const [progress,setProgress]=useState<ClassicsProgress|null>(null);
 useEffect(()=>{
  if(!native)return;
  let alive=true;
  void (async()=>{
   try{
    const installed=await command<Installed>(resource,'status');
    if(!alive)return;
    setStatus(installed);
    if(installed.directory)onInstalled?.();
    else{const info=await command<Release>(resource,'info');if(alive)setRelease(info);}
   }catch(error){if(alive)setError(String(error));}
   finally{if(alive)setChecking(false);}
  })();
  const unlisten=listen<ClassicsProgress>('classics-progress',event=>{if(alive)setProgress(event.payload);});
  return()=>{alive=false;void unlisten.then(stop=>stop()).catch(()=>{});};
 },[native,resource,onInstalled]);
 async function install(){
  setError('');setFeedback('');setInstalling(resource);setBusy(true);setProgress(null);
  try{
   setStatus(await command<Installed>(resource,'install'));
   onInstalled?.();
   const action=running?'重启服务':'启动服务';
   setFeedback(vectors?`已安装。请${action}，在嵌入模型设置中启用向量检索。`:`已安装。${action}后可以按书选材。`);
  }catch(error){setError(String(error));}
  finally{setInstalling(null);setBusy(false);setProgress(null);}
 }
 return <div className="backup-panel">
  <h3>{title}</h3>
  <p className="help">{vectors?'语义检索使用本机 Ollama 和 qwen3-embedding:0.6b。':'安装后可按书、章节和关键词查找。'}</p>
  {status?.directory?<p className="backup-location"><strong>已安装 · 书库 {status.version}</strong> {status.directory}</p>:<>
   {release?<p>书库 {release.version}{release.bytes===null?'':' · '+size(release.bytes)}</p>:<p className="help">{checking?'正在读取发行资源…':'下载版本及大小由桌面应用读取。'}</p>}
   {requiresBooks&&native&&<p className="help">先安装同版原典和故事卡，再下载预制向量。</p>}
   <div className="backup-actions"><button className="secondary" disabled={!native||locked||checking||requiresBooks} onClick={()=>void install()}>{error?`重试下载${title}`:`下载${title}`}</button></div>
  </>}
  {busy&&<p role="status">{progress?.phase==='downloading'?`正在下载 · ${size(progress.bytes??0)}${progress.total?' / '+size(progress.total):''}`:progress?.phase==='installing'?'正在安装…':'正在检查和校验…'}</p>}
  {error&&<p className="error" role="alert">{error}</p>}
  {feedback&&<p role="status">{feedback}</p>}
 </div>;
}

export function ClassicsInstaller({native,running,onClose}:{native:boolean;running:boolean;onClose:()=>void}){
 const [installing,setInstalling]=useState<ClassicsResource|null>(null),[booksInstalled,setBooksInstalled]=useState(false);
 const heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>heading.current?.focus(),[]);
 const onBooksInstalled=useRef(()=>setBooksInstalled(true)).current;
 const controls={native,running,locked:installing!==null,setInstalling};
 return <section className="card" aria-labelledby="classics-heading">
  <div className="section-heading"><h2 id="classics-heading" ref={heading} tabIndex={-1}>安装古典书库</h2><p>从 GitHub 下载当前应用指定的书库版本。</p></div>
  <ResourcePanel resource="books" {...controls} onInstalled={onBooksInstalled}/>
  <ResourcePanel resource="vectors" {...controls} requiresBooks={!booksInstalled}/>
  <div className="save-row"><button className="secondary" disabled={installing!==null} onClick={onClose}>返回控制台</button></div>
 </section>;
}
