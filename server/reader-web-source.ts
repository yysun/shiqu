// 用安全的公开网页读取器限定候选和制作准备的正文范围。
import type {Selection} from '../lib/reader-model.ts';
import {ReaderError} from '../lib/reader-model.ts';
import type {OriginalSource,SourceResult} from '../lib/reader-source-types.ts';
import {chapterHeadingKey,externalChapterParts,externalSourceTextLimit,numberedHeadingPrefix} from '../lib/reader-source.ts';
import {BookImportFetchError,fetchImportUrl,importPageTimeoutMs} from './book-import-fetch.ts';
import {BookImportParseError,decodeImportedText,htmlBlocks} from './book-import-parse.ts';
import {importFetchFailure} from './imported-books.ts';

type Block={text:string;headingLevel?:number};

export function storyDiscoveryLink(selection:Selection){
 const {discovery,customBook}=selection;
 return selection.bookId==='other'&&discovery?.mode==='auto'&&(discovery.readLink||discovery.chapter)&&/^https?:/iu.test(customBook?.trim()||'')?customBook!.trim():undefined;
}

function headingMatches(value:string,query:string){
 const key=chapterHeadingKey(query),number=numberedHeadingPrefix(value);
 if(!key)return false;
 if(chapterHeadingKey(value)===key)return true;
 if(!number)return false;
 const suffix=value.normalize('NFKC').trim().slice(number.length).replace(/^[\s：:、.·-]+/u,'');
 return chapterHeadingKey(number)===key||chapterHeadingKey(suffix)===key;
}

function matchingHeading(blocks:Block[],query:string){
 const indices=blocks.flatMap((block,index)=>block.headingLevel&&headingMatches(block.text,query)?[index]:[]);
 if(indices.length!==1)return {ambiguous:indices.length>1};
 const first=indices[0],heading=blocks[first],end=blocks.findIndex((block,index)=>index>first&&block.headingLevel&&block.headingLevel<=heading.headingLevel!);
 return {title:heading.text,blocks:blocks.slice(first+1,end<0?undefined:end)};
}

function wikiChapterTitle(url:URL,visibleTitle?:string){
 if(url.hostname!=='zh.wikisource.org'||!visibleTitle)return undefined;
 try{
  const title=url.searchParams.get('title')||decodeURIComponent(url.pathname.replace(/^\/(?:wiki|zh(?:-[a-z]+)?)\//u,''));
  return title.includes('/')&&!title.startsWith('/')&&chapterHeadingKey(visibleTitle)===chapterHeadingKey(title)?title.split('/').at(-1):undefined;
 }catch{return undefined;}
}

export async function readLinkedStorySource(link:string,chapterQuery:string|undefined,signal?:AbortSignal,fetchPage:typeof fetchImportUrl=fetchImportUrl):Promise<SourceResult>{
 const missing=(message:string)=>({source:null,message,searchUrl:''});
 try{
  const page=await fetchPage(link,{signal,deadline:Date.now()+importPageTimeoutMs});
  signal?.throwIfAborted();
  if(!['text/html','text/plain'].includes(page.contentType))return missing('请提供有正文的公开网页或 TXT 链接。');
  const url=new URL(page.url),plain=decodeImportedText(page.bytes).text;
  const blocks:Block[]=page.contentType==='text/html'?htmlBlocks(plain,true):plain.split(/[\r\n]+/u).flatMap(line=>{
   const text=line.trim();return text?[{text,headingLevel:numberedHeadingPrefix(text)?2:undefined}]:[];
  });
  const pageTitle=blocks.find(block=>block.headingLevel===1)?.text;
  let scope=blocks,title=pageTitle||url.hostname;
  if(chapterQuery){
   const [chapter,section]=externalChapterParts(chapterQuery);
   const found=matchingHeading(scope,chapter),wikiChapter=wikiChapterTitle(url,pageTitle);
   if(found.ambiguous)return missing('网页有多个同名章节，请补充卷号或粘贴章节直达链接。');
   if(found.blocks){scope=found.blocks;title=found.title;}
   else if(wikiChapter&&headingMatches(wikiChapter,chapter))title=wikiChapter;
   else return missing('这个网页里没有找到对应章节，请核对篇名或粘贴章节直达链接。');
   if(section&&!headingMatches(title,section)){
    const nested=matchingHeading(scope,section);
    if(!nested.blocks)return missing('这个章节里未能定位到所填小节，请核对小节名。');
    scope=nested.blocks;title+=' · '+nested.title;
   }
  }
  const body=scope.filter(block=>!block.headingLevel),bodyLength=body.reduce((sum,block)=>sum+block.text.length,0);
  if(bodyLength<20||scope.some(block=>block.text.includes('\0')))return missing('网页正文不足，请粘贴包含完整原文的链接。');
  const text=scope.map(block=>block.text).join('\n\n');
  if(text.length>externalSourceTextLimit)return missing('网页正文太长，请限定章节或换用范围更小的原文链接。');
  const source:OriginalSource={title:title.slice(0,150).toWellFormed(),text,url:url.href,kind:chapterQuery?'chapter':'passage',provider:'公开网页',retrievedAt:page.fetchedAt};
  return {source,message:'',searchUrl:url.href};
 }catch(error){
  signal?.throwIfAborted();
  if(error instanceof BookImportFetchError)throw importFetchFailure(error);
  if(error instanceof BookImportParseError)return missing('网页文字暂时无法解码，请换用可读取的原文链接。');
  throw error;
 }
}
