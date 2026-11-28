// 宿主入口记录正式请求并重放宿主结果，始终使用制作执行器的契约和解析。
import {createHash,randomUUID} from 'node:crypto';
import {ReaderError} from '../lib/reader-model.ts';
import type {StoryGenerator} from '../lib/reader-engine.ts';
import type {MediaStore} from '../lib/services.ts';
import {promptRecord,type PromptRecord} from '../lib/reader-prompt-records.ts';
import {imageTypes,mediaType,nativeImageInstructions} from '../lib/reader-generation-contract.ts';
import {readerImageAsset,referenceImageKey} from '../lib/reader-image-assets.ts';
import {imageDimensions,matchesLandscapeImageRatio} from '../lib/reader-image-dimensions.ts';
import {productionStorageHash} from './production-products.ts';
import {readableImage} from './reader-image-health.ts';
import {subscriptionText} from './generation.ts';
import {withLocalOriginal} from './local-generation.ts';
import {bookLabel} from '../lib/production-dag/requests.ts';
import {executeWork} from './dag-executor.ts';
import {drawInput,type DagStory,type Work} from '../lib/production-dag/runner.ts';
import type {ReadStatements,SyncStatements} from '../lib/reader-repository.ts';
import type {CommandReceipt} from './reader-commands.ts';
import type {LocalBooks} from './local-books.ts';
import type {CodexRunner} from './codex-runner.ts';

export type HostSubmission={requestId:string;work:string;hash:string;model:string;usage?:unknown}&({result:unknown}|{image:Uint8Array});
export type HostPrompt={id:string;call:string;hash:string;instructions:string;input:unknown;schema?:unknown;references:string[];page?:number;setId?:string};
export const hostImageLimit=12*1024*1024;
const capture=Symbol('host-work');
export const isHostLandscapeWork=(id:string)=>id.startsWith('landscape:');
export const hostWorkId=(item:Work)=>productionStorageHash([item.call,item.instances.map(i=>i.id)]);
export const hostConflict=()=>new ReaderError(409,'制作步骤或输入已更新，请重新列出当前步骤。');
const noRemote=()=>{throw new ReaderError(409,'请先选择书库中可离线核对的原文。');};

export function hostGenerator(run:CodexRunner['run'],books:LocalBooks,media:MediaStore){
 const generator:StoryGenerator={...subscriptionText(run,bookLabel),original:noRemote,image:noRemote,audio:noRemote,safeError:()=>''};
 return withLocalOriginal(generator,books,media);
}

export function hostPrompt(story:DagStory,item:Work,record:PromptRecord,references:string[]=[],page?:number,setId?:string,recoveryId?:string){
 const id=(setId?'landscape:':'')+hostWorkId(item);
 const input=item.call==='draw'||item.call==='drawLandscape'?record.input:JSON.parse(record.input);
 const hash=productionStorageHash([story.id,story.doc.intake?.generation,story.dag.preparationGeneration,item.call,item.instances.map(i=>[i.id,i.hard]),record,references,setId,recoveryId]);
 return {id,call:item.call,hash,instructions:record.instructions,input,schema:record.schema,references,...(page===undefined?{}:{page}),...(setId?{setId}:{})} satisfies HostPrompt;
}

export async function captureHostPrompt(story:DagStory,item:Work,books:LocalBooks,media:MediaStore,starKey?:string,recoveryId?:string){
 if(item.call==='draw'){
  const {prompt,reference,index}=drawInput(story,item);
  const key=reference&&(story.refSource?starKey:referenceImageKey(story.id,reference));
  return hostPrompt(story,item,promptRecord(nativeImageInstructions,prompt,undefined,reference||undefined),key?[key]:[],index+1,undefined,recoveryId);
 }
 let record:PromptRecord|undefined;
 const generator=hostGenerator(async job=>{record=promptRecord(job.instructions,job.prompt,job.schema);throw capture;},books,media);
 try{await executeWork(generator,story,item,'');}
 catch(error){if(error!==capture)throw error;}
 if(!record)throw new ReaderError(409,'当前制作步骤无需宿主生成。');
 return hostPrompt(story,item,record);
}

export function executeHostText(story:DagStory,item:Work,submission:HostSubmission&{result:unknown},books:LocalBooks,media:MediaStore){
 const generator=hostGenerator(async job=>{
  if(hostPrompt(story,item,promptRecord(job.instructions,job.prompt,job.schema)).hash!==submission.hash)throw hostConflict();
  return {text:JSON.stringify(submission.result),image:null,model:'host:'+submission.model,requestId:submission.requestId,usage:submission.usage??null};
 },books,media);
 return executeWork(generator,story,item,'').catch(error=>{
  if(error instanceof ReaderError)throw error;
  if(error instanceof SyntaxError||error?.name==='ZodError'||['INVALID_OUTPUT','PLAN_LENGTH','INVALID_STRUCTURAL_EDIT','STRUCTURAL_FRAME_LIMIT','FRAME_COUNT_REVIEW_SCOPE'].includes(error?.message))throw new ReaderError(400,'提交的文字结果不符合这一步的输出契约。');
  throw error;
 });
}

export async function storeHostImage(media:MediaStore,id:string,page:number,layout:'portrait'|'landscape',image:Uint8Array){
 const contentType=mediaType(image),size=imageDimensions(image);
 const ratio=size&&(layout==='landscape'?matchesLandscapeImageRatio(size):Math.abs(size.width/(size.height*(9/16))-1)<=0.03);
 if(!contentType||image.length>hostImageLimit||!ratio||!await readableImage(image))
  throw new ReaderError(400,layout==='portrait'?'请提交可读取、接近 9∶16 的 PNG、JPEG 或 WebP 图片，最多 12 MB。':'请提交可读取的 3∶2 PNG、JPEG 或 WebP 图片，最多 12 MB。');
 const asset=readerImageAsset(id,page,imageTypes[contentType],createHash('sha256').update(image).update(randomUUID()).digest('hex'));
 try{await media.put(asset.key,image,{contentType});}
 catch(error){await media.delete(asset.key).catch(()=>{});throw error;}
 return asset;
}

export const hostSubmissionFingerprint=(submission:HostSubmission)=>productionStorageHash([
 submission.work,submission.hash,submission.model,submission.usage??null,
 'image'in submission?['image',createHash('sha256').update(submission.image).digest('hex')]:['result',submission.result],
]);


export type HostReceipt={requestId:string;applied:string};
export function readHostReceipt(db:ReadStatements,ownerId:string,id:string,requestId:string,hash:string):HostReceipt|undefined{
 const receipt=db.get<CommandReceipt>('SELECT * FROM reader_commands WHERE owner_id=? AND request_id=?',ownerId,requestId);
 if(!receipt){
  if(db.get('SELECT id FROM stories WHERE user_id=? AND id=?',ownerId,requestId))
   throw new ReaderError(409,'这个操作编号已用于创建或提交故事。');
  return;
 }
 if(receipt.action!=='host-submit'||receipt.session_id!==id||receipt.fingerprint!==hash)
  throw new ReaderError(409,'这个操作编号已用于其他内容。');
 return JSON.parse(receipt.result!);
}

export function writeHostReceipt(db:SyncStatements,ownerId:string,id:string,submission:HostSubmission,hash:string,result:HostReceipt,now:number){
 db.run(`INSERT INTO reader_commands(request_id,owner_id,session_id,action,fingerprint,payload,result,created_at,updated_at)
  VALUES(?,?,?,'host-submit',?,?,?,?,?)`,submission.requestId,ownerId,id,hash,JSON.stringify({work:submission.work,hash:submission.hash}),JSON.stringify(result),now,now);
}
