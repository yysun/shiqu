// 提交读者粘贴的正文，直接进入共用准备流程。
import {useId} from 'react';
import {ArrowRight} from 'lucide-react';
import {manuscriptTextLimit,type Manuscript} from '@/lib/reader-source-types';

export type OriginalDraft={title:string;author:string;text:string};
const emptyDraft:OriginalDraft={title:'',author:'',text:''};

export default function StoryOriginalInput({draft=emptyDraft,busy,onChange,onSubmit}:{draft?:OriginalDraft;busy:boolean;onChange:(draft:OriginalDraft)=>void;onSubmit:(source:Manuscript)=>Promise<void>}){
 const hintId=useId();
 const hint=!draft.text.trim()?'请填写原文。':draft.text.length>manuscriptTextLimit?'原文最多 12,000 字，请保留要制作的段落。':'';
 function edit(patch:Partial<OriginalDraft>){onChange({...draft,...patch});}
 async function submit(){
  if(busy||hint)return;
  await onSubmit({kind:'original',title:draft.title.trim()||'未命名故事',author:draft.author.trim()||undefined,text:draft.text});
 }
 return <form className="yu-discovery-original" onSubmit={event=>{event.preventDefault();void submit();}}>
  <div className="yu-discovery-fields">
   <label className="yu-custom-input">原文<textarea rows={6} disabled={busy} value={draft.text}
    placeholder="输入或粘贴这篇故事的原文" onChange={event=>edit({text:event.target.value})}/></label>
   <div className="yu-discovery-original-details">
    <label className="yu-custom-input">标题（选填）<input disabled={busy} maxLength={100} value={draft.title} onChange={event=>edit({title:event.target.value})}/></label>
    <label className="yu-custom-input">原作者（选填）<input disabled={busy} maxLength={100} value={draft.author} onChange={event=>edit({author:event.target.value})}/></label>
   </div>
  </div>
  <div className="yu-discovery-next">
   {hint&&<p id={hintId} className="yu-discovery-note">{hint}</p>}
   <button type="submit" className="yu-primary" aria-describedby={hint?hintId:undefined} disabled={busy||!!hint}>
    {busy?'正在保存任务…':'下一步'}<ArrowRight size={19} aria-hidden="true"/>
   </button>
  </div>
 </form>;
}
