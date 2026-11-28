// 横版印刷的授权与画幅任务属于发起版本。队列保留实际调用和成图，竖图制作不接收横图的进度或故障。
import {decodeDocument} from '../lib/production-dag/document.ts';
import type {MediaStore} from '../lib/services.ts';
import {readableSavedPortrait,readableLandscapeImage} from './reader-image-health.ts';
import {mediaType,nativeImageInstructions} from '../lib/reader-generation-contract.ts';
import {randomUUID} from 'node:crypto';
import {ReaderError,readableStory,selectionSchema,view,type Document,type SessionRow} from '../lib/reader-model.ts';
import type {LandscapeCommand,LandscapeFrameRefresh,LandscapePrint,LandscapePrintSet,LandscapePrintSetInfo,LandscapeStatus} from '../lib/reader-production.ts';
import type {Story} from '../lib/content.ts';
import {artStyleSettings,getArtStyle} from '../lib/reader-styles.ts';
import type {Database,ReadStatements} from '../lib/reader-repository.ts';
import {landscapePrintHiddenSql,supersededSql} from '../lib/reader-repository.ts';
import type {StoryGenerator} from '../lib/reader-engine.ts';
import {landscapeSourceReady,type ModelSnapshot} from '../lib/production-dag/document.ts';
import {readerImageAsset,referenceImageKey} from '../lib/reader-image-assets.ts';
import {promptRecord} from '../lib/reader-prompt-records.ts';
import {hostConflict,hostPrompt,hostSubmissionFingerprint,readHostReceipt,storeHostImage,writeHostReceipt,type HostSubmission} from './host-work.ts';
import {drawInput} from '../lib/production-dag/runner.ts';
import {inputVersion,JobYield,productionJobId,type ProductionJob} from './production-queue.ts';
import {transact} from './production-records.ts';
import {recordFamilyImage} from './media.ts';

export const landscapePrintKind='landscape-print';
type Input=ReturnType<typeof drawInput>;
type Receipt={image:string;model:string;requestId:string|null;usage:unknown};
type Payload={input:Input;paid?:Receipt;retry?:true;attempt?:number;reusedFrom?:string};
const documentOf=(row:SessionRow)=>decodeDocument(row);
export const currentLandscapePrint=(doc:Document)=>doc.landscapePrints?.at(-1);
const matches=(print:LandscapePrint|undefined,job:ProductionJob)=>print?.id===job.version;
const retryIdentity=(id:string,failed:ProductionJob[])=>inputVersion([id,failed.map(job=>[job.id,job.state,job.updated_at,job.payload])]);

const printJobOrder="ORDER BY json_extract(payload,'$.input.index'),COALESCE(json_extract(payload,'$.attempt'),0)";
const printJobFilter='FROM production_jobs WHERE session_id=? AND owner_id=? AND kind=? AND version=?';
const printJobsQuery=`SELECT * ${printJobFilter} ${printJobOrder}`;
function latestByPage<T>(jobs:T[],page:(job:T)=>number){
 return [...new Map(jobs.map(job=>[page(job),job])).values()];
}
const jobPage=(job:ProductionJob)=>(JSON.parse(job.payload) as Payload).input.index;
const jobSignature=(jobs:ProductionJob[])=>inputVersion(jobs.map(({id,payload,state,result})=>[id,payload,state,result]));
async function latestPrintJobs(db:Database,row:SessionRow,print:LandscapePrint){
 const {results}=await db.prepare(printJobsQuery).bind(row.id,row.user_id,landscapePrintKind,print.id).all<ProductionJob>();
 const earliest=results.reduce((time,job)=>Math.min(time,job.created_at),Infinity);
 return {
  jobs:latestByPage(results,jobPage),
  createdAt:earliest<Infinity?new Date(earliest).toISOString():row.created_at,
 };
}

function landscapePageOrder(doc:Document,print:LandscapePrint){
 const pages=doc.plan?.pages,count=pages?.length;
 if(!count||print.story.pages.length!==count||print.frameKeys&&print.frameKeys.length!==count||print.plan.characters!==doc.plan?.characters)return;
 // 改换参考竖图不改变已完成横图。没有画幅身份的旧套图只接受无歧义的分镜匹配。
 const binding=(key:string|undefined,page:Pick<Story['pages'][number],'caption'|'prompt'>)=>JSON.stringify([key,page.caption,page.prompt]);
 const positions=new Map(print.story.pages.map((page,index)=>[binding(print.frameKeys?.[index],page),index]));
 if(positions.size!==count)return;
 const order:number[]=[];
 for(const [index,page] of pages.entries()){
  const position=positions.get(binding(print.frameKeys?doc.dag?.order[index]:undefined,page));
  if(position===undefined)return;
  order.push(position);
 }
 return new Set(order).size===count?order:undefined;
}

/** 按版本链读取同一作品的套图，跳过已删除或无法读取的版本。 */
export async function* landscapeVersions(db:Database,initial:SessionRow){
 let row:SessionRow|null=initial;
 const seen=new Set<string>();
 const root=documentOf(initial).revision?.rootId??initial.id;
 while(row&&!seen.has(row.id)){
  const current:SessionRow=row;
  if(!readableStory(current))break;
  const {revision}=documentOf(current);
  if((revision?.rootId??current.id)!==root)break;
  seen.add(current.id);
  if(!await db.prepare('SELECT 1 FROM library_deletions WHERE story_id=? AND user_id=?').bind(current.id,current.user_id).first())yield current;
  const parentId=revision?.parentId;
  row=parentId?await db.prepare('SELECT * FROM story_rows stories WHERE id=? AND user_id=?').bind(parentId,initial.user_id).first<SessionRow>():null;
 }
}

async function readableSet(media:MediaStore,row:SessionRow,print:LandscapePrint,jobs:ProductionJob[]){
 const images=Array<string>(print.story.pages.length).fill('');
 for(const job of jobs){
  if(job.state!=='succeeded')continue;
  const {input}=JSON.parse(job.payload) as Payload;
  if(input.index<0||input.index>=images.length)continue;
  const image=(JSON.parse(job.result||'{}') as Partial<Receipt>).image??'';
  try{
   const key=image&&referenceImageKey(row.id,image),asset=key&&await media.get(key);
   if(asset&&mediaType(asset.body)===asset.contentType&&await readableLandscapeImage(asset.body))images[input.index]=image;
  }catch{/* 读取失败的画幅仍保留原来的印刷位置。 */}
 }
 return images;
}

function canDiscardPrint(print:LandscapePrint,jobs:ProductionJob[]){
 return !jobs.some(job=>job.state==='running')&&
  (print.control==='paused'||!jobs.some(job=>job.state==='queued'));
}

function setInfo(print:LandscapePrint,doc:Document,jobs:ProductionJob[],images:string[],createdAt:string):LandscapePrintSetInfo{
 const ready=images.filter(Boolean).length,total=images.length;
 const running=jobs.some(job=>job.state==='queued'||job.state==='running');
 const discardable=canDiscardPrint(print,jobs);
 const paused=print.control==='paused'&&(running||jobs.filter(job=>job.state==='succeeded').length<total);
 const artStyle=print.style?.artStyle??(jobs.length?(JSON.parse(jobs[0].payload) as Payload).input.style?.artStyle:undefined);
 const hostWaitingPage=print.drawBy==='host'&&ready<total?images.findIndex(image=>!image)+1:undefined;
 return {id:print.id,storyId:print.story.id,artStyle,createdAt,revision:print.story.revision,ready,total,matchesSavedPages:!!landscapePageOrder(doc,print),
  ...(print.replaces?{replaces:print.replaces}:{}),
  discardable,...(hostWaitingPage?{hostWaitingPage}:{}),...(paused&&jobs.some(job=>job.state==='running')?{awaitingSettle:true as const}:{}),
  state:ready===total?'completed':paused||hostWaitingPage?'paused':running?'running':'partial'};
}

// 按明确选择的套图读取可用图片。旧分镜使用该套图保存的稿件。
export async function selectedLandscapeExportSource(db:Database,media:MediaStore,row:SessionRow,doc:Document,story:Story|null,setId:string){
 for await(const origin of landscapeVersions(db,row)){
  const print=documentOf(origin).landscapePrints?.find(set=>set.id===setId);
  if(!print)continue;
  const {jobs,createdAt}=await latestPrintJobs(db,origin,print),images=await readableSet(media,origin,print,jobs);
  const order=landscapePageOrder(doc,print),info=setInfo(print,doc,jobs,images,createdAt);
  const label=info.artStyle?getArtStyle(info.artStyle).label:'画风未记录';
  return {story:order&&story?story:{...print.story,title:story?.title??print.story.title,publication:story?.publication},
   images:order?order.map(index=>images[index]):images,
   mark:{setId,label,draft:info.ready<info.total,...(!order?{revision:info.revision}:{})}};
 }
 throw new ReaderError(404,'找不到这套横版插图。');
}

// 默认打印选择与当前分镜匹配的完整套图，按从新到旧的故事版本查找。
export async function landscapeExportSource(db:Database,media:MediaStore,row:SessionRow,doc:Document){
 const total=doc.plan?.pages.length??0;
 let missingPages:number[]|undefined;
 for await(const origin of landscapeVersions(db,row)){
  for(const print of [...(documentOf(origin).landscapePrints??[])].reverse()){
   const order=landscapePageOrder(doc,print);
   if(!order)continue;
   const {jobs}=await latestPrintJobs(db,origin,print),images=await readableSet(media,origin,print,jobs);
   const ordered=order.map(index=>images[index]),missing=ordered.flatMap((image,index)=>image?[]:[index+1]);
   if(!missing.length)return {images:ordered};
   missingPages??=missing;
  }
 }
 return {total,missingPages:missingPages??Array.from({length:total},(_,index)=>index+1)};
}

export class LandscapePrints{
 private readonly database:Database;
 private readonly now:()=>number;
 private readonly fileLost:(key:string)=>Promise<boolean>;
 private readonly media:MediaStore;
 constructor(database:Database,media:MediaStore,now:()=>number,fileLost:(key:string)=>Promise<boolean>){
  this.database=database;this.media=media;this.now=now;this.fileLost=fileLost;
 }

 private async verify(id:string,image:string){
  const key=referenceImageKey(id,image);
  return !!key&&!await this.fileLost(key);
 }

 private readonly missingReferences=new Map<string,string>();
 referencesBlocked(id:string,images:string[]){
  return this.missingReferences.get(id)===JSON.stringify(images);
 }

 private async referenceIssue(id:string,inputs:readonly Pick<Input,'index'|'reference'>[]){
  const missing:number[]=[],unavailable:number[]=[];
  for(const {index,reference} of inputs){
   try{if(!await readableSavedPortrait(this.media,id,reference))missing.push(index+1);}
   catch{unavailable.push(index+1);}
  }
  if(!missing.length&&!unavailable.length)return;
  if(unavailable.length)return new ReaderError(503,'第 '+unavailable.join('、')+' 幅参考竖图暂时无法读取，请重新核对。');
  return new ReaderError(409,'第 '+missing.join('、')+' 幅参考竖图缺失或损坏，请核对保存的图片。');
 }

 async checkStartOffer(row:SessionRow,status:LandscapeStatus){
  if(!status.startToken)return status;
  const images=documentOf(row).images;
  const issue=await this.referenceIssue(row.id,images.map((reference,index)=>({reference,index})));
  if(issue)this.missingReferences.set(row.id,JSON.stringify(images));
  else this.missingReferences.delete(row.id);
  return issue?{...status,startToken:undefined,referenceError:issue.message}
   :{...status,defaultArtStyle:selectionSchema.parse(JSON.parse(row.selection)).artStyle};
 }

 private async readableReceipt(job:ProductionJob){
  const {input}=JSON.parse(job.payload) as Payload;
  const sources=await this.database.prepare(`SELECT payload,result FROM production_jobs WHERE session_id=? AND owner_id=? AND kind=? AND version=?
   AND json_extract(payload,'$.input')=json(?) ORDER BY COALESCE(json_extract(payload,'$.attempt'),0) DESC`)
   .bind(job.session_id,job.owner_id,landscapePrintKind,job.version,JSON.stringify(input)).all<Pick<ProductionJob,'payload'|'result'>>();
  let unavailable=false;
  for(const source of sources.results){
   const receipt=(JSON.parse(source.payload) as Payload).paid??(source.result?JSON.parse(source.result) as Receipt:undefined);
   const key=receipt?.image&&referenceImageKey(job.session_id,receipt.image);
   if(!key)continue;
   try{if(!await this.fileLost(key))return receipt;}
   catch{unavailable=true;}
  }
  if(unavailable)throw new JobYield('image-availability');
 }

 private readonly blockedRetries=new Set<string>();
 private async retryPlan(row:SessionRow,failed:ProductionJob[]){
  const decisions=await Promise.all(failed.map(async job=>{
   const payload=JSON.parse(job.payload) as Payload;
   try{return {job,payload,restored:await this.readableReceipt(job)};}
   catch(error){
    if(!(error instanceof JobYield))throw error;
    return {job,payload,unavailable:true};
   }
  }));
  const issue=decisions.some(item=>item.unavailable)?new ReaderError(503,'已保存的横图暂时无法核对，请稍后重试。'):
   await this.referenceIssue(row.id,decisions.filter(item=>!item.restored).map(item=>item.payload.input));
  return {decisions,issue};
 }

 private readonly readIssues=new Map<string,'lost'|'unavailable'>();

 activity(db:ReadStatements,row:SessionRow,print:LandscapePrint,now:number){
  const jobs=db.all<Pick<ProductionJob,'id'|'state'|'lease_until'>&{page:number}>(`SELECT id,state,lease_until,json_extract(payload,'$.input.index') AS page ${printJobFilter} ${printJobOrder}`,
   row.id,row.user_id,landscapePrintKind,print.id);
  const latest=latestByPage(jobs,job=>job.page);
  const active=latest.find(job=>job.state==='running'&&job.lease_until>now);
  return {hostWaiting:print.drawBy==='host'&&latest.filter(job=>job.state==='succeeded'&&!this.readIssues.has(job.id)).length<print.story.pages.length,running:latest.some(job=>job.state==='running'||job.state==='queued'),
   activePage:active?active.page+1:undefined,
   // 书架轮询只看最新任务与已知读图故障，不逐幅读取成图。
   ready:latest.filter(job=>job.state==='succeeded'&&!this.readIssues.has(job.id)).length,total:print.story.pages.length,
   failed:latest.some(job=>job.state==='failed'||this.readIssues.get(job.id)==='lost')&&!this.blockedRetries.has(print.id),
   unavailable:latest.some(job=>this.readIssues.get(job.id)==='unavailable')};
 }

 private async project(row:SessionRow,print:LandscapePrint){
  const {jobs,createdAt}=await latestPrintJobs(this.database,row,print),images=Array.from({length:print.story.pages.length},()=>''),failed:ProductionJob[]=[];
  let unavailable=false;
  for(const job of jobs){
   const {input}=JSON.parse(job.payload) as Payload;
   if(job.state==='failed'){failed.push(job);continue;}
   if(job.state!=='succeeded')continue;
   const image=(JSON.parse(job.result||'{}') as Partial<Receipt>).image;
   try{
    if(image&&await this.verify(row.id,image)){images[input.index]=image;this.readIssues.delete(job.id);}
    else{failed.push(job);this.readIssues.set(job.id,'lost');}
   }catch{unavailable=true;this.readIssues.set(job.id,'unavailable');}
  }
  return {jobs,createdAt,images,failed,unavailable,running:jobs.some(job=>job.state==='queued'||job.state==='running')};
 }

 private drawingInputs(row:SessionRow,style:Partial<Input['style']>={}){
  const doc=documentOf(row),dag=doc.dag!;
  const selection=selectionSchema.parse(JSON.parse(row.selection));
  const story={id:row.id,doc,dag,selection:{...selection,...artStyleSettings(selection,style)},confirmed:true,faults:[]};
  return dag.order.map(key=>drawInput(story,{call:'drawLandscape',instances:[{node:'landscape',key}]}));
 }

 /** 旧套图相同分镜的横图按当前页序引用。仅指定画幅发送给绘图队列。 */
 private async refreshSource(row:SessionRow,doc:Document,refresh:LandscapeFrameRefresh){
  for await(const origin of landscapeVersions(this.database,row)){
   const print=documentOf(origin).landscapePrints?.find(set=>set.id===refresh.setId);
   if(!print)continue;
   const order=landscapePageOrder(doc,print),index=refresh.page-1;
   if(!order||index<0||index>=order.length)throw new ReaderError(409,'请选择与当前分镜匹配的横图套图及有效幅号。');
   const {jobs}=await latestPrintJobs(this.database,origin,print);
   const images=await readableSet(this.media,origin,print,jobs);
   if(images.some(image=>!image))throw new ReaderError(409,'请先核对原套图，单幅更新需要完整可读的横图。');
   const byPage=new Map(jobs.map(job=>[jobPage(job),job]));
   const target=byPage.get(order[index]);
   const style=target&&(JSON.parse(target.payload) as Payload).input.style;
   if(!style?.artStyle)throw new ReaderError(409,'原套图的画风未记录，暂时无法单幅更新。');
   const reused=order.map(previous=>({
    job:byPage.get(previous)!,
    target:referenceImageKey(origin.id,images[previous])!,
   }));
   return {origin,print,index,style:{...style,artStylePrompt:style.artStylePrompt??null},reused,signature:jobSignature(jobs)};
  }
  throw new ReaderError(404,'找不到这套横版插图。');
 }

 startToken(row:SessionRow){
  const doc=documentOf(row);
  return inputVersion(['landscape-print',row.id,currentLandscapePrint(doc)?.id,doc.lastLandscapeDiscard,doc.dag!.order,this.drawingInputs(row)]);
 }

 async status(row:SessionRow,canStart:boolean):Promise<LandscapeStatus|undefined>{
  const doc=documentOf(row),print=currentLandscapePrint(doc);
  if(!print)return;
  const {jobs,images,failed,running,unavailable}=await this.project(row,print);
  const ready=images.filter(Boolean).length,total=images.length;
  if(print.drawBy==='host'&&ready<total)return {state:'partial',available:true,total,ready,images,failed:[],printId:print.id,control:print.control,matchesSavedPages:!!landscapePageOrder(doc,print),hostWaitingPage:images.findIndex(image=>!image)+1};
  const state=running?'running':ready===total?'completed':ready||failed.length||unavailable?'partial':'idle';
  const retryIssue=!running&&failed.length?(await this.retryPlan(row,failed)).issue:undefined;
  if(retryIssue)this.blockedRetries.add(print.id);
  else this.blockedRetries.delete(print.id);
  const retryToken=!running&&failed.length&&!retryIssue?retryIdentity(print.id,failed):undefined;
  // 等待其余画幅绘制结束后，再提示需要重试的失败画幅。
  const error=!running&&failed.length
   ?failed.find(job=>job.error)?.error||'部分横图丢失或损坏，请重试。'
   :unavailable?'部分横图暂时无法读取。':undefined;
  return {state,available:canStart||jobs.length>0,total,ready,images,control:print.control,printId:print.id,matchesSavedPages:!!landscapePageOrder(doc,print),
   failed:failed.map(job=>(JSON.parse(job.payload) as Payload).input.index+1),retryToken,error,referenceError:retryIssue?.message,
   ...(unavailable?{readUnavailable:true}:{}),
   ...(canStart&&!running&&!unavailable?{startToken:this.startToken(row)}:{}),
   ...(running?{controlAction:print.control==='active'?'pause' as const:'resume' as const}:{})};
 }

 async sets(row:SessionRow,target:Document,story:Story|null):Promise<LandscapePrintSet[]>{
  const sets:LandscapePrintSet[]=[];
  for(const print of [...(documentOf(row).landscapePrints??[])].reverse()){
   const {jobs,images,createdAt}=await this.project(row,print);
   sets.push({...setInfo(print,target,jobs,images,createdAt),story:{...print.story,title:story?.title??print.story.title,publication:story?.publication},images});
  }
  return sets;
 }

 async unfinished(row:SessionRow){
  const print=currentLandscapePrint(documentOf(row));
  if(!print)return;
  const status=await this.status(row,false);
  if(status?.state!=='completed')return status;
 }

 async applyModel(row:SessionRow,print:LandscapePrint,replacement:ModelSnapshot){
  const updated=await this.database.prepare(`UPDATE stories SET document=json_set(document,'$.landscapePrints[#-1].modelSnapshot',json(?))
   WHERE id=? AND user_id=? AND document=? AND json_extract(document,'$.landscapePrints[#-1].id')=? AND NOT ${landscapePrintHiddenSql()}`)
   .bind(JSON.stringify(replacement),row.id,row.user_id,row.document,print.id).run();
  if(!updated.meta.changes)throw new ReaderError(409,'横图已更新，请刷新后再试。');
 }

 private discard(row:SessionRow,printId:string){
  transact(this.database,db=>{
   const current=db.get<SessionRow>(`SELECT * FROM story_rows stories WHERE id=? AND user_id=? AND NOT ${landscapePrintHiddenSql()}`,row.id,row.user_id);
   if(!current)throw new ReaderError(404,'这篇故事不在你的书架里。');
   const sets=documentOf(current).landscapePrints??[],index=sets.findIndex(set=>set.id===printId);
   if(index<0)throw new ReaderError(409,'横图套图已更新，请刷新后再试。');
   const scope=[row.id,row.user_id,landscapePrintKind,printId];
   const jobs=db.all<ProductionJob>(`SELECT * ${printJobFilter} ${printJobOrder}`,...scope);
   if(jobs.some(job=>job.state==='running'))throw new ReaderError(409,'正在保存已开始的横图。收尾后才能删除这套图。');
   const latest=latestByPage(jobs,job=>(JSON.parse(job.payload) as Payload).input.index);
   if(!canDiscardPrint(sets[index],latest))throw new ReaderError(409,'请先暂停这套横图，再删除。');
   // 保留已付费的回执和媒体引用，将其余任务标记为过期，并使先前的开画令牌失效。
   db.run(`UPDATE production_jobs SET state='succeeded',result=json_object('obsolete',1),lease_token=NULL,lease_until=0,updated_at=?
    WHERE session_id=? AND owner_id=? AND kind=? AND version=? AND state='queued'`,this.now(),...scope);
   db.run("UPDATE stories SET document=json_set(json_remove(document,?), '$.lastLandscapeDiscard', ?) WHERE id=? AND user_id=?",
    `$.landscapePrints[${index}]`,printId,row.id,row.user_id);
  });
 }

 async command(row:SessionRow,command:Exclude<LandscapeCommand,{modelToken:string}>,canStart:boolean,requireProvider?:()=>Promise<unknown>,modelSnapshot?:ModelSnapshot){
  if('discardPrintId'in command){this.discard(row,command.discardPrintId);return;}
  const doc=documentOf(row),print=currentLandscapePrint(doc);
  if('startToken'in command){
   if(!canStart||command.startToken!==this.startToken(row)||print&&(await latestPrintJobs(this.database,row,print)).jobs.some(job=>job.state==='queued'||job.state==='running'))
    throw new ReaderError(409,'作品或横图状态已更新，请刷新后再试。');
   const story=view(row).story,dag=doc.dag;
   if(!story||!doc.plan||!dag||!story.pages.length||story.pages.some(page=>!page.image))throw new ReaderError(409,'请先完成竖图再绘制横图。');
   const refresh=command.refresh&&await this.refreshSource(row,doc,command.refresh);
   const inputs=this.drawingInputs(row,refresh?refresh.style:{artStyle:command.artStyle});
   const host=command.drawBy==='host';
   if(!host)await requireProvider?.();
   const issue=await this.referenceIssue(row.id,refresh?[inputs[refresh.index]]:inputs);
   if(issue)throw issue;
   const next:LandscapePrint={id:randomUUID(),story,plan:doc.plan,frameKeys:dag.order,control:host?'paused':'active',...(host?{drawBy:'host',style:inputs[0].style}:{modelSnapshot}),
    ...(refresh?{replaces:refresh.print.id}:{})};
   const now=this.now();
   transact(this.database,db=>{
    if(print&&db.get(`SELECT 1 FROM production_jobs WHERE session_id=? AND owner_id=? AND kind=? AND version=? AND state IN ('queued','running')`,
     row.id,row.user_id,landscapePrintKind,print.id))throw new ReaderError(409,'横图仍在制作，请刷新后再试。');
    const current=db.get<SessionRow>(`SELECT * FROM story_rows stories WHERE id=? AND user_id=? AND NOT ${supersededSql()} AND NOT ${landscapePrintHiddenSql()}`,row.id,row.user_id);
    // 竖图核对可能在参考图读完和保存授权之间标记丢失。
    const hostBasisChanged=host&&current&&(current.document!==row.document||current.production_products!==row.production_products||
     current.production_repair_budget!==row.production_repair_budget||current.production_complete!==row.production_complete);
    if(!current||hostBasisChanged||!landscapeSourceReady(documentOf(current))||command.startToken!==this.startToken(current))
     throw new ReaderError(409,'作品已更新，请刷新后再试。');
    const currentDoc=documentOf(current);
    if(refresh){
     const {origin,print,signature}=refresh;
     const source=db.get(`SELECT 1 FROM stories WHERE id=? AND user_id=? AND document=? AND NOT ${landscapePrintHiddenSql()}`,origin.id,origin.user_id,origin.document);
     const jobs=db.all<ProductionJob>(printJobsQuery,origin.id,origin.user_id,landscapePrintKind,print.id);
     if(!source||jobSignature(latestByPage(jobs,jobPage))!==signature)throw new ReaderError(409,'原横图套图已更新，请刷新后再试。');
    }
    next.story=view(current).story!;
    next.plan=currentDoc.plan!;
    db.run("UPDATE stories SET document=json_set(document,'$.landscapePrints',json(?)) WHERE id=? AND user_id=?",
     JSON.stringify([...(currentDoc.landscapePrints??[]),next]),row.id,row.user_id);
    for(const input of inputs){
     const id=productionJobId(row.id,landscapePrintKind,next.id,String(input.index));
     if(refresh&&input.index!==refresh.index){
      const {job,target}=refresh.reused[input.index];
      const asset=readerImageAsset(row.id,input.index,target.split('.').at(-1)!,inputVersion(['family-image',target]));
      recordFamilyImage(db,{alias:asset.key,sessionId:row.id,sourceId:refresh.origin.id,ownerId:row.user_id,rootId:currentDoc.revision?.rootId??row.id,target});
      const result={...JSON.parse(job.result!),image:asset.url};
      db.run(`INSERT INTO production_jobs(id,session_id,owner_id,kind,pool,version,payload,result,state,priority,attempts,lease_until,created_at,updated_at)
       VALUES(?,?,?,?,'landscape',?,?,?,'succeeded',?,0,0,?,?)`,id,row.id,row.user_id,landscapePrintKind,next.id,
       JSON.stringify({input,reusedFrom:job.id}),JSON.stringify(result),100+input.index,now,now);
      continue;
     }
     if(host)continue;
     db.run(`INSERT INTO production_jobs(id,session_id,owner_id,kind,pool,version,payload,state,priority,attempts,lease_until,created_at,updated_at)
      VALUES(?,?,?,?,'landscape',?,?,'queued',?,0,0,?,?)`,id,
      row.id,row.user_id,landscapePrintKind,next.id,JSON.stringify({input}),100+input.index,now,now);
    }
   });
   return;
  }
  if(!print)throw new ReaderError(409,'请先启动横图。');
  if(print.drawBy==='host')throw new ReaderError(409,'请用宿主提交未完成的横图。');
  if('control'in command){
   if(command.printId!==print.id)throw new ReaderError(409,'横图已更新，请刷新后再试。');
   if(command.control==='resume')await requireProvider?.();
   const control=command.control==='pause'?'paused':'active';
   const result=await this.database.prepare(`UPDATE stories SET document=json_set(document,'$.landscapePrints[#-1].control',?)
    WHERE id=? AND user_id=? AND json_extract(document,'$.landscapePrints[#-1].id')=?
    AND json_extract(document,'$.landscapePrints[#-1].control')<>?
    AND EXISTS(SELECT 1 FROM production_jobs WHERE session_id=stories.id AND owner_id=stories.user_id AND kind=? AND version=? AND state IN ('queued','running'))
    AND NOT ${landscapePrintHiddenSql()}`).bind(control,row.id,row.user_id,print.id,control,landscapePrintKind,print.id).run();
   if(!result.meta.changes)throw new ReaderError(409,'横图已更新，请刷新后再试。');
   return;
  }
  const {failed,running}=await this.project(row,print);
  if(running||!failed.length||command.retryToken!==retryIdentity(print.id,failed))throw new ReaderError(409,'横图状态已更新，请刷新后再试。');
  const {decisions,issue}=await this.retryPlan(row,failed);
  if(issue)throw issue;
  if(decisions.some(item=>!item.restored))await requireProvider?.();
  transact(this.database,db=>{
   if(!db.get(`SELECT 1 FROM stories WHERE id=? AND user_id=? AND json_extract(document,'$.landscapePrints[#-1].id')=? AND NOT ${landscapePrintHiddenSql()}`,row.id,row.user_id,print.id))
    throw new ReaderError(409,'横图已更新，请刷新后再试。');
   // 重试是本次明确授权，已结束套图留下的暂停状态不应阻止新任务。
   db.run("UPDATE stories SET document=json_set(document,'$.landscapePrints[#-1].control','active') WHERE id=? AND user_id=?",row.id,row.user_id);
   for(const {job,restored,payload} of decisions){
    const now=this.now();
    const unchanged=db.get(`SELECT 1 FROM production_jobs j WHERE j.id=? AND j.state=? AND j.updated_at=? AND j.payload=?
     AND NOT EXISTS (SELECT 1 FROM production_jobs other WHERE other.session_id=j.session_id AND other.owner_id=j.owner_id AND other.kind=j.kind AND other.version=j.version
      AND json_extract(other.payload,'$.input.index')=json_extract(j.payload,'$.input.index') AND COALESCE(json_extract(other.payload,'$.attempt'),0)>?)`,
     job.id,job.state,job.updated_at,job.payload,payload.attempt??0);
    if(!unchanged)throw new ReaderError(409,'横图已更新，请刷新后再试。');
    if(restored){
     db.run("UPDATE production_jobs SET state='succeeded',result=?,error=NULL,error_code=NULL,interrupted=0,updated_at=? WHERE id=?",JSON.stringify(restored),now,job.id);
     continue;
    }
    const attempt=(payload.attempt??0)+1;
    if(!db.run(`INSERT INTO production_jobs(id,session_id,owner_id,kind,pool,version,payload,state,priority,attempts,lease_until,created_at,updated_at)
     VALUES(?,?,?,?,'landscape',?,?,'queued',?,0,0,?,?) ON CONFLICT(id) DO NOTHING`,
     productionJobId(row.id,landscapePrintKind,print.id,payload.input.index+':'+attempt),row.id,row.user_id,landscapePrintKind,print.id,
     JSON.stringify({input:payload.input,paid:payload.paid,retry:true,attempt}),100+payload.input.index,now,now).changes)
      throw new ReaderError(409,'横图已更新，请刷新后再试。');
   }
  });
 }

 /** 宿主套图无需排队。使用打印快照与现行参考竖图构造同一绘图请求。 */
 async hostSteps(row:SessionRow){
  const doc=documentOf(row),print=currentLandscapePrint(doc);
  if(print?.drawBy!=='host'||!print.style||!doc.dag||!landscapeSourceReady(doc))return;
  const {images,jobs,unavailable}=await this.project(row,print);
  const selection=selectionSchema.parse(JSON.parse(row.selection));
  const story={id:row.id,doc,dag:doc.dag,selection,confirmed:true,faults:[]};
  const inputs=this.drawingInputs(row,print.style);
  let referenceProblem:string|undefined;
  const steps=[];
  for(const input of unavailable?[]:inputs){
   if(images[input.index])continue;
   const issue=await this.referenceIssue(row.id,[input]);
   if(issue){referenceProblem??=issue.message;continue;}
   const key=referenceImageKey(row.id,input.reference);
   const item={call:'drawLandscape',instances:[{node:'landscape',key:doc.dag!.order[input.index],id:print.id+':'+input.index,status:'missing' as const,blocked:false,ready:true}]};
   const record=promptRecord(nativeImageInstructions,input.prompt,undefined,input.reference);
   steps.push({step:hostPrompt(story,item,record,key?[key]:[],input.index+1,print.id),input});
  }
  return {print,steps,jobs,unavailable,referenceProblem};
 }

 async submitHost(row:SessionRow,submission:HostSubmission,complete:boolean){
  const hash=hostSubmissionFingerprint(submission);
  const replay=(db:ReadStatements)=>readHostReceipt(db,row.user_id,row.id,submission.requestId,hash);
  const existing=transact(this.database,replay);
  if(existing)return existing;
  if(!complete)throw new ReaderError(409,'请先完成当前版本的竖版插图。');
  if(!('image'in submission))throw new ReaderError(400,'横图需要提交图片文件。');
  let asset:Awaited<ReturnType<typeof storeHostImage>>|undefined,adopted=false;
  try{
   const work=await this.hostSteps(row),target=work?.steps.find(({step})=>step.id===submission.work);
   if(!work||!target||target.step.hash!==submission.hash)throw new ReaderError(409,work?.referenceProblem??hostConflict().message);
   const {print,jobs}=work,{input}=target;
   const image=await storeHostImage(this.media,row.id,input.index,'landscape',submission.image);
   asset=image;
   const committed=transact(this.database,db=>{
    const previous=replay(db);if(previous)return {result:previous,adopted:false};
    const current=db.get<SessionRow>(`SELECT * FROM story_rows stories WHERE id=? AND user_id=? AND NOT ${supersededSql()} AND NOT ${landscapePrintHiddenSql()}`,row.id,row.user_id);
    if(!current||current.production_complete!==row.production_complete||current.document!==row.document||current.selection!==row.selection||current.production_products!==row.production_products)throw hostConflict();
    const latest=latestByPage(db.all<ProductionJob>(printJobsQuery,row.id,row.user_id,landscapePrintKind,print.id),jobPage);
    const original=jobs.find(job=>jobPage(job)===input.index);
    if(jobSignature(latest.filter(job=>jobPage(job)===input.index))!==jobSignature(original?[original]:[]))throw hostConflict();
    const now=this.now(),attempt=original?(JSON.parse(original.payload) as Payload).attempt??0:0;
    const jobId=productionJobId(row.id,landscapePrintKind,print.id,original?input.index+':'+(attempt+1):String(input.index));
    const record:Receipt={image:image.url,model:'host:'+submission.model,requestId:submission.requestId,usage:submission.usage??null};
    db.run(`INSERT INTO production_jobs(id,session_id,owner_id,kind,pool,version,payload,result,state,priority,attempts,lease_until,created_at,updated_at)
     VALUES(?,?,?,?,'landscape',?,?,?,'succeeded',?,0,0,?,?)`,jobId,row.id,row.user_id,landscapePrintKind,print.id,
     JSON.stringify({input,...(original?{attempt:attempt+1}:{})}),JSON.stringify(record),100+input.index,now,now);
    const result={requestId:submission.requestId,applied:'drawLandscape'};
    writeHostReceipt(db,row.user_id,row.id,submission,hash,result,now);
    return {result,adopted:true};
   });
   adopted=committed.adopted;
   return committed.result;
  }catch(error){const previous=transact(this.database,replay);if(previous)return previous;throw error;}
  finally{if(asset&&!adopted)await this.media.delete(asset.key).catch(()=>{});}
 }

 async canResumeOffline(job:ProductionJob){
  const {paid,retry}=JSON.parse(job.payload) as Payload;
  if(paid&&!retry)return true;
  if(!retry)return false;
  try{return !!await this.readableReceipt(job);}
  catch(error){if(error instanceof JobYield)return false;throw error;}
 }

 async resumePaid(job:ProductionJob){
  const {paid,retry}=JSON.parse(job.payload) as Payload;
  if(!paid&&!retry)return;
  const receipt=await this.readableReceipt(job);
  if(receipt)return receipt;
  if(paid&&!retry)throw new ReaderError(409,'已付费横图的文件丢失，请重试本幅。');
 }

 async run(job:ProductionJob,generator:StoryGenerator){
  const row=await this.database.prepare('SELECT * FROM story_rows stories WHERE id=? AND user_id=?').bind(job.session_id,job.owner_id).first<SessionRow>();
  const print=row&&currentLandscapePrint(documentOf(row));
  if(!row||!print||!matches(print,job))return {obsolete:true};
  const {input}=JSON.parse(job.payload) as Payload;
  const result=await generator.image(print.plan,input.index,row.id,input.reference,input.style.artStyle,'',
   inputVersion([job.id,job.lease_token]),'landscape',input.style.artStylePrompt,input.prompt);
  const receipt:Receipt={image:result.value,model:result.model,requestId:result.requestId,usage:result.usage};
  await this.database.prepare("UPDATE production_jobs SET payload=json_remove(json_set(payload,'$.paid',json(?)),'$.retry') WHERE id=? AND lease_token IS ?")
   .bind(JSON.stringify(receipt),job.id,job.lease_token).run();
  if(!await this.verify(row.id,receipt.image).catch(()=>{throw new JobYield('image-availability');}))throw new ReaderError(409,'图片服务未返回可读取的 3∶2 横图，请重试本幅。');
  return receipt;
 }
}
