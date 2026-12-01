// Bind whole-book or selected-chapter discovery and verified originals to the existing provider.
// Verify and persist originals before any paid storyboard request; never fall back remotely.
// Keep the provider's execution deadlines visible to the production countdown.
import type {ReaderProvider} from '../lib/reader-provider.ts';
import type {StoryGenerator} from '../lib/reader-engine.ts';
import type {MediaStore} from '../lib/services.ts';
import {discoveryThemeQuery} from '../lib/reader-discovery-themes.ts';
import type {Selection} from '../lib/reader-model.ts';
import type {OriginalSource} from '../lib/reader-source-types.ts';
import type {StoryReading} from '../lib/reader-provider.ts';
import {externalChapterReference,lookupOriginal} from '../lib/reader-source.ts';
import {originalFingerprint,verifiedSourceResult} from '../lib/reader-source-storage.ts';
import {modelSuggestionBatchLimit} from '../lib/reader-suggestions.ts';
import {ReaderError} from '../lib/reader-model.ts';
import {combinedOriginal,selectedChapterScope} from './local-book-contents.ts';
import {LocalBooks,localBookId} from './local-books.ts';
import {hasSourceAnomaly,hasStoredSourceAnomaly} from './local-source-quality.ts';
import type {LocalStorySearch} from './local-story-search.ts';
import {discoverLocalStories} from './local-story-discovery.ts';
import {StoryDiscoveryCache,discoveryHash} from './story-discovery-cache.ts';
import {measurementBusy,settleMeasurements} from './story-discovery-metrics.ts';
import {matchingBusy,settleMatching} from './story-theme-matching.ts';
import {localSourceKey,localSourceSchema,sourceRanges} from '../lib/reader-local-contract.ts';
import {artRecommendationSchema,selectedArtRecommendationPrompt} from '../lib/reader-art-recommendation.ts';
import {readLinkedStorySource,storyDiscoveryLink} from './reader-web-source.ts';
import type {fetchImportUrl} from './book-import-fetch.ts';

export function withLocalBooks(provider:ReaderProvider,books:LocalBooks,media:MediaStore,cache=new StoryDiscoveryCache(media),storySearch?:LocalStorySearch,transport:typeof fetch=fetch,fetchPage?:typeof fetchImportUrl):ReaderProvider{
 async function recommendArt(selection:Selection,savedOriginal?:OriginalSource){
  const original=savedOriginal||await books.selected(selection);
  if(!original?.localSource||!selection.storyTitle)throw new ReaderError(400,'请先选择已核对出处的故事。');
  if(!provider.recommendArt)throw new ReaderError(503,'画风推荐暂不可用，可以手动选择画风。');
  const status=await provider.status(),key='selected-story-art/'+discoveryHash([selection.bookId,selection.customBook,original.localSource,selection.storyTitle,selection.theme,original.storyBrief?.summary,status.provider,status.models.text,selectedArtRecommendationPrompt,...(status.taskReasoningEfforts?[status.taskReasoningEfforts.art]:[]),...(provider.cacheIdentity?[provider.cacheIdentity]:[])]);
  return cache.shared(key,undefined,async()=>{
   const saved=await cache.read(key,artRecommendationSchema);if(saved)return saved;
   const result=artRecommendationSchema.parse(await provider.recommendArt!(selection,original));
   await cache.write(key,result);return result;
  });
 }
 // 有限原文沿用编号契约。临时段号不进入书库，准备阶段重新核对已存的来源与范围。
 async function scopedSuggestions(selection:Selection,source:OriginalSource,sourceLabel:string,excluded:string[],reading?:StoryReading){
  const sectionId='chapter',paragraphs=source.text.split('\n\n'),edition=originalFingerprint(source);
  const units=new Map(paragraphs.map((text,index)=>['p'+(index+1),{text,index}] as const));
  const text=`篇章 ${sectionId}：${source.title}\n`+[...units].map(([id,unit])=>`[${id}]\n${unit.text}`).join('\n\n');
  const batch=await provider.suggestions(selection,excluded,{title:source.title,edition,text},reading);
  const stories=batch.stories.flatMap(({source,...story})=>{
   if(!source||source.sectionId!==sectionId||source.edition!==edition||source.continuations?.length)return [];
   const first=units.get(source.firstUnit),last=units.get(source.lastUnit);
   return first&&last&&first.index<=last.index?[{...story,sourceLabel:sourceLabel.slice(0,150).toWellFormed(),sourceFingerprint:edition}]:[];
  }).slice(0,reading?.maxStories??modelSuggestionBatchLimit);
  const note=stories.length?batch.note:batch.stories.length?'本批未找到能核对原文范围的候选，请调整查找条件或继续查找。':batch.note||'这一范围没有更多可核对的候选。';
  return {stories,note};
 }
 return {
  textOnly:provider.textOnly,cacheIdentity:provider.cacheIdentity,
  discoveryBusy:()=>cache.busy||matchingBusy(cache)||measurementBusy(cache),
  settleDiscovery:async()=>{await settleMatching(cache);await cache.settle();await settleMeasurements(cache);await cache.settle();},
  status:()=>provider.status(),safeError:error=>provider.safeError(error),
  generationTimeoutMs:phase=>provider.generationTimeoutMs?.(phase)??null,
  ...(provider.matchStories?{matchStories:provider.matchStories.bind(provider)}:{}),
  ...(provider.verifyThemeStories?{verifyThemeStories:provider.verifyThemeStories.bind(provider)}:{}),
  async suggestions(selection,excluded,_localBook,reading,excludedSources=[]){
   reading?.signal?.throwIfAborted();
   const plot=selection.discovery?.mode==='auto'&&selection.discovery.plot;
   const theme=plot?'匹配这则故事情节：'+selection.theme:discoveryThemeQuery(selection);
   const link=storyDiscoveryLink(selection),chapter=externalChapterReference(selection);
   if(link||chapter){
    const result=link?await readLinkedStorySource(link,selection.discovery?.mode==='auto'?selection.discovery.chapter:undefined,reading?.signal,fetchPage)
     :await lookupOriginal(selection,{sourceReference:chapter!},transport,reading?.signal);
    if(result.failure)throw new ReaderError(503,result.message);
    if(!result.source)return {stories:[],note:result.message};
    // 网页标题是给模型阅读的资料，保留文字前缀，避免被提供方识别为新的网址。
    return scopedSuggestions(link?{...selection,customBook:'网页原文 · '+result.source.title,theme}:selection,result.source,chapter||result.source.title,excluded,reading);
   }
   const book=await books.book(selection);
   reading?.signal?.throwIfAborted();
   if(_localBook?.purpose==='cards'){
    if(!book||book.id!==selection.bookId||book.edition!==_localBook.edition)throw new ReaderError(409,'导入书版次已变化，请重新生成故事卡。');
    return provider.suggestions({...selection,customBook:book.title},excluded,_localBook,reading,excludedSources);
   }
   if(!book){
    if(selection.discoverySources||selection.discovery?.mode==='title')throw new ReaderError(400,'章节或标题提取只支持本地书库。');
    return provider.suggestions({...selection,theme},excluded,undefined,reading,excludedSources);
   }
   if(selection.discovery?.mode==='auto'&&selection.discovery.combine)throw new ReaderError(400,'多段原文请进入准备故事。');
   const scope=selection.discoverySources?await selectedChapterScope(books,book,selection.discoverySources):null;
   const result=await discoverLocalStories(provider,books,cache,scope?.book||book,scope?{...selection,discoverySources:scope.discoverySources}:selection,excluded,reading,excludedSources,undefined,storySearch);
   // 所选范围可能省略部分段落，展示的位置始终按完整原文计算。
   const cardSearch=selection.discovery?.mode==='auto'&&selection.discovery.vectorFirst&&!selection.discovery.scanOnly;
   return scope&&!cardSearch?{...result,stories:result.stories.map(story=>({...story,sourceLabel:books.resolve(book,story.source!).title.slice(0,150)}))}:result;
  },
  recommendArt,
  generator(){
   const generator=provider.generator();
   return withLocalOriginal({...generator,...(provider.recommendArt?{recommendArt}:{})},books,media,fetchPage);
  },
 };
}

/** 核对本地出处并保存原文，供队列与宿主共用。 */
export function withLocalOriginal(generator:StoryGenerator,books:LocalBooks,media:MediaStore,fetchPage?:typeof fetchImportUrl):StoryGenerator{
 async function persist(source:NonNullable<Awaited<ReturnType<LocalBooks['selected']>>>,id:string){
  await media.put(`reader/${id}/source.json`,new TextEncoder().encode(JSON.stringify(source)),{contentType:'application/json'});
  return source;
 }
 function verifyOriginal(selection:Selection,original:OriginalSource|undefined){
  if(!original?.localSource||!selection.source||localSourceKey(original.localSource)!==localSourceKey(selection.source))throw new ReaderError(400,'原文尚未在本地核对，请重新选择故事。');
  if(hasStoredSourceAnomaly(original)||hasSourceAnomaly(original.title))throw new ReaderError(400,'已存原文含未识别字形或缺文标记，请重新选择完整、可读的故事出处。原文记录已保留。');
  if(original.chapterContext){
   const {title,text,source}=original.chapterContext,parsed=localSourceSchema.safeParse(source);
   const anchors=sourceRanges(original.localSource),sections=new Set(anchors.map(range=>range.sectionId));
   if(typeof title!=='string'||!title||hasSourceAnomaly(title)||typeof text!=='string'||!text.isWellFormed()||!parsed.success||parsed.data.edition!==original.localSource.edition)throw new ReaderError(400,'已存章节上下文无法核对，请重新选择故事。原文记录已保留。');
   const ranges=sourceRanges(parsed.data);
   if(ranges.length!==sections.size||new Set(ranges.map(range=>range.sectionId)).size!==sections.size||ranges.some(range=>!sections.has(range.sectionId))||[...ranges,...anchors].some(range=>![range.firstUnit,range.lastUnit].every(id=>text.includes(`[${id}]\n`))))throw new ReaderError(400,'已存章节上下文与故事定位不一致，请重新选择故事。原文记录已保留。');
  }
 }
 return {...generator,
  /** 制作 DAG 的文字调用前核对保存的原文仍属于所选本地出处。 */
  verifyOriginal(selection,original){if(localBookId(selection))verifyOriginal(selection,original);},
  async prepareOriginal(selection,id){
   if(!localBookId(selection)){
    if(selection.source)throw new ReaderError(400,'出处与所选书籍不一致，请重新选择故事。');
    return generator.prepareOriginal?.(selection,id)||null;
   }
   if(!selection.source&&selection.discovery?.mode==='auto'&&selection.discovery.combine&&selection.discoverySources){
    const book=await books.book(selection);
    if(!book)throw new ReaderError(400,'所选书籍不可用。');
    const scope=await selectedChapterScope(books,book,selection.discoverySources,true);
    return persist(combinedOriginal(books,book,scope),id);
   }
   const original=await books.storyOriginal(selection);return persist(original!,id);
  },
  async recommend(selection,id,original,prepareRequirements=false){
   if(localBookId(selection))verifyOriginal(selection,original);
   if(!generator.recommend)throw new ReaderError(503,'生成服务暂不支持画幅建议，请更新服务后重试。');
   return generator.recommend(selection,id,original,prepareRequirements);
  },
  async original(selection,plan,id){
   const link=storyDiscoveryLink(selection);
   if(link)return verifiedSourceResult(await readLinkedStorySource(link,selection.discovery?.mode==='auto'?selection.discovery.chapter:undefined,undefined,fetchPage),plan.sourceFingerprint);
   if(!localBookId(selection))return generator.original(selection,plan,id);
   const original=await books.legacy(selection,plan);await persist(original!,id);
   return {source:original,message:'',searchUrl:''};
  },
 };
}
