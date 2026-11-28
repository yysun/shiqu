// 已完成作品的横版插图步骤：显示后台进度，并提供启动、暂停、恢复及重试的文字链接。
// 横图操作仅提交到套图来源版本的横图接口。
import {productionServiceMessages} from '@/lib/production-lifecycle';
import {useEffect,useEffectEvent,useRef,useState} from 'react';
import type {LandscapeCommand,EarlierLandscapeWork,LandscapeStatus,LandscapePdfMark,LandscapePrintSet,LandscapePrintSetInfo} from '@/lib/reader-production';
import {getArtStyle,type ArtStyleId} from '@/lib/reader-styles';
import type {ProductionStageState} from '@/lib/production-stages';
import {ProductionTimelineRow} from './ProductionTimeline';
import Sheet from './StorySheet';
import StoryArtStylePicker from './StoryArtStylePicker';
import StoryFlowAction from './StoryFlowAction';
import {request} from './shared';

const printServiceMessages={...productionServiceMessages,'snapshot-unavailable':'这套横图原用的绘图服务不可用。'};

export function storyLandscapeRoute(id:string){return `reader/sessions/${encodeURIComponent(id)}/landscape`;}
export function landscapeSetList(id:string):Promise<LandscapePrintSetInfo[]>{return request(storyLandscapeRoute(id)+'/sets?summary=1');}
const setStates={completed:'已完成',running:'生成中',paused:'已暂停',partial:'缺图'};
function landscapeSetRows(sets:LandscapePrintSetInfo[]){
 const rows=sets.map(set=>({
  set,
  style:set.artStyle?getArtStyle(set.artStyle).label:'画风未记录',
  revision:set.matchesSavedPages?'':`原分镜第 ${set.revision} 版`,
  setNumber:'',
 }));
 const byStyle=new Map<string,typeof rows>();
 for(const row of rows){
  const group=byStyle.get(row.style);
  if(group)group.push(row);
  else byStyle.set(row.style,[row]);
 }
 // 套图列表按最新优先返回，同画风从最早一套起编号。
 for(const group of byStyle.values()){
  if(group.length<2)continue;
  group.forEach((row,index)=>{row.setNumber=`第 ${group.length-index} 套`;});
 }
 return rows;
}
const frameCount=(set:LandscapePrintSetInfo)=>`${set.ready}/${set.total} 幅`;
function landscapeSetLabel({set,style,setNumber,revision}:ReturnType<typeof landscapeSetRows>[number]){
 return [style,setNumber,`${setStates[set.state]} ${frameCount(set)}`,revision].filter(Boolean).join(' · ');
}
export function landscapeSetOptions(sets:LandscapePrintSetInfo[]){
 return landscapeSetRows(sets).map(row=>({id:row.set.id,label:landscapeSetLabel(row)}));
}
/** 当前版没有横图任务时，步骤显示已有套图的完成情况。 */
export function landscapeStepCompleted(status:LandscapeStatus|null,sets:LandscapePrintSetInfo[]){
 return status?.state==='completed'||status?.state==='idle'&&sets.some(set=>set.state==='completed');
}

type LandscapePreviewSource=Pick<LandscapePrintSet,'story'|'images'>&{id:string;mark:LandscapePdfMark};
export type PrintPdfFormat='pdf-landscape'|'pdf-letter';
export type LandscapePreviewExport=(format:PrintPdfFormat,storyId:string,sets:LandscapePrintSetInfo[],source:LandscapePreviewSource)=>boolean;
export function LandscapePreview({storyId,setId,onClose,onExport,tone}:{storyId:string;setId?:string;onClose:()=>void;onExport?:LandscapePreviewExport;tone?:'dark'}){
 const [attempt,retry]=useState(0);
 const [setList,setSetList]=useState<LandscapePrintSetInfo[]|{error:string}|null>(null);
 const [choice,setChoice]=useState(setId);
 useEffect(()=>{
  let live=true;
  void landscapeSetList(storyId).then(sets=>{
   if(live)setSetList(sets);
  }).catch(error=>{
   if(live)setSetList({error:error instanceof Error?error.message:'暂时无法读取横图套图。'});
  });
  return()=>{live=false;};
 },[storyId,attempt]);
 const sets=Array.isArray(setList)?setList:[];
 const selected=sets.find(set=>set.id===choice)??sets.find(set=>set.state==='completed')??sets.find(set=>set.ready>0)??sets[0];
 const picker=selected&&<select className="landscape-preview-set" aria-label="横图套图" value={selected.id} onChange={event=>setChoice(event.target.value)}>
  {landscapeSetOptions(sets).map(({id,label})=><option key={id} value={id}>{label}</option>)}
 </select>;
 return <Sheet title="横版插图" hideTitle headerAction={picker} onClose={onClose}>
  <div className="landscape-preview">
   {!setList?<p role="status">正在读取横图套图…</p>:'error' in setList?<div className="production-stage-actions">
    <p className="yu-batch-error" role="alert">{setList.error}</p>
    <StoryFlowAction tone={tone} onClick={()=>{setSetList(null);retry(value=>value+1);}}>重新读取套图</StoryFlowAction>
   </div>:selected?<LandscapePreviewTrack key={selected.id} storyId={storyId} setId={selected.id} tone={tone} onExport={onExport?(format,source)=>{
    if(onExport(format,storyId,sets,source))onClose();
   }:undefined}/>:<p>这篇故事暂无横版插图。</p>}
  </div>
 </Sheet>;
}

function LandscapePreviewTrack({storyId,setId,tone,onExport}:{storyId:string;setId:string;tone?:'dark';onExport?:(format:PrintPdfFormat,source:LandscapePreviewSource)=>void}){
 const [attempt,retry]=useState(0);
 const [result,setResult]=useState<LandscapePreviewSource|{error:string}|null>(null);
 useEffect(()=>{
  let live=true;
  async function readPreview(){
   const route=`reader/sessions/${encodeURIComponent(storyId)}/export?layout=landscape&setId=${encodeURIComponent(setId)}`;
   const source:LandscapePreviewSource=await request(route);
   if(source.mark?.setId!==setId||!source.story?.pages.length||source.images?.length!==source.story.pages.length)
    throw Error('横图与配文无法对应，请重新读取套图。');
   if(live)setResult(source);
  }
  void readPreview().catch(error=>{
   if(live)setResult({error:error instanceof Error?error.message:'暂时无法读取横图套图。'});
  });
  return()=>{live=false;};
 },[storyId,setId,attempt]);
 if(!result)return <p role="status">正在读取横图套图…</p>;
 if('error' in result)return <div className="production-stage-actions">
  <p className="yu-batch-error" role="alert">{result.error}</p>
  <StoryFlowAction tone={tone} onClick={()=>{setResult(null);retry(value=>value+1);}}>重新读取套图</StoryFlowAction>
 </div>;
 return <>
  <div className="landscape-preview-track" role="region" aria-label="横向浏览画幅" tabIndex={0}>
   {result.story.pages.map((page,index)=><figure key={index}>
    {result.images[index]?<img src={result.images[index]} alt={`第 ${index+1} 幅横图`} loading="lazy" decoding="async" draggable={false}/>:<p className="landscape-preview-missing">第 {index+1} 幅横图暂缺</p>}
    <figcaption><span className="landscape-preview-page">{index+1}/{result.story.pages.length}</span>{' '}{page.caption}</figcaption>
   </figure>)}
  </div>
  {onExport&&<footer className="production-stage-actions">
   <StoryFlowAction onClick={()=>onExport('pdf-landscape',result)}>导出横版PDF</StoryFlowAction>
   <StoryFlowAction onClick={()=>onExport('pdf-letter',result)}>导出双面横版PDF</StoryFlowAction>
  </footer>}
 </>;
}

function LandscapeStyleDialog({label,defaultArtStyle,onClose,onConfirm,busy,ready,loading=false,error,onReload}:{
 label:string;defaultArtStyle?:ArtStyleId;onClose:()=>void;onConfirm:(artStyle:ArtStyleId)=>void;
 busy:boolean;ready:boolean;loading?:boolean;error?:string;onReload?:()=>void;
}){
 const [choice,setChoice]=useState<ArtStyleId>();
 const selectedStyle=getArtStyle(choice??defaultArtStyle);
 return <Sheet title="选择横图画风" busy={busy} onClose={onClose}>
  <div className="landscape-style-dialog">
   {loading?<p role="status">正在核对参考竖图…</p>:<div className="landscape-style-options">
    <StoryArtStylePicker value={selectedStyle.id} disabled={busy} onChange={setChoice}/>
   </div>}
   <div className="landscape-style-footer">
    {!loading&&<p role="status">已选 <strong>{selectedStyle.label}</strong> · {selectedStyle.description}
     {(selectedStyle.id==='3d-animation'||selectedStyle.id==='clay')&&'，输出静态画面'}
    </p>}
    {error&&<p role="alert">{error}</p>}
    {onReload&&<div className="production-stage-actions"><StoryFlowAction disabled={busy} onClick={onReload}>重新核对</StoryFlowAction></div>}
    <div className="landscape-style-actions">
     <button type="button" className="yu-revision-open" disabled={busy} onClick={onClose}>取消</button>
     <button type="button" className="yu-primary" disabled={busy||!ready} onClick={()=>onConfirm(selectedStyle.id)}>确认{label}</button>
    </div>
   </div>
  </div>
 </Sheet>;
}

export function LandscapeStartDialog({storyId,onClose,onStarted}:{storyId:string;onClose:()=>void;onStarted:()=>void}){
 const [status,setStatus]=useState<LandscapeStatus|null>(null);
 const [attempt,retry]=useState(0);
 const [readError,setReadError]=useState('');
 const [startError,setStartError]=useState('');
 const [busy,setBusy]=useState(false);
 const submitLock=useRef(false);
 const route=storyLandscapeRoute(storyId);
 useEffect(()=>{
  let active=true;
  void request(route).then((next:LandscapeStatus)=>{if(active)setStatus(next);}).catch(error=>{
   if(active)setReadError(error instanceof Error?error.message:'暂时无法读取横图状态。');
  });
  return()=>{active=false;};
 },[route,attempt]);
 const startToken=status?.state==='idle'?status.startToken:undefined;
 const blocked=status&&!startToken?(status.referenceError??(status.state!=='idle'?'已有横幅，请从书架打开套图。':
  status.service&&status.service!=='available'?printServiceMessages[status.service]:'当前暂无法生成横幅，请确认参考竖图和绘图服务可用。')):undefined;
 async function start(artStyle:ArtStyleId){
  if(!startToken||submitLock.current)return;
  submitLock.current=true;
  setBusy(true);setStartError('');
  try{await request(route,'POST',{startToken,artStyle});}
  catch(error){setStartError(error instanceof Error?error.message:'暂时无法生成横幅。');return;}
  finally{submitLock.current=false;setBusy(false);}
  onStarted();
 }
 const error=readError||startError||blocked;
 return <LandscapeStyleDialog label="生成横版插图" defaultArtStyle={status?.defaultArtStyle} loading={!status&&!readError}
  busy={busy} ready={!!startToken} error={error} onClose={onClose} onConfirm={artStyle=>void start(artStyle)}
  onReload={error?()=>{setStatus(null);setReadError('');setStartError('');retry(n=>n+1);}:undefined}/>;
}

type Props={storyId:string;savedPages:string;onActivityChange?:()=>void;onExport?:LandscapePreviewExport;exportMissing?:{total:number;ready:number;missingPages:number[]};tone?:'dark'};
export default function StoryLandscapeStep({storyId,savedPages,onActivityChange,onExport,exportMissing,tone}:Props){
 const path=storyLandscapeRoute(storyId);
 const [status,setStatus]=useState<LandscapeStatus|null>(null);
 const [refresh,setRefresh]=useState(0);
 const [submitting,setSubmitting]=useState(false);
 const [readError,setReadError]=useState('');
 const [actionError,setActionError]=useState<{message:string;printId?:string}|null>(null);
 const [setup,setSetup]=useState<{startToken:string;artStyle:ArtStyleId;label:string}|null>(null);
 const [preview,setPreview]=useState<string|null>(null);
 const [loadedSets,setSets]=useState<LandscapePrintSetInfo[]|null>(null);
 const [setsError,setSetsError]=useState('');
 const [confirmDiscard,setConfirmDiscard]=useState<string|null>(null);
 const submitLock=useRef(false);
 const wasRunning=useRef(false);
 const sets=exportMissing?[]:loadedSets??[];
 const completed=landscapeStepCompleted(status,sets);
 const activityChanged=useEffectEvent(()=>onActivityChange?.());
 const pending=status?.state==='running';
 useEffect(()=>{
  if(wasRunning.current===pending)return;
  wasRunning.current=pending;
  activityChanged();
 },[pending]);
 useEffect(()=>{
  let live=true,timer:ReturnType<typeof setTimeout>|undefined;
  async function poll(){
   try{
    const next:LandscapeStatus=await request(path);
    if(!live)return;
    setStatus(next);setReadError('');
    if(next.state==='running'||next.hostWaitingPage||next.earlier?.some(item=>item.state==='running'))timer=setTimeout(()=>void poll(),2000);
   }catch(error){
    if(live)setReadError(error instanceof Error?error.message:'暂时无法读取横版进度。');
   }
  }
  void poll();
  return()=>{live=false;clearTimeout(timer);};
 },[path,refresh,savedPages]);
 const printProgress=status?JSON.stringify([status.printId,status.state,status.ready,status.control,status.failed,
  status.earlier?.map(item=>[item.printId,item.state,item.ready,item.control,item.failed])]):'';
 useEffect(()=>{
  if(!printProgress||exportMissing)return;
  let live=true;
  void landscapeSetList(storyId).then(next=>{
   if(live){setSets(next);setSetsError('');}
  }).catch(()=>{if(live)setSetsError('暂时无法读取横图套图。');});
  return()=>{live=false;};
 },[storyId,printProgress,exportMissing,refresh,savedPages]);
 async function updatePrint(id:string,command:LandscapeCommand,printId?:string){
  if(submitLock.current||readError)return;
  submitLock.current=true;
  setSubmitting(true);setActionError(null);
  try{
   const next:LandscapeStatus=await request(storyLandscapeRoute(id),'POST',command);
   if(id===storyId)setStatus(next);
   if('startToken'in command)setSetup(null);
   if('discardPrintId'in command)setConfirmDiscard(null);
  }catch(error){setActionError({message:error instanceof Error?error.message:'暂时无法更新横图。',printId});}
  finally{submitLock.current=false;setSubmitting(false);setRefresh(value=>value+1);}
 }
 function workActions(id:string,work:EarlierLandscapeWork|LandscapeStatus){
  if(readError)return null;
  const link=(label:string,command:LandscapeCommand)=><StoryFlowAction tone={tone} disabled={submitting} onClick={()=>void updatePrint(id,command,work.printId)}>{label}</StoryFlowAction>;
  const earlier=id!==storyId;
  const earlierPages='matchesSavedPages' in work&&work.matchesSavedPages===false;
  const referenceError=work.state!=='completed'&&work.referenceError;
  return <>
   {(work.readUnavailable||referenceError)&&<StoryFlowAction tone={tone} onClick={()=>setRefresh(value=>value+1)}>{referenceError?'重新核对参考竖图':'重新读取进度'}</StoryFlowAction>}
   {work.modelToken&&work.state!=='completed'&&link('应用当前横图模型',{modelToken:work.modelToken})}
   {work.controlAction&&(work.controlAction==='pause'||!work.service||work.service==='available')&&
    link(work.controlAction==='pause'?(earlier?'暂停':'暂停生成'):(earlier?'恢复':'恢复生成'),{control:work.controlAction,printId:work.printId})}
   {work.retryToken&&link(earlierPages?'重试先前分镜的未完成画幅':'重试未完成画幅',{retryToken:work.retryToken})}
  </>;
 }
 function startAction(id:string,work:EarlierLandscapeWork|LandscapeStatus){
  const {startToken}=work;
  const earlierPages='matchesSavedPages' in work&&work.matchesSavedPages===false;
  if(!startToken||readError||work.retryToken&&!earlierPages||exportMissing&&work.state==='completed'&&!earlierPages)return null;
  if(id!==storyId)return <StoryFlowAction tone={tone} disabled={submitting} onClick={()=>void updatePrint(id,{startToken},work.printId)}>继续绘制旧版横图</StoryFlowAction>;
  const label=exportMissing?'开始制作横图':earlierPages?'按当前分镜绘制横图':completed?'另绘一套横版插图':'生成横版插图';
  return <StoryFlowAction tone={tone} disabled={submitting} onClick={()=>setSetup({startToken,artStyle:status?.defaultArtStyle??getArtStyle(null).id,label})}>{label}</StoryFlowAction>;
 }
 function closeSetup(){
  if(submitLock.current)return;
  setSetup(null);setActionError(null);
 }
 const earlierWork=exportMissing?[]:status?.earlier??[];
 const hasSet=(printId:string|undefined)=>!!printId&&!exportMissing&&sets.some(set=>set.id===printId);
 const currentInList=hasSet(status?.printId);
 // 已完成套图的参考图核对针对下一次开画，提示和重试留在步骤中。
 const nextSetReferenceError=status?.state==='completed'&&status.referenceError;
 const stepReferenceError=nextSetReferenceError||(!currentInList&&status?.referenceError);
 const manual=status?.state==='running'&&status.control&&status.control!=='active';
 const hostWaiting=status?.hostWaitingPage;
 const partial=status?.state==='partial'&&!hostWaiting;
 const serviceBlocked=status&&!completed&&status.service&&status.service!=='available'?status.service:null;
 const canSubmit=status?.available&&!!(status.startToken||status.retryToken);
 const showExportMissing=exportMissing&&(!status||status.state==='idle'||status.matchesSavedPages===false);
 const startInHeading=!!exportMissing&&status?.state==='idle'&&!!status.startToken&&!readError;
 const readingSets=!exportMissing&&status?.state==='idle'&&!loadedSets&&!setsError;
 // 可以启动或重试却没有令牌（旧版本、服务停止等）时说明原因，不只隐藏操作。
 const withheld=!!status?.available&&!completed&&!canSubmit&&(status.state==='idle'||status.state==='partial'&&status.failed.length>0);
 const completedDetail=exportMissing?(status?.matchesSavedPages===false?'这套横图已完成，对应先前保存的分镜。':'横图已齐全，可以导出打印 PDF。'):'';
 const hostWaitingText=(page:number)=>`宿主套图未完成，等待宿主提交第 ${page} 幅。`;
 const detail=hostWaiting?(currentInList?'':hostWaitingText(hostWaiting)):serviceBlocked&&status?.retryToken?'可先核对已保存的横图。重新绘制需要可用的绘图服务。':serviceBlocked?printServiceMessages[serviceBlocked]:withheld&&!manual?'当前没有可执行的横图操作。':manual?'横版制作等待恢复，已保存的画幅会保留。':completed?completedDetail:
  status?.state==='running'? `正在生成，已保存 ${status.ready} / ${status.total} 幅。`:
  status?.readUnavailable?`已核对 ${status.ready} / ${status.total} 幅。`:
  partial?`${status.matchesSavedPages===false?'先前分镜已保存':'已保存'} ${status.ready} / ${status.total} 幅${status.failed.length?'，待重试第 '+status.failed.join('、')+' 幅':''}。`:
  status&&!status.available?'当前暂无法启动横版生成。':'';
 const setupError=setup&&(readError||(!actionError?.printId&&actionError?.message));
 const error=readError||(!setupError&&!hasSet(actionError?.printId)&&actionError?.message)||(!currentInList&&status?.error);
 const running=status?.state==='running'&&!serviceBlocked&&!manual;
 const state:ProductionStageState=readError?'failed':serviceBlocked||manual||hostWaiting?'paused':running?'current':completed?'done':partial||actionError?'failed':status&&!status.available?'unavailable':'pending';
 const runningInList=state==='current'&&!exportMissing&&sets.some(set=>set.id===status?.printId&&set.state==='running');
 const pendingLabel=!status||readingSets?'读取中':sets.length||setsError?'':'未生成';
 const stateLabel={paused:hostWaiting?'等待宿主':serviceBlocked?'等待服务':'等待恢复',failed:readError||status?.readUnavailable?'读取失败':partial?'待重试':'提交失败',current:'',done:'已完成',unavailable:'暂不可用',pending:pendingLabel}[state];
 const start=status&&startAction(storyId,status);
 return <ProductionTimelineRow step={{id:'landscape',label:'横版插图',state,detail:startInHeading||runningInList?'':detail}}
  name={showExportMissing?`缺 ${exportMissing.missingPages.length} 幅横图`:undefined}
  stateLabel={startInHeading?'':stateLabel} navigation={startInHeading?start:undefined} moving={running} detailLive>
  {showExportMissing&&exportMissing.ready>0&&<details className="yu-recovery-detail"><summary>查看缺图幅号</summary><p>第 {exportMissing.missingPages.join('、')} 幅</p></details>}
  {error&&<p className="yu-batch-error" role="alert">{error}</p>}
  {stepReferenceError&&<p className="yu-batch-error" role="alert">{stepReferenceError}</p>}
  {setup&&<LandscapeStyleDialog label={setup.label} defaultArtStyle={setup.artStyle} busy={submitting}
   ready={!readError&&status?.startToken===setup.startToken}
   error={setupError||(status?.startToken!==setup.startToken?'横图状态已更新，请关闭后重新打开画风选择。':undefined)}
   onClose={closeSetup} onConfirm={artStyle=>void updatePrint(storyId,{startToken:setup.startToken,artStyle})}/>}
  {preview&&<LandscapePreview key={preview} storyId={storyId} setId={preview} onClose={()=>setPreview(null)} onExport={onExport} tone={tone}/>}
  {setsError&&<div className="production-stage-actions"><p className="yu-batch-error" role="alert">{setsError}</p><StoryFlowAction tone={tone} onClick={()=>setRefresh(value=>value+1)}>重新读取套图</StoryFlowAction></div>}
  {sets.length>0&&<section aria-label="横图套图">
   <ul className="landscape-set-list">{landscapeSetRows(sets).map(row=>{
    const {set,style,setNumber}=row;
    const label=[style,setNumber].filter(Boolean).join(' ');
    const current=status?.printId===set.id;
    const work=current?status:earlierWork.find(item=>item.printId===set.id);
    const rowError=actionError?.printId===set.id?actionError.message:work?.error;
    const confirming=set.discardable&&confirmDiscard===set.id;
    const discardLabel=set.state==='completed'?'删除套图':'删除未完成套图';
    return <li key={set.id}>
     <div className="landscape-set-heading">
      <p className="landscape-set-title"><span><strong>{style}</strong>{setNumber&&` ${setNumber}`}</span><span role={set.state==='running'?'status':undefined}>{set.hostWaitingPage?'待提交':setStates[set.state]}{' '}
       <StoryFlowAction tone={tone} aria-label={`查看${label}横图，${frameCount(set)}`} onClick={()=>setPreview(set.id)}>{frameCount(set)}</StoryFlowAction>
      </span></p>
      {!confirming&&<div className="production-stage-actions">
       {work&&workActions(set.storyId,work)}
       {!current&&work&&startAction(set.storyId,work)}
       {set.discardable&&<StoryFlowAction tone={tone} disabled={submitting||!!readError} aria-label={`${discardLabel}，${landscapeSetLabel(row)}`}
        onClick={()=>setConfirmDiscard(set.id)}>{discardLabel}</StoryFlowAction>}
      </div>}
     </div>
     {set.hostWaitingPage&&<p role="status">{hostWaitingText(set.hostWaitingPage)}</p>}
     {set.awaitingSettle&&<p>正在收尾</p>}
     {!current&&work?.service&&work.service!=='available'&&<p>{printServiceMessages[work.service]}</p>}
     {work?.state!=='completed'&&work?.referenceError&&<p className="yu-batch-error" role="alert">{work.referenceError}</p>}
     {rowError&&<p className="yu-batch-error" role="alert">{rowError}</p>}
     {confirming&&<>
      <p>删除后，这套图将从制作和打印列表移除。</p>
      <div className="production-stage-actions">
       <StoryFlowAction tone={tone} disabled={submitting} onClick={()=>{setConfirmDiscard(null);setActionError(null);}}>取消</StoryFlowAction>
       <StoryFlowAction tone={tone} intent="danger" disabled={submitting||!!readError}
        onClick={()=>void updatePrint(set.storyId,{discardPrintId:set.id},set.id)}>确认删除这套横图</StoryFlowAction>
      </div>
     </>}
    </li>;
   })}</ul>
  </section>}
  {earlierWork.filter(work=>!hasSet(work.printId)).map(work=><div className="production-stage-actions" key={work.storyId}>
   <span>第 {work.revision} 版横图 · {work.ready} / {work.total} 幅</span>
   {workActions(work.storyId,work)}{startAction(work.storyId,work)}
   {work.service&&work.service!=='available'&&<span>{printServiceMessages[work.service]}</span>}
   {work.referenceError&&<p className="yu-batch-error" role="alert">{work.referenceError}</p>}
   {work.error&&<p className="yu-batch-error" role="alert">{work.error}</p>}
  </div>)}
  {!startInHeading&&<div className="production-stage-actions">{readError?<StoryFlowAction tone={tone} onClick={()=>setRefresh(value=>value+1)}>重新读取进度</StoryFlowAction>:<>
   {nextSetReferenceError&&<StoryFlowAction tone={tone} onClick={()=>setRefresh(value=>value+1)}>重新核对参考竖图</StoryFlowAction>}
   {status&&!currentInList&&workActions(storyId,status)}{start}
  </>}</div>}
 </ProductionTimelineRow>;
}
