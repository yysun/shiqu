// Persist verified originals per selected story/source, so reselecting within a session cannot
// reuse another story's text. Saved document originals remain the checkpoint for legacy sessions.
import {externalChapterReference,lookupOriginal,sourceSearchUrl} from './reader-source.ts';
import {localSourceKey} from './reader-source-key.ts';
import type {OriginalSource,SourceResult,SourceHint} from './reader-source-types.ts';
import type {Selection} from './reader-model.ts';
import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex} from '@noble/hashes/utils.js';

export function originalFingerprint(source:Pick<OriginalSource,'text'|'url'>){
 return bytesToHex(sha256(new TextEncoder().encode(JSON.stringify([source.url,source.text]))));
}
export function verifiedSourceResult(result:SourceResult,expected?:string):SourceResult{
 if(!expected||!result.source||originalFingerprint(result.source)===expected)return result;
 return {...result,source:null,message:'原文地址或正文已变化，请重新查找并选择故事。'};
}

export interface SourceAssets{
 get(key:string):Promise<{arrayBuffer():Promise<ArrayBuffer>}|null>;
 put(key:string,value:Uint8Array,options:{contentType:string}):Promise<unknown>;
}
// Called during generation or an explicit legacy backfill, never on a reading GET.
export async function saveStoryOriginal(assets:SourceAssets,selection:Selection,plan:SourceHint,id:string,transport:typeof fetch=fetch):Promise<SourceResult>{
 const chapter=externalChapterReference(selection);
 const identity=JSON.stringify([selection.bookId,selection.bookId==='other'?selection.customBook?.trim():null,selection.storyTitle?.trim(),selection.source?localSourceKey(selection.source):null,plan.sourceReference,...(plan.candidateDescription?[plan.candidateDescription]:[]),...(chapter?[{chapter}]:[]),...(plan.sourceFingerprint?[{fingerprint:plan.sourceFingerprint}]:[])]);
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(identity));
 const fingerprint=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
 const key=`reader/${id}/sources/${fingerprint}.json`,cached=await assets.get(key);
 if(cached){
  try{
   const source=JSON.parse(new TextDecoder().decode(await cached.arrayBuffer())) as OriginalSource;
   if(source.text&&source.url&&source.title&&(!plan.sourceFingerprint||originalFingerprint(source)===plan.sourceFingerprint))return {source,message:'',searchUrl:sourceSearchUrl(selection,plan)};
  }catch{/* A corrupt cache can be replaced from the verified source. */}
 }
 const result=verifiedSourceResult(await lookupOriginal(selection,plan,transport),plan.sourceFingerprint);
 if(result.source)await assets.put(key,new TextEncoder().encode(JSON.stringify(result.source)),{contentType:'application/json'});
 return result;
}
