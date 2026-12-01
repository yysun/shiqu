// 单篇原文可手动输入或从公开网页读取，核对后进入共用准备流程。
import {useEffect,useId,useRef,useState} from 'react';
import {ArrowRight} from 'lucide-react';
import {manuscriptTextLimit,manuscriptWebUrlSchema,type Manuscript,type ManuscriptPreview} from '@/lib/reader-source-types';
import StoryFlowAction from './StoryFlowAction';

export type OriginalMode='paste'|'url';
export type OriginalDraft={
 url:string;title:string;author:string;text:string;license:string;
 loaded?:{inputUrl:string;sourceUrl:string};
};
const emptyDraft:OriginalDraft={url:'',title:'',author:'',text:'',license:''};

export default function StoryOriginalInput({mode,draft=emptyDraft,busy,onChange,onSubmit}:{mode:OriginalMode;draft?:OriginalDraft;busy:boolean;onChange:(draft:OriginalDraft)=>void;onSubmit:(source:Manuscript)=>Promise<void>}){
 const [loading,setLoading]=useState(false),[error,setError]=useState('');
 const pending=useRef<AbortController|null>(null),hintId=useId();
 useEffect(()=>()=>pending.current?.abort(),[]);
 const url=draft.url.trim(),web=mode==='url';
 const loaded=draft.loaded?.inputUrl===url?draft.loaded:undefined;
 const showText=!web||!!loaded;
 const validAddress=web&&manuscriptWebUrlSchema.safeParse(url).success;
 const hint=loading?'':!showText?(url&&!validAddress?'请输入有效的公开网页或 TXT 地址。':'先读取网页原文。'):!draft.text.trim()?'请填写原文。'
  :draft.text.length>manuscriptTextLimit?'原文最多 12,000 字，请保留要制作的段落。'
  :web&&!draft.license.trim()?'请填写原文的使用依据。':'';
 const disabled=busy||loading;
 function edit(patch:Partial<OriginalDraft>){onChange({...draft,...patch});}
 function editUrl(value:string){
  pending.current?.abort();pending.current=null;
  setLoading(false);setError('');edit({url:value});
 }
 async function readUrl(){
  if(!validAddress||busy||pending.current||loaded)return;
  const controller=new AbortController();
  pending.current=controller;setError('');setLoading(true);
  const fallback='暂时无法读取网页，请重试或粘贴原文。';
  try{
   const response=await fetch('/api/reader/manuscripts/preview',{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({url}),signal:controller.signal});
   const preview:(ManuscriptPreview&{error?:string})|null=await response.json().catch(()=>null);
   if(!response.ok||!preview)throw Error(preview?.error||fallback);
   if(!controller.signal.aborted)edit({loaded:{inputUrl:url,sourceUrl:preview.url},title:preview.title,text:preview.text,author:'',license:''});
  }catch(error){
   if(!controller.signal.aborted)setError(error instanceof Error&&error.name!=='TypeError'?error.message:fallback);
  }finally{
   if(pending.current===controller)pending.current=null;
   if(!controller.signal.aborted)setLoading(false);
  }
 }
 async function submit(){
  if(disabled||hint)return;
  const source={title:draft.title.trim()||'未命名故事',author:draft.author.trim()||undefined,text:draft.text};
  await onSubmit(loaded?{...source,kind:'web',url:loaded.sourceUrl,license:draft.license.trim()}:{...source,kind:'original'});
 }
 return <form className="yu-discovery-original" onSubmit={event=>{event.preventDefault();void submit();}}>
  <div className="yu-discovery-fields">
  {web&&<div className="yu-discovery-url">
   <div className="yu-discovery-url-row">
    <label className="yu-custom-input">原文网址<input type="url" inputMode="url" maxLength={1000} disabled={busy}
     placeholder="https://" value={draft.url} onChange={event=>editUrl(event.target.value)}/></label>
    {!loaded&&<StoryFlowAction disabled={disabled||!validAddress} onClick={readUrl}>读取原文</StoryFlowAction>}
   </div>
   {loading&&<p className="yu-discovery-note" role="status">正在读取网页…</p>}
   {error&&<p className="yu-discovery-error" role="alert">{error}</p>}
   {loaded&&<p className="yu-discovery-note" role="status">已读取网页。请核对正文，可保留需要的段落。</p>}
  </div>}
  {showText&&<>
   <label className="yu-custom-input">原文<textarea rows={6} disabled={disabled} value={draft.text}
    placeholder="输入或粘贴这篇故事的原文" onChange={event=>edit({text:event.target.value})}/></label>
   <div className="yu-discovery-original-details">
    <label className="yu-custom-input">标题（选填）<input disabled={disabled} maxLength={100} value={draft.title} onChange={event=>edit({title:event.target.value})}/></label>
    <label className="yu-custom-input">原作者（选填）<input disabled={disabled} maxLength={100} value={draft.author} onChange={event=>edit({author:event.target.value})}/></label>
   </div>
   {web&&<label className="yu-custom-input">使用依据<input disabled={disabled} maxLength={1000} value={draft.license}
    placeholder="例如：公版或作者授权" onChange={event=>edit({license:event.target.value})}/></label>}
  </>}
  </div>
  <div className="yu-discovery-next">
   {hint&&<p id={hintId} className="yu-discovery-note">{hint}</p>}
   <button type="submit" className="yu-primary" aria-describedby={hint?hintId:undefined} disabled={disabled||!!hint}>
    {busy?'正在保存任务…':'下一步'}<ArrowRight size={19} aria-hidden="true"/>
   </button>
  </div>
 </form>;
}
