// Resolve verified originals and canonical Wikisource chapters without inventing source text.
import {Parser} from 'htmlparser2';
import {Converter} from 'opencc-js';
import type {Selection} from './reader-model.ts';
import type {OriginalSource,SourceResult,SourceFailure,SourceHint} from './reader-source-types.ts';
import {verifiedPassages} from './reader-verified-passages.ts';
import {selectionBookTitle} from './reader-books.ts';

const simplified=Converter({from:'t',to:'cn'}),traditional=Converter({from:'cn',to:'t'});
const names:Record<string,string>={liaozhai:'聊斋志异',shishuo:'世说新语',zhuangzi:'庄子'};
const normalize=(text:string)=>simplified(text).replace(/[\s《》〈〉「」『』“”‘’·•‧/（）()，,。:：]/g,'');
const api='https://zh.wikisource.org/w/api.php';
export const externalSourceTextLimit=24000;
const wikiNumberedChapter=/^(?:卷[〇零一二两兩三四五六七八九十百千\d]+|第[〇零一二两兩三四五六七八九十百千\d]+[卷回章节節篇])/u;
class SourceFetchError extends Error{code:SourceFailure['code'];status?:number;constructor(code:SourceFailure['code'],status?:number){super(code);this.code=code;this.status=status;}}
class ChapterScopeError extends Error{}
function numberedChapter(book:string,citation:string){
 const format=book==='西游记'?{unit:'回',width:3}:book==='儒林外史'?{unit:'回',width:2}:book==='搜神记'?{unit:'卷',width:2}:book==='宋史'?{unit:'卷',width:1}:null;
 if(!format)return '';
 const number='[〇零一二三四五六七八九十百千两\\d]+';
 const match=citation.match(new RegExp(`第(${number})${format.unit}`))||(format.unit==='卷'?citation.match(new RegExp(`卷(${number})`)):null);
 if(!match)return '';
 const value=match[1];let total=0,current=0;
 if(/^\d+$/.test(value))total=Number(value);
 else for(const char of value){const digit='零一二三四五六七八九'.indexOf(char==='〇'?'零':char==='两'?'二':char);if(digit>=0)current=digit;else{const unit=char==='十'?10:char==='百'?100:1000;total+=(current||1)*unit;current=0;}}
 if(!/^\d+$/.test(value))total+=current;
 if(total<=0||total>1000)return '';
 return book==='宋史'?`卷${total}`:`第${String(total).padStart(format.width,'0')}${format.unit}`;
}
export function externalChapterParts(value:string){
 const [page,section]=simplified(value.normalize('NFKC')).split('#',2).map(part=>part.trim());
 if(section!==undefined)return [page,section];
 const numbered=numberedHeadingPrefix(page),tail=numbered?page.slice(numbered.length):'';
 if(numbered&&/^[\s·•‧:、]/u.test(tail))return [numbered,tail.replace(/^[\s·•‧:、]+/u,'').trim()].filter(Boolean);
 return [page];
}
export function externalChapterReference(selection:Selection){
 const chapter=selection.bookId==='other'&&selection.discovery?.mode==='auto'?selection.discovery.chapter:undefined;
 if(!chapter||/^https?:/iu.test(selection.customBook?.trim()||''))return undefined;
 const book=selection.customBook?.trim().replace(/^《(.+)》$/u,'$1')||'';
 return `《${book}》${externalChapterParts(chapter).join('#')}`;
}
export function sourceQuery(selection:Selection,plan:SourceHint){
 const custom=selection.customBook?.trim()||'';
 if(externalChapterReference(selection)&&selection.discovery?.mode==='auto'&&selection.discovery.chapter){
  const book=simplified(custom).replace(/^《(.+)》$/u,'$1'),[page,section]=externalChapterParts(selection.discovery.chapter);
  const chapter=numberedHeadingPrefix(page)===page?numberedChapter(book,page)||page:page;
  return {book,chapter,...(section?{section}:{})};
 }
 const reference=simplified(plan.sourceReference);
 const bracket=reference.match(/《([^》]+)》/)?.[1]||'';
 const book=names[selection.bookId]||(selection.bookId==='other'?(/^https?:/i.test(custom)?bracket.split(/[·•‧/]/)[0]:custom):selectionBookTitle(selection));
 const inBrackets=bracket.split(/[·•‧/]/).slice(1).join('/');
 const tail=reference.replace(/^.*?》/,'').replace(/[（(].*$/,'').replace(/^\s*第[一二三四五六七八九十百零〇\d]+则.*$/,'').trim();
 // 自选书籍的候选可同时定位卷页和卷内标题。
 const [page,section]=selection.bookId==='other'&&bracket&&!inBrackets?tail.split('#',2).map(part=>part.trim()):[tail];
 const chapter=(inBrackets||page||selection.storyTitle||'').replace(/^\s*[·•‧/]/,'').trim().slice(0,80);
 const bookName=simplified(book).replace(/[《》]/g,'').trim();
 return {book:bookName,chapter:numberedChapter(bookName,reference)||chapter,...(section?{section}:{})};
}
const searchTerms=({book,chapter,section}:ReturnType<typeof sourceQuery>)=>[book,chapter,section].filter(Boolean).join(' ');
export function sourceSearchUrl(selection:Selection,plan:SourceHint){return 'https://zh.wikisource.org/w/index.php?'+new URLSearchParams({search:searchTerms(sourceQuery(selection,plan))});}

// Verified public-domain passages also keep common reads available if the source service is down.
// Cao E passage: https://zh.wikisource.org/w/index.php?title=世說新語/捷悟&oldid=1500322 (item 3, excluding commentary).
const caoText='魏武尝过曹娥碑下，杨修从，碑背上见题作“黄绢幼妇，外孙齑臼”八字。魏武谓修曰：“解不？”答曰：“解。”魏武曰：“卿未可言，待我思之。”行三十里，魏武乃曰：“吾已得。”令修别记所知。修曰：“黄绢，色丝也，于字为绝。幼妇，少女也，于字为妙。外孙，女子也，于字为好。齑臼，受辛也，于字为辞。所谓‘绝妙好辞’也。”魏武亦记之，与修同，乃叹曰：“我才不及卿，乃觉三十里。”';
export function verifiedPassage(selection:Selection,plan:SourceHint):OriginalSource|null{
 const {book}=sourceQuery(selection,plan),clues=normalize([plan.sourceReference,selection.storyTitle||'',plan.adaptationNote||'',...(plan.pages||[]).map(p=>p.caption)].join(' '));
 if(book==='世说新语'&&clues.includes('曹娥碑')&&(/杨修|杨脩/.test(clues)||clues.includes('绝妙好辞')))return {title:'《世说新语·捷悟》· 曹娥碑',text:caoText,url:'https://zh.wikisource.org/zh-hans/世說新語/捷悟',kind:'passage',provider:'维基文库',retrievedAt:new Date().toISOString()};
 const known=verifiedPassages.find(p=>p.book===book&&p.clues.every(clue=>clues.includes(clue)));
 if(known)return {title:known.title,text:known.text,url:known.url,kind:'passage',provider:'维基文库',retrievedAt:new Date().toISOString()};
 return null;
}
export function originalBlocks(html:string):{tag:string;text:string}[]{
 const blocks:{tag:string;text:string}[]=[],stack:{tag:string;skip:boolean;capture:boolean}[]=[];
 let current:{tag:string;text:string}|null=null;
 const flush=()=>{if(current){const text=current.text.replace(/[\t\r ]+/g,' ').replace(/\n+/g,'\n').trim();if(text.length>=2)blocks.push({tag:current.tag,text});current=null;}};
 const parser=new Parser({
  onopentag(tag,attrs){
   const skip=!!stack.at(-1)?.skip||['script','style','table','nav','footer','sup'].includes(tag)||/(^|\s)(?:noprint|navbox|mw-editsection|sistersitebox|licenseContainer|ws-noexport)(?:\s|$)/.test(attrs.class||'');
   const capture=!skip&&['p','li','h2','h3','h4'].includes(tag);
   if(capture){flush();current={tag,text:''};}else if(tag==='br'&&current&&!skip)current.text+='\n';
   stack.push({tag,skip,capture});
  },
  ontext(text){if(current&&!stack.at(-1)?.skip)current.text+=text;},
  onclosetag(){const closing=stack.pop();if(closing?.capture)flush();},
 },{decodeEntities:true});parser.end(html);flush();return blocks;
}
function belongs(title:string,book:string){const root=simplified(title).split('/')[0].replace(/[（(].*$/,'');return normalize(root)===normalize(book);}
const headingKey=(text:string)=>normalize(text).replace(/篇$/,'');
export const numberedHeadingPrefix=(text:string)=>wikiNumberedChapter.exec(simplified(text.normalize('NFKC')).trim())?.[0];
export const chapterHeadingKey=(text:string)=>headingKey(text.normalize('NFKC')).replace(/^(卷|第)0+(\d)/u,'$1$2');
type WikiPage={title:string;text:string;revid?:number};
type WikiSearchHit={title:string;pageid:number};
function wikiChapterPage(title:string,chapter:string,exactPath:boolean,strict=false){
 const parts=simplified(title).split('/').slice(1),key=chapterHeadingKey(chapter);
 if(exactPath)return chapterHeadingKey(parts.join('/'))===key;
 if(strict)return chapterHeadingKey(parts.at(-1)||'')===key;
 return parts.some(part=>chapterHeadingKey(part)===key);
}
function extract(title:string,html:string,chapter:string,section?:string,strict=false){
 const numbered=strict&&wikiNumberedChapter.test(chapter),pageMatches=wikiChapterPage(title,chapter,!!section||numbered||strict&&chapter.includes('/'),strict);
 const blocks=originalBlocks(html),target=headingKey(section||chapter);
 const start=blocks.findIndex(b=>/^h/.test(b.tag)&&headingKey(b.text)===target);
 if(section?(!pageMatches||start<0):(!pageMatches&&(numbered||start<0)))return '';
 if(strict&&(section||!pageMatches)&&blocks.some((block,index)=>index>start&&/^h/.test(block.tag)&&headingKey(block.text)===target))throw new ChapterScopeError('找到多个同名小节，请试试更准确的篇名。');
 const from=strict&&pageMatches&&!section?-1:start;
 const end=from<0?-1:blocks.findIndex((b,i)=>i>from&&/^h/.test(b.tag)&&(!(section||strict)||b.tag<=blocks[from].tag));
 const text=blocks.slice(from+1,end<0?undefined:end).filter(b=>['p','li'].includes(b.tag)&&(strict||b.text.length>=15)).map(b=>b.text).join('\n\n');
 if(strict&&text.length>externalSourceTextLimit)throw new ChapterScopeError('这个章节的原文太长，请补充卷内小节名缩小范围。');
 return text.slice(0,externalSourceTextLimit);
}
async function wiki(params:Record<string,string>,transport:typeof fetch,signal?:AbortSignal){
 const url=new URL(api);url.search=new URLSearchParams({format:'json',formatversion:'2',...params}).toString();
 // Inspect redirects without following them outside the fixed source host.
 signal?.throwIfAborted();
 const timeout=AbortSignal.timeout(10000);
 const response=await transport(url.href,{headers:{'Accept':'application/json','User-Agent':'ShiquClassics/1.0'},signal:signal?AbortSignal.any([signal,timeout]):timeout,redirect:'manual'});
 if(!response.ok)throw new SourceFetchError('SOURCE_HTTP_ERROR',response.status);
 const text=await response.text();if(text.length>2_000_000)throw new SourceFetchError('SOURCE_INVALID_RESPONSE');
 try{return JSON.parse(text);}catch{throw new SourceFetchError('SOURCE_INVALID_RESPONSE');}
}
async function searchWiki(terms:string,transport:typeof fetch,signal?:AbortSignal):Promise<WikiSearchHit[]>{
 const result=await wiki({action:'query',list:'search',srsearch:terms,srnamespace:'0',srlimit:'5',srprop:''},transport,signal);
 return result.query?.search||[];
}
async function wikiPage(pageid:number,transport:typeof fetch,signal?:AbortSignal):Promise<WikiPage|undefined>{
 return (await wiki({action:'parse',pageid:String(pageid),prop:'text|revid',variant:'zh-hans'},transport,signal)).parse;
}
function phrases(text:string,size:number){
 const results=new Set<string>();
 for(const phrase of simplified(text).match(/\p{Script=Han}+/gu)||[]){
  const chars=Array.from(phrase);
  for(let i=0;i+size<=chars.length;i++)results.add(chars.slice(i,i+size).join(''));
 }
 return [...results];
}
// 旧候选只有现代标题与简介。只有同一段原文同时支持两者，才从命中的小节提取节选。
async function findCandidatePassage(book:string,title:string,description:string,transport:typeof fetch):Promise<OriginalSource|null>{
 const storyTitle=normalize(title),context=phrases(description,3).filter(phrase=>!storyTitle.includes(phrase));
 if(storyTitle.length<4||!context.length)return null;
 const bookKey=normalize(book),sameEdition=(pageTitle:string)=>normalize(pageTitle.split('/')[0])===bookKey;
 const hits=(await searchWiki(`${traditional(title)} prefix:${traditional(book)}/`,transport)).filter(hit=>sameEdition(hit.title)).slice(0,2);
 let source:OriginalSource|null=null;
 for(const {pageid} of hits){
  const page=await wikiPage(pageid,transport);
  if(!page||!sameEdition(page.title))continue;
  let section='',actions:string[]=[];
  for(const block of originalBlocks(page.text)){
   if(/^h/.test(block.tag)){
    section=headingKey(block.text);
    actions=/^\p{Script=Han}{2,8}$/u.test(section)&&storyTitle.includes(section)?phrases(storyTitle.split(section).join(' '),2):[];
    continue;
   }
   if(!actions.length||block.text.length<30)continue;
   const text=simplified(block.text).slice(0,24000);
   if(!actions.some(action=>text.includes(action)&&context.some(clue=>!clue.includes(action)&&text.includes(clue))))continue;
   if(source)return null;
   const sourceTitle=simplified(page.title).replaceAll('/',' · ')+' · '+section;
   const url=page.revid?'https://zh.wikisource.org/w/index.php?'+new URLSearchParams({title:page.title,oldid:String(page.revid)})
    :'https://zh.wikisource.org/zh-hans/'+encodeURIComponent(page.title).replaceAll('%2F','/');
   source={title:sourceTitle,text,url,kind:'passage',provider:'维基文库',retrievedAt:new Date().toISOString()};
  }
 }
 return source;
}
export async function lookupOriginal(selection:Selection,plan:SourceHint,transport:typeof fetch=fetch,signal?:AbortSignal):Promise<SourceResult>{
 const strict=!!externalChapterReference(selection),searchUrl=sourceSearchUrl(selection,plan),known=strict?null:verifiedPassage(selection,plan);
 if(known)return {source:known,message:'',searchUrl};
 const query=sourceQuery(selection,plan),{book,chapter,section}=query;
 if(!book||!chapter||book.length>60||/https?:/.test(book))return {source:null,message:'暂未找到可核对的原文，可以通过出处检索继续查找。',searchUrl};
 const candidateTitle=!strict&&selection.bookId==='other'&&!/^https?:/i.test(selection.customBook?.trim()||'')?selection.storyTitle?.trim():undefined;
 const description=typeof plan.candidateDescription==='string'?plan.candidateDescription.trim():undefined;
 const titleOnly=!!candidateTitle&&!section&&headingKey(chapter)===headingKey(candidateTitle);
 const matchesBook=(title:string)=>strict?normalize(title.split('/')[0])===normalize(book):belongs(title,book);
 const make=(parsed:WikiPage):OriginalSource|null=>{
  if(!matchesBook(parsed.title))return null;
  const text=extract(parsed.title,parsed.text,chapter,section,strict);if(text.length<(strict?20:30))return null;
  const heading=section||(strict&&!wikiChapterPage(parsed.title,chapter,chapter.includes('/'),strict)?chapter:undefined);
  const title=[simplified(parsed.title).replaceAll('/',' · '),heading].filter(Boolean).join(' · ');
  const url=strict&&parsed.revid?'https://zh.wikisource.org/w/index.php?'+new URLSearchParams({title:parsed.title,oldid:String(parsed.revid)}):'https://zh.wikisource.org/zh-hans/'+encodeURIComponent(parsed.title).replaceAll('%2F','/');
  return {title,text:simplified(text),url,kind:'chapter',provider:'维基文库',retrievedAt:new Date().toISOString()};
 };
 try{
  const direct=await wiki({action:'parse',page:traditional(`${book}/${chapter}`),prop:'text|revid',variant:'zh-hans',redirects:'1'},transport,signal);
  const headingOnly=strict&&direct.parse&&!wikiChapterPage(direct.parse.title,chapter,!!section||wikiNumberedChapter.test(chapter)||chapter.includes('/'),strict);
  let source=direct.parse&&!headingOnly?make(direct.parse):null;
  // 只有故事名的候选优先在书内找正文，避免先读取别的版本的同名条目。
  if(!source&&titleOnly&&candidateTitle&&description)source=await findCandidatePassage(book,candidateTitle,description,transport);
  if(!source){
   const terms=strict?`${traditional([chapter,section].filter(Boolean).join(' '))} prefix:${traditional(book)}/`:searchTerms(query);
   const candidates=(await searchWiki(terms,transport,signal)).filter(p=>matchesBook(p.title)).slice(0,strict?5:2);
   const matches=new Map<string,OriginalSource>();
   if(headingOnly){const match=make(direct.parse);if(match)matches.set(normalize(direct.parse.title),match);}
   for(const {pageid} of candidates){
    const page=await wikiPage(pageid,transport,signal),match=page?make(page):null;
    if(!match||!page)continue;
    if(!strict){source=match;break;}
    matches.set(normalize(page.title),match);
    if(matches.size>1)throw new ChapterScopeError('找到多个同名章节，请补充卷号。');
   }
   if(strict)source=matches.values().next().value??null;
  }
  if(!source&&!titleOnly&&candidateTitle&&description)source=await findCandidatePassage(book,candidateTitle,description,transport);
  return {source,message:source?'':strict?'暂未核对到这本书的章节，请试试卷号或原典中的篇名。':'暂未找到与这篇故事对应的原典章节，可以通过出处检索继续查找。',searchUrl};
 }catch(error){
  signal?.throwIfAborted();
  if(error instanceof ChapterScopeError)return {source:null,message:error.message,searchUrl};
  const failure:SourceFailure=error instanceof SourceFetchError?{code:error.code,...(error.status?{status:error.status}:{})}:{code:error instanceof Error&&/timeout|abort/i.test(error.name)?'SOURCE_TIMEOUT':'SOURCE_NETWORK_ERROR'};
  console.error('reader_source_lookup_failed',JSON.stringify(failure));
  return {source:null,message:'原文来源暂时无法连接，请稍后重试，或打开出处检索。',searchUrl,failure};
 }
}
