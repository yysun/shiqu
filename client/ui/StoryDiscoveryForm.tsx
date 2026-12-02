// 新建故事可从书籍选材，也可提交单篇原文。提交只带当前方式的内容。
// 首次按主题只查一批。读者开启连续查找后依次追加，候选仍可勾选。
// 选定书籍后书单收起为“从《书名》出发 · 更换”；沿用默认书籍时（bookChosen 为假）书单保持展开。
// 预设主题选中即收起，自定义主题发起查找后收起。展开和收起不重置候选。
// 提交不可用时，在按钮上方说明还缺哪一步。
import {useEffect,useId,useRef,useState} from 'react';
import {ArrowRight} from 'lucide-react';
import type {IntakeView} from '@/lib/reader-intake';
import type {Selection} from '@/lib/reader-model';
import {isImportedBookId} from '@/lib/reader-books';
import type {LocalSourceReference} from '@/lib/reader-local-contract';
import {localSourceKey} from '@/lib/reader-source-key';
import type {BookContentEntry} from '@/lib/reader-contents';
import {promptAfterThemeChange} from '@/lib/reader-prompts';
import {discoveryThemeDefinition,discoveryThemePresets} from '@/lib/reader-discovery-themes';
import {maxSuggestionBatches,storyCardSearchProgressLabel} from '@/lib/reader-suggestions';
import {manuscriptWebUrlSchema,type Manuscript} from '@/lib/reader-source-types';
import StoryChapterPicker,{type ChapterDirectory} from './StoryChapterPicker';
import StoryFlowAction from './StoryFlowAction';
import StoryOriginalInput,{type OriginalDraft} from './StoryOriginalInput';
import {useRetainedState} from './useRetainedState';
import {readStorySearchStream} from './readStorySearchStream';
import './story-discovery.css';

export const discoveryThemes=[...discoveryThemePresets,'其他'];
const modes=[['chapter','按章节'],['story','按情节'],['theme','按主题']] as const;
const emptyCandidateNote='暂时没有更多候选。';
type Mode=typeof modes[number][0];
type Choice={title:string;description:string;source:LocalSourceReference};
type Extraction={key:string;entries:BookContentEntry[];note:string};
export type SavedSearchAction='pause'|'resume'|'more';
function storyChoice({source,title,excerpt}:BookContentEntry):Choice|undefined{
 return source?{source,title,description:excerpt||title}:undefined;
}
function toggle<T>(values:T[],item:T,source:(item:T)=>LocalSourceReference){
 const key=localSourceKey(source(item));
 return values.some(value=>localSourceKey(source(value))===key)
  ?values.filter(value=>localSourceKey(source(value))!==key):values.length<24?[...values,item]:values;
}

export default function StoryDiscoveryForm({bookChosen=false,selection,books,semanticIndexBooks,busy,error,onBookChange,onSubmit,onSubmitOriginal,submitLabel='准备故事',retainKey,savedIntake,savedSelection,onSavedChoice,savedSearchPaused,onSavedSearchControl,savedSearchControlBusy,onSavedSearchContinuation,savedSearchError,autoSearch}:{autoSearch?:boolean;bookChosen?:boolean;selection:Selection;books:{id:string;title:string}[];semanticIndexBooks?:readonly {id:string}[];busy:boolean;error:string;onBookChange?:(bookId:string)=>void;onSubmit:(selection:Selection)=>Promise<void>;onSubmitOriginal?:(source:Manuscript)=>Promise<void>;submitLabel?:string;retainKey?:string;savedIntake?:IntakeView;savedSelection?:Selection;onSavedChoice?:(batch:number,index:number)=>Promise<void>;savedSearchPaused?:boolean;onSavedSearchControl?:(action:SavedSearchAction)=>Promise<void>;savedSearchControlBusy?:boolean;onSavedSearchContinuation?:(generation:number|null)=>void;savedSearchError?:string}){
 const part=(name:string)=>retainKey&&retainKey+':'+name;
 const [storySource,setStorySource]=useRetainedState<'book'|'paste'>(part('story-source'),'book');
 const [original,setOriginal]=useRetainedState<OriginalDraft|undefined>(part('original'),undefined);
 const inputOriginal=onSubmitOriginal&&storySource!=='book';
 const lastSubmission=useRef(storySource);
 const openingSelection=savedSelection??selection;
 const originalTitle=openingSelection.discovery?.mode==='title'?openingSelection.discovery.title:'';
 const originalSources=openingSelection.discoverySources||[];
 const savedPlot=openingSelection.discovery?.mode==='auto'&&openingSelection.discovery.plot;
 const initialChapter=openingSelection.bookId==='other'&&openingSelection.discovery?.mode==='auto'?openingSelection.discovery.chapter||'':'';
 const initialPlot=openingSelection.bookId==='other'&&savedPlot?openingSelection.theme:'';
 const savedTheme=openingSelection.discovery?.mode==='auto'&&(openingSelection.discovery.scanOnly||openingSelection.discovery.vectorFirst)&&!savedPlot;
 const initialMode:Mode=initialChapter?'chapter':initialPlot?'story':originalTitle||savedPlot||savedTheme||!originalSources.length?'theme':'chapter';
 const explicitCustom=openingSelection.discovery?.mode==='auto'&&(openingSelection.discovery.themeInput==='custom'||savedPlot);
 const initialTheme=initialChapter||initialPlot?'':originalTitle||(!explicitCustom&&(openingSelection.theme==='原典故事'||openingSelection.theme==='其他')?'':openingSelection.theme);
 const initialPreset=discoveryThemeDefinition(openingSelection)?initialTheme:undefined;
 const availablePresets=initialPreset&&!discoveryThemePresets.includes(initialPreset)?[initialPreset,...discoveryThemePresets]:discoveryThemePresets;
 const [bookId,setBookId]=useRetainedState(part('book'),selection.bookId);
 const [customBook,setCustomBook]=useRetainedState(part('custom-book'),selection.customBook||'');
 const [booksOpen,setBooksOpen]=useRetainedState(part('books-open'),!bookChosen);
 const bookListId=useId(),bookRow=useRef<HTMLDivElement>(null),bookList=useRef<HTMLDivElement>(null),customBookInput=useRef<HTMLInputElement>(null);
 const originalButton=useRef<HTMLButtonElement>(null),originalHeading=useRef<HTMLHeadingElement>(null);
 // 在书单和原文表单切换后移动焦点，返回时回到刚才用过的入口。
 const nextFocus=useRef<'list'|'summary'|'input'|'original'|'paste'|null>(null);
 useEffect(()=>{
  const target=nextFocus.current;nextFocus.current=null;
  if(target==='list')bookList.current?.querySelector<HTMLElement>('[aria-pressed=true]')?.focus();
  else if(target==='input'){
   bookRow.current?.parentElement?.scrollTo({top:0,behavior:'instant'});
   customBookInput.current?.focus({preventScroll:true});
  }
  else if(target==='summary')bookRow.current?.querySelector<HTMLElement>('a,button')?.focus();
  else if(target==='original')originalHeading.current?.focus();
  else if(target==='paste')originalButton.current?.focus();
 },[booksOpen,storySource]);
 const [active,setMode]=useRetainedState<Mode>(part('mode'),initialMode);
 const [sources,setSources]=useRetainedState(part('sources'),initialMode==='chapter'?originalSources:[]);
 const [chapterQuery,setChapterQuery]=useRetainedState(part('chapter-query'),initialChapter);
 const [storyQuery,setStoryQuery]=useRetainedState(part('story-query'),initialPlot);
 const [stories,setStories]=useRetainedState<Choice[]>(part('stories'),[]);
 const [chapterStories,setChapterStories]=useRetainedState<Choice[]>(part('chapter-stories'),[]);
 const [chapterDirectory,setChapterDirectory]=useState<ChapterDirectory|null>(null);
 const [extraction,setExtraction]=useRetainedState<Extraction|null>(part('extraction'),null);
 const [extractedChoices,setExtractedChoices]=useRetainedState<Choice[]>(part('extracted-choices'),[]);
 const [searchProgress,setSearchProgress]=useState(''),[searchError,setSearchError]=useState('');
 const [attemptedKey,setAttemptedKey]=useState(''),[savedContinuing,setSavedContinuing]=useState(false);
 const search=useRef<AbortController|null>(null),savedCommand=useRef(0);
 const savedContinuation=useRef(onSavedSearchContinuation);savedContinuation.current=onSavedSearchContinuation;
 useEffect(()=>()=>{search.current?.abort();search.current=null;savedCommand.current++;savedContinuation.current?.(null);},[]);
 const [preset,setPreset]=useRetainedState<string|null>(part('theme-preset'),initialPreset??null);
 const [customTheme,setCustomTheme]=useRetainedState(part('custom-theme'),initialPreset?'':initialTheme);
 const [showCustom,setShowCustom]=useRetainedState(part('show-custom-theme'),!initialPreset&&(!!initialTheme||selection.theme==='其他'));
 const theme=showCustom?customTheme.trim():preset||'';
 const [themeOptions,setThemeOptions]=useRetainedState<'choose'|'expanded'|'collapsed'>(part('theme-options'),initialTheme?'collapsed':'choose');
 const themesExpanded=themeOptions!=='collapsed'||!theme;
 const themeListId=useId(),themeList=useRef<HTMLDivElement>(null),themeRow=useRef<HTMLDivElement>(null);
 const focusTheme=useRef(false);
 useEffect(()=>{
  if(!focusTheme.current)return;
  focusTheme.current=false;
  if(themesExpanded)themeList.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]:not(:disabled)')?.focus();
  else themeRow.current?.querySelector<HTMLAnchorElement>('a')?.focus();
 },[themesExpanded]);
 const formScope=JSON.stringify([bookId,customBook,active,sources,preset,customTheme,showCustom,chapterQuery,storyQuery]);
 const [opened]=useRetainedState(part('opened'),formScope);
 const [savedChoice,setSavedChoice]=useRetainedState<string|null>(part('saved-choice'),null);
 const themeInput=showCustom?'custom':'preset';
 const local=bookId!=='other';
 const plot=active==='story',readingQuery=plot?storyQuery.trim():theme,readingInput=plot?'custom':themeInput;
 const externalQuery=active==='chapter'?chapterQuery.trim():readingQuery;
 const readLink=!local&&/^https?:/iu.test(customBook.trim());
 const invalidLink=readLink&&!manuscriptWebUrlSchema.safeParse(customBook.trim()).success;
 const matchingScope=active===initialMode&&(active==='chapter'
  ?local?sources.length===originalSources.length&&sources.every(source=>originalSources.some(saved=>localSourceKey(saved)===localSourceKey(source))):chapterQuery.trim()===initialChapter
  :plot?storyQuery.trim()===initialPlot
  :theme===initialTheme&&(!initialTheme||themeInput===(initialPreset?'preset':'custom')));
 const matchingIntake=matchingScope&&savedSelection?.bookId===bookId&&(local||savedSelection.customBook?.trim()===customBook.trim())?savedIntake:undefined;
 const savedSearch=matchingIntake&&(matchingIntake.search.state!=='idle'||matchingIntake.batches.length>0)?matchingIntake.search:undefined;
 const savedBatch=matchingIntake?.batches.at(-1),savedLimit=(matchingIntake?.batches.length??0)>=maxSuggestionBatches;
 const savedEnded=!matchingIntake||!!matchingIntake.selected||!!savedSearchPaused||!!savedSearchError||savedSearch?.state==='failed'||
  savedSearch?.state==='idle'&&(savedLimit||!savedBatch?.stories.length);
 useEffect(()=>{
  if(savedEnded&&savedContinuing){savedContinuation.current?.(null);setSavedContinuing(false);}
 },[savedEnded,savedContinuing]);
 const savedSearching=savedSearch?.state==='searching'&&!savedSearchPaused;
 const savedRunning=savedSearching||savedContinuing&&!savedEnded;
 const savedResults=matchingIntake?.batches.flatMap((batch,b)=>batch.stories.map((story,index)=>({
  id:b+':'+index,kind:'story' as const,title:story.title,chapter:'',excerpt:story.description,source:story.source,
  sourceLabel:!local&&(active==='chapter'||savedSelection?.discovery?.mode==='auto'&&savedSelection.discovery.readLink)?story.sourceLabel?.replace('#',' · '):undefined,
 })))||[];
 const selectedSaved=savedResults.find(entry=>entry.id===savedChoice);
 const savedChoiceBlocked=busy||!!savedSearchControlBusy;
 const dirty=formScope!==opened||!!(stories.length||chapterStories.length||extraction||selectedSaved)
  ||!!(original?.text||original?.title||original?.author);

 const searchKey=JSON.stringify([bookId,active,readingQuery,readingInput]);
 const results=extraction?.key===searchKey?extraction:null;
 const searching=!!searchProgress;
 const blocked=busy||searching||savedRunning||!!savedSearchControlBusy;
 const singleChapter=local&&active==='chapter'&&sources.length===1?sources[0]:undefined;
 const onlyChapterStory=singleChapter&&chapterDirectory?.onlyStory&&storyChoice(chapterDirectory.onlyStory);
 const extracted=!!results?.entries.length;
 const cards=onlyChapterStory?[onlyChapterStory]:extracted?extractedChoices:plot?stories:active==='chapter'?chapterStories:[];
 const directCard=cards.length===1?cards[0]:undefined;
 const directChapter=singleChapter&&chapterDirectory?.total===0?singleChapter:undefined;
 const selectedSources=local?(cards.length?cards.map(card=>card.source):active==='chapter'&&sources.length>1?sources:[]):[];
 const directSource=directCard?.source||directChapter;
 const invalid=!selectedSaved&&(local?!directSource&&!selectedSources.length:!!savedSearch||!externalQuery||!customBook.trim()||invalidLink);
 const submitBlocked=selectedSaved?savedChoiceBlocked:busy||!!savedSearchControlBusy||invalid;
 const submitHintId=useId();
 // 单章目录仍在加载时不提示，避免一闪而过。
 const submitHint=!invalid||blocked||singleChapter&&!chapterDirectory?''
  :!local?(savedSearch?(savedResults.length?'勾选一篇故事后继续。':''):
   !customBook.trim()?'请填写书名或资料链接。':invalidLink?'请输入有效的公开网页链接。':active==='chapter'?'请输入卷号、回目或篇名。':plot?'请输入故事名或情节。':'请选择一个故事主题。')
  :active==='chapter'?(singleChapter?'从本章故事卡中勾选一篇。':'先勾选一章或一篇故事。')
  :active==='story'?'先勾选一篇故事。'
  :results||savedResults.length?'勾选一篇故事后继续。':'先选一个主题查找故事。';

 function toggleBooks(){
  nextFocus.current=booksOpen?'summary':'list';setBooksOpen(!booksOpen);
 }
 function toggleThemes(){
  focusTheme.current=true;setThemeOptions(themesExpanded?'collapsed':'expanded');
 }
 function collapseTheme(){
  if(themesExpanded){focusTheme.current=true;setThemeOptions('collapsed');}
 }
 function changeBook(next:string){
  nextFocus.current=next==='other'?'input':'summary';setBooksOpen(false);
  if(next===bookId)return;
  setBookId(next);setSources([]);setStories([]);setStoryQuery('');setChapterQuery('');
  setChapterStories([]);setChapterDirectory(null);resetSearch();
  onBookChange?.(next);
 }
 function openOriginal(){
  nextFocus.current='original';setStorySource('paste');
 }
 function selectChapter({source}:BookContentEntry){
  if(!source)return;
  setSavedChoice(null);
  setSources(old=>toggle(old,source,value=>value));
  setChapterStories([]);setChapterDirectory(null);
 }
 function selectStory(entry:BookContentEntry,setChoices:typeof setStories){
  const choice=storyChoice(entry);
  if(choice){setSavedChoice(null);setChoices(old=>toggle(old,choice,value=>value.source));}
 }
 function resetSearch(){
  stopSavedContinuation();setSavedChoice(null);setExtraction(null);setExtractedChoices([]);setSearchError('');setAttemptedKey('');
 }
 function input(topic:string):Selection{
  return {...selection,bookId,...(bookId==='other'?{customBook:customBook.trim()}:isImportedBookId(bookId)?{customBook:books.find(book=>book.id===bookId)?.title||selection.customBook}:{}),theme:topic,
   productionPrompt:promptAfterThemeChange(selection.productionPrompt,selection.theme,topic),
   storyTitle:undefined,source:undefined,sourceCard:undefined,discoverySources:undefined,discovery:undefined,length:'auto',voice:false};
 }
 async function extract(topic:string,themeInput:'preset'|'custom',continuous=false){
  if(!local||!topic||topic.length>100||busy||search.current)return;
  const key=JSON.stringify([bookId,active,topic,themeInput]);
  const previous=extraction?.key===key?extraction:null;
  const controller=new AbortController();
  search.current=controller;
  if(plot&&!previous)setStories([]);
  if(active==='theme'&&themeInput==='custom'&&!previous)collapseTheme();
  setAttemptedKey(key);setSearchError('');setSearchProgress('正在查找故事…');
  try{
   const selection={...input(topic),discovery:{mode:'auto',vectorFirst:true,themeInput,...(plot?{plot:true}:{})}};
   const entries=new Map((previous?.entries||[]).map(entry=>[entry.id,entry]));
   do{
    const before=entries.size;
    const response=await fetch('/api/reader/suggestions',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/x-ndjson'},
     signal:controller.signal,body:JSON.stringify({...selection,excludeSources:[...entries.values()].slice(-200).flatMap(entry=>entry.source?[entry.source]:[])})});
    let received=false;
    await readStorySearchStream(response,event=>{
     if(controller.signal.aborted)return;
     if(event.type==='error')throw Error(event.error);
     if(event.type==='progress'){
      const p=event.progress;
      setSearchProgress(storyCardSearchProgressLabel(p)??(p?.stage==='verifying'?'正在核对候选…':p?.totalChars
       ?`正在阅读原文 · ${p.completedChars.toLocaleString()} / ${p.totalChars.toLocaleString()} 字`:'正在查找故事…'));
     }
     if(event.type==='result'){
      for(const story of event.batch.stories as Choice[]){
       if(!story.source)continue;
       const id=localSourceKey(story.source);
       entries.set(id,{id,title:story.title,excerpt:story.description,source:story.source,kind:'story',chapter:''});
      }
      setExtraction({key,entries:[...entries.values()],note:event.batch.note||(entries.size===before?emptyCandidateNote:'')});
      received=true;
     }
    });
    if(!received&&!controller.signal.aborted)throw Error('检索未完成，请重试。');
    if(entries.size===before)break;
   }while(continuous&&!controller.signal.aborted);
  }catch(error){
   if(!controller.signal.aborted)setSearchError(error instanceof Error?error.message:'检索暂时失败，请重试。');
  }finally{
   if(search.current===controller){search.current=null;setSearchProgress('');}
  }
 }
 // 挂载时自动查找；StrictMode 的重复挂载会先中止上一次请求，再重新发起。
 useEffect(()=>{
  if(!inputOriginal&&autoSearch&&local&&active==='theme'&&!showCustom&&preset&&!results)void extract(preset,'preset');
 },[]);
 function selectPreset(value:string){
  if(blocked)return;
  const same=!showCustom&&preset===value;
  if(!same)resetSearch();
  setPreset(value);setShowCustom(false);
  collapseTheme();
  if(local&&(!same||!results))void extract(value,'preset');
 }
 function cancelSearch(){
  const controller=search.current;
  search.current=null;
  controller?.abort();
  setSearchProgress('');
 }
 function stopSavedContinuation(){
  savedCommand.current++;savedContinuation.current?.(null);setSavedContinuing(false);
 }
 async function toggleSavedSearch(){
  if(!matchingIntake||!onSavedSearchControl)return;
  setSearchError('');
  const running=savedRunning;
  if(running)stopSavedContinuation();
  const command=++savedCommand.current;
  try{
   if(running){await onSavedSearchControl('pause');return;}
   if(savedSearchPaused)await onSavedSearchControl('resume');
   if(savedCommand.current!==command)return;
   if(savedSearch?.state!=='searching')await onSavedSearchControl('more');
   if(savedCommand.current===command){savedContinuation.current?.(matchingIntake.generation);setSavedContinuing(true);}
  }catch(error){if(savedCommand.current===command)setSearchError(error instanceof Error?error.message:'查找操作暂未保存，请重试。');}
 }
 async function submit(){
  lastSubmission.current='book';
  if(selectedSaved&&onSavedChoice){
   if(savedChoiceBlocked)return;
   if(searching)cancelSearch();
   stopSavedContinuation();
   const [batch,index]=selectedSaved.id.split(':').map(Number);
   await onSavedChoice(batch,index);
   return;
  }
  if(submitBlocked)return;
  if(searching)cancelSearch();
  setSavedChoice(null);
  if(!local&&active==='theme'&&showCustom)setThemeOptions('collapsed');
  const searched=active==='theme'||plot&&(!local||extracted);
  const discovery:Selection['discovery']=!local?{mode:'auto',...(readLink?{readLink:true}:{}),...(active==='chapter'?{chapter:chapterQuery.trim()}:plot?{plot:true,themeInput:'custom'}:{themeInput})}
   :searched?{mode:'auto',themeInput:readingInput,...(!directSource?{combine:true}:{})}:directSource?undefined:{mode:'auto',combine:true};
  await onSubmit({...input(searched?readingQuery:'原典故事'),
   source:local?directSource:undefined,
   sourceCard:local&&directCard?{title:directCard.title,description:directCard.description}:undefined,
   discoverySources:selectedSources.length>1?selectedSources:undefined,
   discovery,
  });
 }
 const submitButton=<button type="button" className="yu-primary yu-discovery-submit" aria-describedby={submitHint?submitHintId:undefined} disabled={submitBlocked} onClick={()=>void submit()}>
  {busy?'正在保存任务…':local||savedSearch?submitLabel:'查找故事'}<ArrowRight size={19} aria-hidden="true"/>
 </button>;
 const attempted=attemptedKey===searchKey||!!results,searchRunning=local?searching:savedRunning;
 const searchAction=(local?attempted||(plot?!!readingQuery:!!theme||showCustom):!!savedSearch)?<div className="yu-discovery-extract-actions">
  {local?results&&<h2 className="yu-discovery-heading">查找结果</h2>:!!savedResults.length&&<h2 className="yu-discovery-heading">已保存的候选</h2>}
  <StoryFlowAction disabled={busy||!!savedSearchControlBusy||(local?!readingQuery||readingQuery.length>100:!onSavedSearchControl||savedLimit&&!savedRunning)}
   onClick={local?()=>searching?cancelSearch():extract(readingQuery,readingInput,attempted):toggleSavedSearch}>
   {searchRunning?'暂停查找':local&&!attempted?'开始找故事':'继续查找故事'}
  </StoryFlowAction>
 </div>:null;
 const savedPicker=!!savedResults.length&&<StoryChapterPicker bookId={local?bookId:customBook.trim()} kind="story" label="已保存的候选"
  resultEntries={savedResults} sources={[]} disabled={savedChoiceBlocked}
  selectedEntryId={savedChoice}
  onSelect={entry=>{setExtractedChoices([]);setStories([]);setChapterStories([]);setSavedChoice(value=>value===entry.id?null:entry.id);}}/>;

 return <>
  <span hidden data-dirty={dirty?'true':undefined}/>
  {inputOriginal?<>
   <div className="yu-discovery-summary-row yu-discovery-original-heading">
    <h2 className="yu-discovery-heading" ref={originalHeading} tabIndex={-1}>用已有原文</h2>
    <StoryFlowAction disabled={busy} onClick={()=>{nextFocus.current=storySource;setStorySource('book');}}>返回</StoryFlowAction>
   </div>
   <StoryOriginalInput draft={original} busy={busy} onChange={setOriginal}
    onSubmit={source=>{lastSubmission.current=storySource;return onSubmitOriginal(source);}}/>
  </>:<>
  <div className="yu-discovery-fields">
  <div className="yu-discovery-summary-row" ref={bookRow}>
   <h2 className="yu-discovery-heading">{booksOpen?'从哪本书出发':local?`从《${books.find(book=>book.id===bookId)?.title??bookId}》出发`:'从其他书籍出发'}</h2>
   <StoryFlowAction disabled={blocked} aria-expanded={booksOpen} aria-controls={bookListId} onClick={toggleBooks}>{booksOpen?'收起':'更换'}</StoryFlowAction>
  </div>
  <div id={bookListId} ref={bookList} hidden={!booksOpen} className="yu-options" role="group" aria-label="选择书籍">
   {books.map(book=>{
    const choice=<button type="button" key={book.id} disabled={blocked} aria-pressed={bookId===book.id}
     className={bookId===book.id?'selected':''} onClick={()=>changeBook(book.id)}>
     {semanticIndexBooks?.some(index=>index.id===book.id)?<strong>{book.title}</strong>:book.title}
    </button>;
    return book.id==='other'&&onSubmitOriginal?<div className="yu-discovery-book-actions" key={book.id}>
     {choice}<button type="button" ref={originalButton} disabled={blocked} onClick={openOriginal}>用已有原文</button>
    </div>:choice;
   })}
  </div>
  {!local&&<section className="yu-discovery-external">
   <label className="yu-custom-input">书名或资料链接<input ref={customBookInput} disabled={blocked} maxLength={500}
    value={customBook} placeholder="例如：宋史或 https://…" onChange={event=>{setCustomBook(event.target.value);resetSearch();}}/></label>
  </section>}
  <div className="yu-discovery-mode-row">
   <h2 className="yu-discovery-heading">检索方式</h2>
   <div className="yu-discovery-modes" role="group" aria-label="检索方式">
    {modes.map(([id,label])=><button key={id} type="button" disabled={blocked}
     aria-pressed={active===id} onClick={()=>{if(active!==id){setSavedChoice(null);setSearchError('');setMode(id);}}}>{label}</button>)}
   </div>
  </div>
  {local&&active==='chapter'&&<>
   <StoryChapterPicker key={bookId} bookId={bookId} sources={sources} disabled={blocked} onSelect={selectChapter}/>
   {singleChapter&&<StoryChapterPicker key={localSourceKey(singleChapter)} bookId={bookId} kind="story" sectionId={singleChapter.sectionId}
    label="本章故事卡" onChapterDirectory={setChapterDirectory} sources={chapterStories.map(card=>card.source)}
    disabled={blocked} onSelect={entry=>selectStory(entry,setChapterStories)}/>}
  </>}
  {!local&&active==='chapter'&&<label className="yu-custom-input">卷号、回目或篇名<input disabled={blocked} maxLength={80} value={chapterQuery}
   placeholder="例如：卷316、包拯；也可写卷316 包拯" onChange={event=>{setChapterQuery(event.target.value);resetSearch();}}/></label>}
  {plot&&<label className="yu-custom-input">故事名或情节<input type="search" disabled={blocked} maxLength={local?200:100} value={storyQuery}
   placeholder={local?'例如：道士种梨，或道士当街种出梨树':'例如：包拯断牛舌案，或县官让失主把牛杀了'}
   onChange={event=>{setStoryQuery(event.target.value);resetSearch();}}/></label>}
  {active==='theme'&&<>
   {theme&&themeOptions!=='choose'&&<div className="yu-discovery-summary-row" ref={themeRow}>
    <h2 className="yu-discovery-heading">{themesExpanded?'故事主题':`主题：${theme}`}</h2>
    <StoryFlowAction aria-expanded={themesExpanded} aria-controls={themeListId}
     aria-label={`${themesExpanded?'收起':'更换'}主题：${theme}`} onClick={toggleThemes}>{themesExpanded?'收起':'更换'}</StoryFlowAction>
   </div>}
   <div id={themeListId} ref={themeList} hidden={!themesExpanded}>
    <div className="yu-options" role="group" aria-label="故事主题">
     {availablePresets.map(value=><button key={value} type="button" disabled={blocked||!local&&!customBook.trim()}
      aria-pressed={!showCustom&&preset===value} className={!showCustom&&preset===value?'selected':''}
      onClick={()=>selectPreset(value)}>
      {value}
     </button>)}
     <button type="button" disabled={blocked} aria-pressed={showCustom} className={showCustom?'selected':''}
      onClick={()=>{if(showCustom)return;setShowCustom(true);setThemeOptions('choose');resetSearch();}}>其他</button>
    </div>
    {showCustom&&<label className="yu-custom-input">自定义主题或情节<input disabled={blocked} maxLength={100} value={customTheme}
     placeholder="例如：求雨的故事，或道士当街种出梨树"
     onChange={event=>{setCustomTheme(event.target.value);resetSearch();}}/></label>}
   </div>
  </>}
   {(local&&active!=='chapter'||!local&&savedSearch)&&<div className="yu-discovery-extract">
    {searchAction}
    {searchRunning&&<p role="status">{local?searchProgress:active==='chapter'?'正在核对章节并查找故事…':readLink?'正在读取网页并查找故事…':'正在查找故事…'}</p>}
    {(searchError||!local&&(savedSearch?.error||savedSearchError))&&<p role="alert">{searchError||savedSearch?.error||savedSearchError}</p>}
    {local&&results&&<>
     <StoryChapterPicker key={searchKey} bookId={bookId} kind="story" label="查找结果" resultEntries={results.entries}
      sources={extractedChoices.map(card=>card.source)} disabled={busy} onSelect={entry=>selectStory(entry,setExtractedChoices)}/>
     {results.note&&<p className="yu-discovery-note" role="status">{results.note}</p>}
    </>}
    {!local&&savedPicker}
    {!local&&!savedRunning&&savedSearch?.state==='idle'&&savedBatch&&!savedBatch.stories.length&&<p className="yu-discovery-note" role="status">{savedBatch.note||emptyCandidateNote}</p>}
   </div>}
  {local&&plot&&!extracted&&<StoryChapterPicker key={bookId+':story'} bookId={bookId} kind="story" query={storyQuery} hideFilter
   sources={stories.map(card=>card.source)} disabled={blocked} onSelect={entry=>selectStory(entry,setStories)}/>}
  {local&&savedPicker&&<><h2 className="yu-discovery-heading">已保存的候选</h2>{savedPicker}</>}
  {!selectedSaved&&selectedSources.length>1&&<p className="yu-discovery-note" role="status">将所选内容整理成一篇故事。</p>}
  {local&&<>{submitHint&&<p id={submitHintId} className="yu-discovery-note yu-discovery-submit-hint">{submitHint}</p>}{submitButton}</>}
  </div>
  {!local&&<div className="yu-discovery-next">{submitHint&&<p id={submitHintId} className="yu-discovery-note">{submitHint}</p>}{submitButton}</div>}
  </>}
  {error&&lastSubmission.current===storySource&&<div className="yu-unavailable" role="alert"><strong>任务暂未保存</strong><p>{error}</p></div>}
 </>;
}
