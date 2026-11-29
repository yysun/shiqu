// Hydrate the owner library once, preserve current reading caches, and coordinate reader actions.
'use client';
import {offersProductionAction} from '@/lib/production-lifecycle';
// Coordinate story discovery, resumable generation, and the reading sheets.
// Display-name editing uses a saved session even before a generated story exists.
// 横向阅读使用与发现页主图区相同的原生吸附滚动；结语拖动仍使用独立位移存储。
// 相同的轮询快照保留故事和阅读进度引用，避免重绘。
// 书架未保存分组偏好时默认不分组；已保存的偏好照常沿用。
// 设置页统计在书库首次加载完成前显示占位，避免先显示 0。
// 一个状态所有者、两种组合：手机树（今天的界面）与桌面外壳（≥768×560）读取同一组状态与处理函数；
// 桌面视图由状态标志推导（lib/desktop-view），共享对话框跨档切换保留并重新置顶，草稿经 useRetainedState 保留。
// 返回键：阅读、桌面新建页与阅读侧栏抽屉经 useHistoryStep 登记；设置及子面板共用小屏对话框。
// 从书架或发现打开故事时记下列表滚动位置，返回时恢复（返回书架的按钮仍回到顶部）。
// 心情与“不挑了”打开新建时自动按预设主题查找；新建页书目不显示无法打开的独立检索入口。
// 从书目卡、“不挑了”或已保存任务打开新建时，书单收起为所选书籍；“生成我的故事”和心情沿用默认书籍，书单展开。
// 手机面板不超过两层：修改分镜先关分镜剧本；替换选题期间不渲染故事设置，取消后恢复。
// 桌面宽档（≥1024px）书架：可阅读卡片在右栏阅读，制作中卡片在右栏打开故事设置；地址留在书架。
// 全屏按钮展开为普通阅读（展开或打开原文/分镜列表时登记为步骤，返回收回右栏）；变窄时全屏显示，放宽后恢复右栏与选中项。
// 停留在书架期间卡片顺序冻结，在右栏阅读不会让卡片跳到前面。
// 阅读页顶部的星标控制当前画幅的本书参考图，书签收藏整篇故事。
// 点按画面只切换阅读信息；触摸与拖动只认左右轻扫，滚轮与方向键仍按上下翻页。结语页右滑或在顶部上滚回到最后一幅。
// 滑动或滚动须从已对齐的第一幅开始，向回才可退出阅读；到达第一幅的惯性只翻页。
// 次要操作（重试、重新载入、查看原文、审片提示等）用 StoryFlowAction 文字链接；主操作、对话框确认旁的取消与图标按钮仍是按钮。
// 阅读页顶部第一行显示故事名和书名，第二行显示主题、画风和图像模型。

import {pruneReadingCaches,type LibraryInventory} from '../reading-cache.ts';
import StoryExportControl from './StoryExportControl';
import StoryLandscapeStep,{LandscapePreview,LandscapeStartDialog,landscapeSetList,landscapeSetOptions,storyLandscapeRoute,type LandscapePreviewExport,type PrintPdfFormat} from './StoryLandscapeStep';
import type {LandscapePdfMark,LandscapePrintSetInfo} from '@/lib/reader-production';
import StoryPublicationEditor,{StoryDownloadFormats,StoryDownloads,StoryPublicationDetails,StoryPublicationDefaults} from './StoryPublication';
import {generationImageModelForPage,generationModelNames} from '@/lib/story-publication';
import ProviderSettings,{ProviderRuntimeSummary} from './ProviderSettings';
import type {ProviderSettingsView} from '@/lib/provider-settings';
import {useBookReference} from '../useBookReference';
import {cloneElement, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode} from 'react';
import {ArrowLeft, ArrowRight, Maximize2, Bookmark, BookOpen, Check, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Compass, Download, Feather, Image as ImageIcon, Leaf, List, Moon, Play, Printer, RotateCcw, BookOpenText, Settings2, Sparkles, Star, Settings, X, Loader2, FileText, FileArchive, RefreshCw, Trash2, Search} from 'lucide-react';
import {randomId, request} from './shared';
import type {Story} from '@/lib/content';
import type {GeneratedStory,Selection,SessionView} from '@/lib/reader-model';
import {isImportedBookId,selectionBookTitle,type ReaderBook} from '@/lib/reader-books';
import BookImport from './BookImport';
import {useStoryGeneration} from './useStoryGeneration';
const isGenerated=(s:Story|null):s is GeneratedStory=>!!s&&'generated'in s&&s.generated===true;
import {getArtStyle} from '@/lib/reader-styles';
import {redrawNoteMaxLength} from '@/lib/reader-revision';
import StoryRevisionEditor from './StoryRevisionEditor';
import {useStoryRevision} from './useStoryRevision';
import {defaultProductionPrompt,promptAfterThemeChange} from '@/lib/reader-prompts';
import type {ShelfSession,ShelfStory} from '@/lib/reader-shelf';
import {recentShelfHeroes,mergeReadingProgress,reconcileReadingProgress} from '@/lib/reader-home';
import RecentStories from './RecentStories';
import ReaderShelf from './ReaderShelf';
import {shelfGroupings,type ShelfGrouping} from '@/lib/shelf-browser';
import DeletedStories,{type DeletedStory} from './DeletedStories';
import StorySource from './StorySource';
import StoryTitleEditor from './StoryTitleEditor';
import StoryScript from './StoryScript';
import StorySceneList from './StorySceneList';
import {discoveryThemePresets} from '@/lib/reader-discovery-themes';
import StoryDiscoveryForm,{discoveryThemes} from './StoryDiscoveryForm';
import StoryCardSearch from './StoryCardSearch';
import StoryEmbeddingSettings from './StoryEmbeddingSettings';
import StoryCreationSetup from './StoryCreationSetup';
import StoryReselection from './StoryReselection';
import StoryReviewTools from './StoryReviewTools';
import StoryReviewHistory from './StoryReviewHistory';
import StoryPausedEditing from './StoryPausedEditing';
import Sheet from './StorySheet';
import StorySettingsPanel,{StorySettingsContent,storyWorkflowHeading} from './StorySettingsPanel';
import {narrativeDetailSchema} from '@/lib/reader-frame-recommendation';
import StoryRetry from './StoryRetry';
import StoryGenerationControl from './StoryGenerationControl';
import StoryEndingSurface from './StoryEndingSurface';
import StoryFilmstrip from './StoryFilmstrip';
import {createDragOffset} from './useDragOffset';
import {keepSnapshot,shareRows} from '@/lib/reader-snapshots';
import {newWheelGesture,wheelPageDirection,wheelBackAtStart,wheelBackFromEnding,readerAtStart} from '@/lib/reader-navigation';
import DesktopShell from './DesktopShell';
import DesktopLibrary from './DesktopLibrary';
import DesktopCreate from './DesktopCreate';
import DesktopReader from './DesktopReader';
import {useDesktopLayout,useDrawerForm} from './useDesktopLayout';
import {historySteps,useHistoryStep} from './historySteps';
import {clearRetained} from './useRetainedState';
import {desktopView,activeTopItem,topBarSteps,type DesktopFlags,type ExitStep,type TopItem} from '@/lib/desktop-view';
import './reader.css';
// 宽屏手机规则必须最后加载（同等特异性时覆盖放宽后的手机规则）
import './compact.css';
import StoryFlowAction from './StoryFlowAction';
import {shelfGenerationStatus} from '@/lib/shelf-generation';
import {assertLandscapePdfReady} from '@/lib/reader-pdf';
import {ResponseError} from '@/lib/reader-request';
import {z} from 'zod';

type Book = ReaderBook;
type Progress = {storyId:string; page:number; saved?:number; updatedAt?:string|null};
const exportOptions={
 pdf:{label:'竖版 PDF',description:'每页一幅，逐页阅读',Icon:FileText},
 'pdf-landscape':{label:'横版 PDF',description:'7 × 5 英寸，每页一幅',Icon:Printer},
 'pdf-letter':{label:'Letter 双面 PDF',description:'每面上下两幅',Icon:Printer},
 png:{label:'PNG 图片',description:'全部画幅合成一页',Icon:ImageIcon},
 zip:{label:'ZIP 压缩包',description:'原文、插图和制作提示词',Icon:FileArchive},
};
type ExportFormat=keyof typeof exportOptions;
const readingExports=['pdf','png','zip'] as const;
const printExports=['pdf-landscape','pdf-letter'] as const;
const missingLandscapeSchema=z.object({id:z.string().uuid(),ready:z.number().int().nonnegative(),total:z.number().int().positive(),missingPages:z.array(z.number().int().positive()).min(1)});
type PrintExportError={storyId:string;message:string;missing?:z.infer<typeof missingLandscapeSchema>};
type LandscapeCover={index:number|null;images:readonly string[];mark?:LandscapePdfMark};
type PrintSelection={format:PrintPdfFormat;targetId:string;sourceId:string;story:Story;sets:LandscapePrintSetInfo[];cover:LandscapeCover};
type PrintSource={id:string;story:Story;images:readonly string[];mark?:LandscapePdfMark};
type ExportSource={id:string;story:Story|null;images?:string[];mark?:LandscapePdfMark};
function printExportFailure(storyId:string,error:unknown):PrintExportError{
 const missing=error instanceof ResponseError&&error.status===409?missingLandscapeSchema.safeParse(error.body).data:undefined;
 return {storyId,message:error instanceof Error?error.message:'导出失败，请保持联网后重试。',missing};
}
async function readExportSource(target:Story){
 const {story}:ExportSource=isGenerated(target)?await request('reader/sessions/'+target.id+'/export'):{id:target.id,story:target};
 if(!story?.pages.length)throw Error('当前版本尚未保存分镜。');
 const missing=story.pages.flatMap((page,index)=>page.image?[]:[index+1]);
 if(missing.length)throw Error('当前版本缺少第 '+missing.join('、')+' 幅图片。');
 return {story};
}
async function readPrintExportSource(targetId:string,format:PrintPdfFormat,setId?:string):Promise<PrintSource>{
 const layout=format==='pdf-letter'?'letter':'landscape';
 const query=new URLSearchParams({layout,...(setId?{setId}:{})});
 const {id,story,images,mark}:ExportSource=await request('reader/sessions/'+encodeURIComponent(targetId)+'/export?'+query);
 if(!story)throw Error('当前版本尚未保存分镜。');
 if(setId&&mark?.setId!==setId)throw Error('未能读取所选的横图套图。');
 if(!mark?.draft)assertLandscapePdfReady(story.pages.length,images);
 if(!images||images.length!==story.pages.length)throw Error('横版插图与分镜的幅数不一致。');
 return {id,story,images,mark};
}
function firstAvailableCover(images:readonly string[]){const index=images.findIndex(Boolean);return index<0?null:index;}
const otherBook:Book={id:'other',title:'其他',author:'书名或 URL',era:'自选',genre:'自选',note:'带上你自己的那本书'};
const moods=discoveryThemes;

// Restore preferences before the first render so opening creation immediately cannot save a default book.
function initialReaderSelection():Selection{
 const initial:Selection={bookId:'liaozhai',theme:'原典故事',artStyle:'ink-pencil',productionPrompt:defaultProductionPrompt(),length:'auto',narrativeDetail:'balanced',voice:false};
 try{
  const saved=JSON.parse(localStorage.getItem('yiyu-preferences')||'null');
  const themeInput=saved?.discovery?.mode==='auto'&&['preset','custom'].includes(saved.discovery.themeInput)?saved.discovery.themeInput:undefined;
  if(saved&&typeof saved.bookId==='string')return {...initial,...saved,artStyle:getArtStyle(saved.artStyle).id,productionPrompt:promptAfterThemeChange(typeof saved.productionPrompt==='string'?saved.productionPrompt:'',saved.theme||initial.theme,saved.theme||initial.theme),discovery:{mode:'auto',themeInput},storyTitle:undefined,source:undefined,sourceCard:undefined,discoverySources:undefined,length:'auto',narrativeDetail:narrativeDetailSchema.safeParse(saved.narrativeDetail).success?saved.narrativeDetail:'balanced',voice:false};
 }catch{}
 return initial;
}


export default function Reader(){
 const [progress,setProgress]=useState<Progress[]>([]);
 const startupDeletions=useRef<Promise<LibraryInventory>|null>(null);
 const authoritativeProgress=useRef<Progress[]>([]);
 const [shelfQuery,setShelfQuery]=useState(()=>{try{return localStorage.getItem('shiqu-shelf-query')||'';}catch{return '';}}),[shelfGrouping,setShelfGrouping]=useState<ShelfGrouping>(()=>{
  try{const saved=localStorage.getItem('shiqu-shelf-grouping');return shelfGroupings.find(option=>option.value===saved)?.value||'none';}catch{return 'none';}
 });
 const [shelfRefreshing,setShelfRefreshing]=useState(false);
 const [opening,setOpening]=useState<string|null>(null),openRead=useRef(0);
 const [tab,updateTab]=useState<string>(()=>{
  try{const saved=localStorage.getItem('shiqu-last-tab');return saved==='shelf'||saved==='me'?saved:'discover';}catch{return 'discover';}
 }),[shelfTab,setShelfTab]=useState(()=>{try{return localStorage.getItem('shiqu-shelf-tab')==='saved'?'saved':'recent';}catch{return 'recent';}}),[story,setStory]=useState<Story|null>(null),[page,setPage]=useState(0),[ended,setEnded]=useState(false),[saved,setSaved]=useState(false);
 useEffect(()=>{try{localStorage.setItem('shiqu-last-tab',tab);}catch{}},[tab]);
 const [loading,setLoading]=useState(true),[loadError,setLoadError]=useState(''),[toast,setToast]=useState(''),[source,setSource]=useState(false),[configure,setConfigure]=useState(false),[unavailable,setUnavailable]=useState(''),[settings,setSettings]=useState(false);
 const [semanticIndexBooks,setSemanticIndexBooks]=useState<{id:string;cardCount:number}[]>([]);
 const [importedBooks,setImportedBooks]=useState<{id:string;title:string;author:string;era:string;status:string;sources:number;chapters:number}[]>([]),[importOpen,setImportOpen]=useState(false);
 const [classics,setClassics]=useState<ReaderBook[]|null>(null),[classicsHelp,setClassicsHelp]=useState(false);
 const selectableBooks:Book[]=[...(classics??[]),...importedBooks.filter(book=>book.status==='ready').map(book=>({id:book.id,title:book.title,author:book.author||'用户导入',era:book.era||'自备书',genre:'自备书',note:`${book.chapters} 章 · ${book.sources} 个来源`}))];
 const availableChoices=[...selectableBooks,otherBook];
 const browsingBooks=tab==='discover'||configure;
 useEffect(()=>{
  if(!browsingBooks)return;
  let active=true;
  request('reader/books/semantic-indexes').then(({books})=>{if(active&&Array.isArray(books))setSemanticIndexBooks(books);})
   .catch(()=>{if(active)setSemanticIndexBooks([]);});
  return()=>{active=false;};
 },[browsingBooks]);
 useEffect(()=>{let active=true;request('reader/books/imported').then(({books})=>{if(active&&Array.isArray(books))setImportedBooks(books);}).catch(()=>{});
  request('reader/books/catalog').then(({books})=>{if(active&&Array.isArray(books))setClassics(books);}).catch(()=>{});
  return()=>{active=false;};},[]);
 const [workflowTarget,setWorkflowTarget]=useState<string|null>(null),[workflowError,setWorkflowError]=useState('');
 const [script,setScript]=useState(false);
 const [discoveryTarget,setDiscoveryTarget]=useState<string|null>(null);
 const [reselectTarget,setReselectTarget]=useState<string|null>(null);
 const [imageIssues,setImageIssues]=useState<Record<string,string>>({}),[imageReloads,setImageReloads]=useState<Record<string,number>>({});
 const [reviewHistoryId,setReviewHistoryId]=useState<string|null>(null);
 const [publicationTarget,setPublicationTarget]=useState<Story|null>(null),[publicationDefaultsOpen,setPublicationDefaultsOpen]=useState(false);
 const [presentation,setPresentation]=useState<{id:string;title:string;session?:ExportSource;error?:string}|null>(null);
 const [presentationRead,setPresentationRead]=useState(0);
 const presentationId=presentation?.id;
 useEffect(()=>{
  if(!presentationId)return;
  let active=true;
  request('reader/sessions/'+presentationId+'/export').then((session:ExportSource)=>{
   if(active)setPresentation(item=>item?.id===presentationId?{...item,session,error:undefined}:item);
  }).catch(error=>{
   if(active)setPresentation(item=>item?.id===presentationId?{...item,error:error instanceof Error?error.message:'暂时无法打开作品。'}:item);
  });
  return()=>{active=false;};
 },[presentationId,presentationRead]);
 const [providerAllowed,setProviderAllowed]=useState(false),[providerOpen,setProviderOpen]=useState(0);
 useEffect(()=>{const open=()=>{if(location.hash==='#provider-settings'){setTab('me');setProviderOpen(n=>n+1);}};open();window.addEventListener('hashchange',open);return()=>window.removeEventListener('hashchange',open);},[]);
 const [providerRuntime,setProviderRuntime]=useState<ProviderSettingsView['runtime']|null>(null);
 const [searchOpen,setSearchOpen]=useState(false),[embeddingOpen,setEmbeddingOpen]=useState(false);
 const [sceneList,setSceneList]=useState(false);
 const [redrawPage,setRedrawPage]=useState<number|null>(null);
 const [redrawNote,setRedrawNote]=useState('');
 const [redrawFromFirst,setRedrawFromFirst]=useState(false);
 const [firstImage,setFirstImage]=useState<File>();
 const desktop=useDesktopLayout(),drawerForm=useDrawerForm(),wide=desktop&&!drawerForm;
 // 书架右栏分别保留阅读和制作设置的入口，避免设置载入首幅图片后自动变成阅读。
 const [docked,setDocked]=useState(false),[expanded,setExpanded]=useState(false);
 const [workflowDocked,setWorkflowDocked]=useState(false);
 // 新建表单的 key：选书或心情时递增，让桌面新建页的内联表单按新选择重新初始化
 const [createSeed,setCreateSeed]=useState(0);
 // 从心情或“不挑了”进入新建时，表单按预设主题自动查找。
 const [autoSearch,setAutoSearch]=useState(false);
 // 书籍由用户明确选定（书目卡、“不挑了”或已保存任务）时，新建表单收起书单；沿用默认书籍时保持展开。
 const [bookChosen,setBookChosen]=useState(false);
 const [selection,setSelection]=useState<Selection>(initialReaderSelection),[largeText,setLargeText]=useState(false),[motion,setMotion]=useState('forward'),[creating,setCreating]=useState(false);
 const [deletedIds,setDeletedIds]=useState<string[]>([]),[deleteTarget,setDeleteTarget]=useState<{id:string;title:string}|null>(null),[deleting,setDeleting]=useState(false),[deleteError,setDeleteError]=useState('');
 const [favoriteBusy,setFavoriteBusy]=useState('');
 const [renameTarget,setRenameTarget]=useState<{id:string;title:string}|null>(null);
 const [deletedStories,setDeletedStories]=useState<DeletedStory[]>([]),[recoveryOpen,setRecoveryOpen]=useState(false),[recoveryLoading,setRecoveryLoading]=useState(false),[recoveryError,setRecoveryError]=useState(''),[restoring,setRestoring]=useState(''),[undoTarget,setUndoTarget]=useState<DeletedStory|null>(null);
 const restoreLock=useRef(false),recoveryLoad=useRef(0),pendingRestores=useRef(new Map<string,DeletedStory>());
 const favoriteLock=useRef(false);
 const deleted=useRef(new Set<string>());
 const [exporting,setExporting]=useState<ExportFormat|null>(null),[exportProgress,setExportProgress]=useState(''),[downloadUrl,setDownloadUrl]=useState('');
 const [landscapeCover,setLandscapeCover]=useState<PrintSelection|null>(null);
 const [shelfLandscape,setShelfLandscape]=useState<{id:string;hasSet:boolean}|null>(null);
 const [switchingPrintSet,setSwitchingPrintSet]=useState(false);
 const [printSetError,setPrintSetError]=useState('');
 const [printExportError,setPrintExportError]=useState<PrintExportError|null>(null);
 useEffect(()=>()=>{if(downloadUrl)URL.revokeObjectURL(downloadUrl);},[downloadUrl]);
 const exportLock=useRef(false),reselectLock=useRef(false);
 const [drag]=useState(createDragOffset),setDrag=drag.set,[lastReadId,setLastReadId]=useState('');
 const [metadataVisible,setMetadataVisible]=useState(true);
 const [typedCaption,setTypedCaption]=useState<{key:string;text:string}>({key:'',text:''});
 useEffect(()=>{setMetadataVisible(true);setImageIssues({});setImageReloads({});setRedrawPage(null);},[story?.id]);
 const readerRef=useRef<HTMLElement>(null),endingRef=useRef<HTMLElement>(null);
 // Safari 可能在结语切回画幅后，仍向手势起点的控件补发点击事件。
 const suppressEndingSwipeClick=useRef(false);
 const setCaptionOpacity=useCallback((opacity:number)=>readerRef.current?.style.setProperty('--yu-caption-opacity',String(opacity)),[]);
 const wheelGesture=useRef(newWheelGesture()),backGesture=useRef(newWheelGesture()),endingSwipe=useRef(newWheelGesture());
 function acceptServerProgress(rows:Progress[],fromShelf=false){
  if(fromShelf&&rows.some(row=>deleted.current.has(row.storyId))){
   for(const row of rows)deleted.current.delete(row.storyId);
   setDeletedIds([...deleted.current]);
  }
  authoritativeProgress.current=reconcileReadingProgress(authoritativeProgress.current,rows);
  setProgress(old=>{
   let raw='[]',cached:Progress[]=[];try{raw=localStorage.getItem('yiyu-reading')||'[]';cached=JSON.parse(raw);}catch{}
   // 卡片状态变化但阅读进度相同时，跳过渲染和本地存储写入。
   const retained=reconcileReadingProgress(mergeReadingProgress(old,cached),authoritativeProgress.current);
   const merged=shareRows(old,retained.filter(p=>!deleted.current.has(p.storyId)),p=>p.storyId);
   const text=JSON.stringify(retained);if(text!==raw)try{localStorage.setItem('yiyu-reading',text);}catch{}
   return merged;
  });
 }
 // 从书架直达设置时只打开制作流程，留在书架并保留阅读位置。
 const workflowOrigin=useRef<'reader'|'shelf'|null>(null);
 const gen=useStoryGeneration(page,{onStory:(s,p,b)=>{if(workflowOrigin.current==='shelf'||deleted.current.has(s.id))return;setStory(old=>keepSnapshot(old,s));if(p!==undefined){setPage(p);setSaved(!!b);}},onProgress:acceptServerProgress},!loading&&tab==='shelf'&&!story&&!opening&&!configure&&!favoriteBusy&&!deleting&&!restoring&&!shelfRefreshing);
 // Keep the same panel open when the first image arrives underneath it.
 useEffect(()=>{if(gen.active&&!story&&!configure&&!workflowTarget)setWorkflowTarget(gen.active.id);},[gen.active?.id,story?.id,configure,workflowTarget]);
 function openWorkflow(id:string,dock=false,fromShelf=false){
  cancelOpening();
  workflowOrigin.current=fromShelf?'shelf':!dock&&story?'reader':null;
  setWorkflowDocked(dock);
  if(dock){setDocked(false);setExpanded(false);setSource(false);setSceneList(false);setScript(false);setReviewHistoryId(null);revision.setTab(null);}
  setSettings(false);setWorkflowError('');setWorkflowTarget(id);
  if(fromShelf||story?.id!==id)setStory(null);
  if(gen.active?.id!==id)void gen.resume(id,story?.id===id?page:undefined).catch(error=>setWorkflowError(error instanceof Error?error.message:'制作流程暂时无法打开，请重试。'));
 }
 // 桌面阅读的侧栏不是模态；打开故事设置前先关闭，否则工作区会落到“原文”分区。
 function openStorySettings(next:Story){if(desktop){setSource(false);setSceneList(false);}openWorkflow(next.id);}
 // 设置面板关闭时，丢弃选题设置与标题输入的保留草稿。
 function forgetSetup(){clearRetained('setup:');clearRetained('search:');}
 function closeWorkflow(){
  forgetSetup();workflowOrigin.current=null;setWorkflowTarget(null);setWorkflowDocked(false);setWorkflowError('');
  if(!story){gen.leave();history.replaceState(history.state,'','/');}
 }
 async function retryWorkflow(faultId?:string){
  setWorkflowError('');
  try{await gen.retryStep(faultId);}catch(error){setWorkflowError(error instanceof Error?error.message:'重试暂未成功，请稍后再试。');}
 }
 // The id stays the same when the first image arrives, so a draft written before it survives.
 const historyOwner=story?.id||gen.active?.id;
 useEffect(()=>{setReviewHistoryId(null);},[historyOwner]);
 const revision=useStoryRevision(story?story.id:gen.active&&(!gen.active.intake||gen.active.intake.phase==='confirmed')?gen.active.id:undefined,async(next,changes)=>{await switchVersion(next.id,changes.removedFrames||changes.storySummary?next.page:0);},switchVersion);
 // 仅换图使用单独的修订草稿，保留故事设置里未提交的编辑。
 const redraw=useStoryRevision(story?.id,async next=>{setRedrawPage(null);await switchVersion(next.id,redrawPage??0,false);});
 async function switchVersion(id:string,initialPage=0,showWorkflow=true){
  const previous={story,page,saved,ended,drag:drag.get(),motion,seen:seen.current,session:session.current,workflowTarget};setWorkflowTarget(showWorkflow?id:null);setWorkflowError('');setSettings(false);setSource(false);setScript(false);revision.setTab(null);setStory(null);setPage(initialPage);setEnded(false);setSaved(false);setDrag(0);setMotion('forward');seen.current=new Set();session.current=randomId();gen.leave();
  try{await gen.resume(id,initialPage,false,true);}catch{setPage(previous.page);setSaved(previous.saved);setEnded(previous.ended);setDrag(previous.drag);setMotion(previous.motion);seen.current=previous.seen;session.current=previous.session;setStory(previous.story);setWorkflowTarget(previous.workflowTarget);setWorkflowError('新版暂时无法打开，请重新加载制作流程。');void gen.refreshLibrary().catch(()=>{});notify('这个版本暂时无法打开，已保存的新版可从书架继续。');}
 }
 const [heroStoryId,setHeroStoryId]=useState('');
 const visitor=useRef(''),session=useRef(''),seen=useRef(new Set<number>()),noticeTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const notify=(text:string)=>{setToast(text);if(noticeTimer.current)clearTimeout(noticeTimer.current);noticeTimer.current=setTimeout(()=>setToast(''),4000);};
 const bookReference=useBookReference(story?.id,page,story?.pages[page]?.image,notify);
 function changeShelfQuery(query:string){
  setShelfQuery(query);
  try{localStorage.setItem('shiqu-shelf-query',query);}catch{}
 }
 function changeShelfTab(tab:string){
  setShelfTab(tab);
  try{localStorage.setItem('shiqu-shelf-tab',tab);}catch{}
 }
 function changeShelfGrouping(grouping:ShelfGrouping){
  setShelfGrouping(grouping);
  try{localStorage.setItem('shiqu-shelf-grouping',grouping);}catch{}
 }
 async function refreshShelf(){
  if(shelfRefreshing)return;setShelfRefreshing(true);
  try{
   await gen.refreshLibrary();setLoadError('');
  }catch(error){notify(error instanceof Error?error.message:'书架刷新失败，请重试。');}
  finally{setShelfRefreshing(false);}
 }

 function track(kind:string,s:Story|null=story,index:number|null=null){if(!s||!visitor.current||!session.current)return;request('reader/sessions/'+s.id+'/events','POST',{id:session.current+':'+s.id+':'+kind+(index===null?'':':'+index),visitor:visitor.current,session:session.current,storyId:s.id,kind,page:index,mode:'manual',cohort:'internal'}).catch(()=>{});}
 function remember(s:Story,index:number,isSaved:boolean){if(deleted.current.has(s.id))return;authoritativeProgress.current=reconcileReadingProgress(authoritativeProgress.current,[{storyId:s.id,page:index,saved:isSaved?1:0,updatedAt:new Date().toISOString()}]);setLastReadId(s.id);try{localStorage.setItem('shiqu-last-read',s.id);}catch{}setProgress(pr=>{const rows=[{storyId:s.id,page:index,saved:isSaved?1:0,updatedAt:new Date().toISOString()},...pr.filter(p=>p.storyId!==s.id)];localStorage.setItem('yiyu-reading',JSON.stringify(rows));return rows;});request('reader/sessions/'+s.id+'/progress','POST',{storyId:s.id,page:index,saved:isSaved}).catch(()=>{});}
 function open(target:Pick<Story,'id'>,restart=false,dock=false){
  if(deleted.current.has(target.id))return;
  workflowOrigin.current=null;
  const attempt=++openRead.current;
  if(!story&&!dock)listScroll.current=window.scrollY;
  gen.leave();setOpening(target.id);setStory(null);setWorkflowTarget(null);setWorkflowDocked(false);setDrag(0);
  setConfigure(false);clearRetained('discovery');setUnavailable('');setEnded(false);setMotion('forward');
  seen.current=new Set();session.current=randomId();setDocked(dock);setExpanded(false);
  setSource(false);setSceneList(false);setScript(false);
  void gen.resume(target.id,restart?0:undefined).then(loaded=>{
   if(attempt!==openRead.current)return;
   setOpening(null);
   if(!loaded)return;
   if(dock&&!loaded.story?.pages[0]?.image)setWorkflowDocked(true);
   if(!dock)window.scrollTo(0,0);
  }).catch(error=>{if(attempt===openRead.current){setOpening(null);notify(error.message);}});
 }
 function cancelOpening(){
  openRead.current++;
  if(opening){setOpening(null);gen.leave();}
 }
 function setTab(next:string){cancelOpening();updateTab(next);}
 function home(){cancelOpening();forgetSetup();workflowOrigin.current=null;setWorkflowTarget(null);setWorkflowDocked(false);setWorkflowError('');setDrag(0);gen.leave();setStory(null);setEnded(false);setSource(false);setDocked(false);setExpanded(false);history.replaceState(history.state,'','/');}
 // 右栏阅读：展开为全屏、收回右栏（同时关闭原文与分镜列表）；离开阅读时右栏故事只收回，不关闭
 function expand(){if(!story)return;setExpanded(true);history.replaceState(history.state,'','/read?id='+encodeURIComponent(story.id));}
 function collapse(){setExpanded(false);setSource(false);setSceneList(false);history.replaceState(history.state,'','/');}
 function leaveReader(){
  if(docked&&wide&&!dockedView){collapse();return;}
  if(dockedView&&story)focusShelfCard(story.id);
  home();
 }
 const focusShelfCard=(id:string)=>document.querySelector<HTMLElement>(`[data-story-id="${CSS.escape(id)}"] .yu-shelf-card-details`)?.focus();
 // 返回阅读前所在列表的滚动位置；返回书架的按钮改为回到顶部
 const listScroll=useRef<number|null>(null);
 useLayoutEffect(()=>{if(!story&&!opening&&listScroll.current!==null){const top=listScroll.current;listScroll.current=null;window.scrollTo({top,behavior:'instant'});}},[story,opening]);
 function backToShelf(){listScroll.current=null;setSettings(false);setSource(false);setScript(false);revision.setTab(null);home();setTab('shelf');window.scrollTo({top:0,behavior:'instant'});}
 function turn(delta:number){if(!story||!ended&&page===0&&delta<0)return;if(ended){if(delta<0){setDrag(0);setPage(story.pages.length-1);setEnded(false);setMotion('back');}else if(delta>0)home();return;}if(delta>0&&!story.pages[page]?.image){notify('这一幅还在绘制，稍等一下。');return;}setMotion(delta>0?'forward':'back');if(page+delta>=story.pages.length){setEnded(true);if(seen.current.size===story.pages.length)track('complete');}else setPage(p=>Math.max(0,p+delta));}
 function goToPage(index:number){if(!story)return;setDrag(0);setMotion(index>page?'forward':'back');setEnded(false);setPage(Math.max(0,Math.min(index,story.pages.length-1)));}
 // 原生滚动吸附完成后同步当前幅；结语也是同一条滚动轨道的最后一页。
 function readScrolledPage(index:number){
  if(!story)return;
  if(index<story.pages.length){goToPage(index);return;}
  if(!story.pages.at(-1)?.image){goToPage(story.pages.length-1);notify('这一幅还在绘制，稍等一下。');return;}
  setPage(story.pages.length-1);setEnded(true);
  if(seen.current.size===story.pages.length)track('complete');
 }
 // 桌面新建页从“返回修改书籍”打开时，左侧选书、心情与“不挑了”只改选择，仍修改原任务的条件（与手机表单内选书一致）。
 function choose(chosenBook?:Selection['bookId'],theme:Selection['theme']='原典故事',chosen=chosenBook!==undefined){const bookId=chosenBook??(availableChoices.some(book=>book.id===selection.bookId)?selection.bookId:selectableBooks[0]?.id??'other'),preset=discoveryThemePresets.includes(theme);cancelOpening();clearRetained('discovery');setCreateSeed(seed=>seed+1);setAutoSearch(preset&&bookId!=='other');setBookChosen(chosen);if(!(configure&&discoveryTarget))setDiscoveryTarget(null);setSelection(s=>({...s,bookId,...(importedBooks.find(book=>book.id===bookId)?{customBook:importedBooks.find(book=>book.id===bookId)!.title}:{}),theme,productionPrompt:promptAfterThemeChange(s.productionPrompt,s.theme,theme),discovery:{mode:'auto',themeInput:preset?'preset':undefined},storyTitle:undefined,displayTitle:undefined,source:undefined,sourceCard:undefined,discoverySources:undefined}));setConfigure(true);setUnavailable('');}
 // 关闭新建并丢弃表单草稿；新建面板关闭、顶栏离开与两条提交成功路径共用。
 function closeCreate(){
  setConfigure(false);setDiscoveryTarget(null);clearRetained('discovery');
  if(discoveryTarget&&gen.active?.id===discoveryTarget&&gen.active.intake&&!gen.active.intake.selected)closeWorkflow();
 }
 // 离开故事设置：清除子面板标志（修订草稿保留），再关闭制作流程。
 function leaveWorkspace(){const toShell=workflowOrigin.current!=='reader'&&!!story;setScript(false);setReviewHistoryId(null);setSource(false);revision.setTab(null);setSettings(false);closeWorkflow();if(toShell)home();}
 function exitToShell(steps:ExitStep[]){for(const step of steps){if(step==='closeCreate')closeCreate();else if(step==='leaveWorkspace')leaveWorkspace();else home();}}
 useEffect(()=>{visitor.current=localStorage.getItem('yiyu-visitor')||randomId();localStorage.setItem('yiyu-visitor',visitor.current);try{setLargeText(localStorage.getItem('yiyu-large-text')==='1');}catch{}if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
 const entryId=new URLSearchParams(location.search).get('id'),entryRead=openRead.current;
 let active=true;
 startupDeletions.current??=request('reader/deletions?inventory=1');
 startupDeletions.current.then(async inventory=>{
  const cleaned=await pruneReadingCaches(inventory,localStorage,typeof caches==='undefined'?undefined:caches);
  const {deletions}=cleaned;
  if(!active)return;
  setDeletedStories(deletions);deletions.forEach(item=>deleted.current.add(item.storyId));setDeletedIds([...deleted.current]);
  const local=cleaned.progress;setLastReadId(cleaned.lastReadId);
  const merged=reconcileReadingProgress(local,authoritativeProgress.current).filter(p=>cleaned.ids.has(p.storyId));
  setProgress(old=>reconcileReadingProgress(mergeReadingProgress(old,merged),authoritativeProgress.current).filter(p=>cleaned.ids.has(p.storyId)&&!deleted.current.has(p.storyId)));
  try{localStorage.setItem('yiyu-reading',JSON.stringify(merged));}catch{}
  if(entryId&&entryRead===openRead.current)open({id:entryId});
 }).catch(()=>{if(active)setLoadError('故事暂时没有加载出来，请检查网络后再试。');}).finally(()=>{if(active)setLoading(false);});
 return()=>{active=false;if(noticeTimer.current)clearTimeout(noticeTimer.current);};},[]);
 useEffect(()=>{if(story){if(!session.current)session.current=randomId();track('start',story);}},[story?.id]);
 useEffect(()=>{if(!story||ended||!story.pages[page]?.image)return;seen.current.add(page);track('page',story,page);remember(story,page,saved);const next=story.pages[page+1]?.image;if(next){const img=new Image();img.src=next;}},[story?.id,story?.pages[page]?.image,page,ended]);
 // 手机上原文与分镜列表是模态面板，打开时不翻页；桌面侧栏不是模态，翻页照常，Escape 先关侧栏再返回。
 // 右栏阅读只在书架、宽档且未展开时停靠；打开原文或分镜列表需要侧栏，暂时按全屏显示
 const dockedView=!!story&&docked&&!expanded&&wide&&tab==='shelf'&&(!source||!!workflowTarget)&&!sceneList;
 const dockedWorkflow=!!workflowTarget&&workflowDocked&&wide&&tab==='shelf';
 const dockedSettings=dockedWorkflow;
 // 生成钩子恢复会话后会写入 /read?id=；停靠和书架设置入口都沿用书架地址。
 useEffect(()=>{if((dockedView||dockedSettings||workflowOrigin.current==='shelf')&&(location.pathname!=='/'||location.search))history.replaceState(history.state,'','/');});
 // 停靠时方向键只在焦点位于右栏阅读里时翻页，Escape 把焦点还给卡片
 useEffect(()=>{function key(e:KeyboardEvent){if(!story||(!desktop&&(source||sceneList))||settings||workflowTarget||configure||landscapeCover)return;if(dockedView&&!readerRef.current?.contains(document.activeElement))return;if(e.key==='ArrowRight'||e.key==='ArrowDown'){e.preventDefault();turn(1);}if(e.key==='ArrowLeft'||e.key==='ArrowUp'){e.preventDefault();turn(-1);}if(e.key==='Escape'){if(dockedView)focusShelfCard(story.id);else if(source||sceneList){setSource(false);setSceneList(false);}else leaveReader();}}window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[story,page,ended,source,settings,workflowTarget,configure,sceneList,desktop,wide,dockedView,docked,landscapeCover]);
 useEffect(()=>{
  const reader=readerRef.current;if(!reader||!story||(!desktop&&(source||sceneList))||settings||workflowTarget||configure)return;
  const gesture=wheelGesture.current;
  function wheel(e:WheelEvent){
   if(e.ctrlKey||e.metaKey||!e.deltaX&&!e.deltaY)return; // 保留浏览器缩放与触控板捏合。
   const strip=reader!.querySelector<HTMLElement>('.yu-filmstrip');
   const left=strip?.scrollLeft??Infinity,atStart=!ended&&readerAtStart(page,left);
   const horizontal=Math.abs(e.deltaX)>Math.abs(e.deltaY);
   const input={x:horizontal?e.deltaX:0,y:e.deltaX?0:e.deltaY,mode:e.deltaMode,time:performance.now(),height:reader!.clientHeight};
   const atEnd=!!strip&&left>=strip.scrollWidth-strip.clientWidth-1;
   const endingBack=wheelBackFromEnding(endingSwipe.current,input,ended&&atEnd);
   if(endingBack!=='native'){e.preventDefault();if(endingBack==='previous')turn(-1);return;}
   const leave=wheelBackAtStart(backGesture.current,input,atStart);
   // 横向位移由滚动轨道处理；在边界从第一个事件就阻止浏览器的前进或后退手势。
   if(e.deltaX){
    if(!horizontal)return;
    const atBoundary=strip&&(e.deltaX<0?left<=1:atEnd);
    if(atBoundary)e.preventDefault();
    if(leave)leaveReader();
    return;
   }
   // 结语保留纵向滚动，停在顶部时上滚回到最后一幅。
   if(ended){if(wheelBackAtStart(gesture,input,(endingRef.current?.scrollTop??0)<=1)){e.preventDefault();turn(-1);}return;}
   if(leave){e.preventDefault();leaveReader();return;}
   const direction=wheelPageDirection(gesture,input);
   if(direction){e.preventDefault();turn(direction);}
  }
  reader.addEventListener('wheel',wheel,{passive:false});
  return()=>reader.removeEventListener('wheel',wheel);
 // 停靠与全屏切换会替换阅读区节点，必须把滚轮监听重新绑定到当前节点。
 },[story,page,ended,source,settings,workflowTarget,configure,sceneList,desktop,dockedView]);
 useEffect(()=>{localStorage.setItem('yiyu-preferences',JSON.stringify(selection));},[selection]);
 // 跨档切换：被替换的面板已卸载，新面板稍后才 showModal；在布局效果里记下仍打开的共享对话框，
 // 在被动效果（晚于所有子组件的挂载效果）里按原顺序重新 showModal 并恢复焦点，使它们留在最上层。
 const layoutSeen=useRef(desktop),raised=useRef<{dialog:HTMLDialogElement;focus:HTMLElement|null}[]|null>(null);
 useLayoutEffect(()=>{
  if(layoutSeen.current===desktop)return;layoutSeen.current=desktop;
  raised.current=[...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].map(dialog=>({dialog,focus:dialog.contains(document.activeElement)?document.activeElement as HTMLElement:null}));
 },[desktop]);
 useEffect(()=>{
  const list=raised.current;if(!list)return;raised.current=null;
  // 推迟到下一帧（绘制之前）：开发环境 StrictMode 会在本效果之后重跑新面板的挂载效果，再次 showModal。
  const frame=requestAnimationFrame(()=>{for(const {dialog,focus} of list)if(dialog.isConnected&&dialog.open){dialog.close();dialog.showModal();historySteps.raised(dialog);focus?.focus({preventScroll:true});}});
  return()=>cancelAnimationFrame(frame);
 },[desktop]);
 function bookmark(){if(!story)return;const value=!saved;setSaved(value);remember(story,page,value);if(value)track('save');notify(value?'收好了，下次接着看。':'已移出收藏');}
 async function favoriteFromShelf(id:string,value:boolean){
  if(favoriteLock.current||deleted.current.has(id))return;
  favoriteLock.current=true;setFavoriteBusy(id);
  try{
   const result:Progress=await request('reader/library/'+encodeURIComponent(id)+'/favorite','POST',{saved:value});
   acceptServerProgress([result]);
   notify(value?'已收藏，下次接着看。':'已不再收藏');
  }catch(error){notify(error instanceof Error?error.message:'收藏暂未保存，请重试。');}
  finally{favoriteLock.current=false;setFavoriteBusy('');}
 }


 function openPrintExport(format:PrintPdfFormat,targetId:string,sets:LandscapePrintSetInfo[],{id,story,images,mark}:PrintSource){
  setPrintExportError(error=>error?.storyId===targetId?null:error);
  setPrintSetError('');
  setLandscapeCover({format,targetId,sourceId:id,story,sets,cover:{index:firstAvailableCover(images),images,mark}});
 }
 const exportLandscapePreview:LandscapePreviewExport=(format,storyId,sets,source)=>{
  if(exportLock.current)return false;
  openPrintExport(format,storyId,sets,source);
  return true;
 };
 async function exportStory(format:ExportFormat,output:Story,cover?:LandscapeCover){
  if(exportLock.current)return false;
  exportLock.current=true;setExporting(format);setExportProgress('正在准备 '+exportOptions[format].label);
  const print=format==='pdf-landscape'||format==='pdf-letter';
  try{
   if(print&&!cover){
    if(!isGenerated(output))assertLandscapePdfReady(output.pages.length);
    const sets=await landscapeSetList(output.id);
    const selected=sets.find(set=>set.state==='completed')??sets[0];
    openPrintExport(format,output.id,sets,await readPrintExportSource(output.id,format,selected?.id));
    return true;
   }
   if(format==='zip'){
    const {downloadStoryZip}=await import('@/lib/reader-zip');
    const result=await downloadStoryZip(output,setExportProgress);setDownloadUrl(result.url);
    notify('ZIP 已包含已留存的完整提示词与制作要求，分享前请检查自定义内容。');
   }else if(format==='png'){
    const {downloadStoryPng}=await import('@/lib/reader-png');
    const result=await downloadStoryPng(output,setExportProgress);setDownloadUrl(result.url);
    notify('一页 PNG 已准备好，可再次下载。');
   }else{
    const {downloadStoryPdf}=await import('@/lib/reader-pdf');
    const layout=format==='pdf-letter'?'letter':format==='pdf-landscape'?'landscape':'portrait';
    const result=await downloadStoryPdf(output,setExportProgress,layout,cover?.images,cover?.index,cover?.mark);setDownloadUrl(result.url);
    notify('PDF 已准备好，可再次下载。');
   }
   return true;
  }catch(e){
   if(print&&cover)throw e;
   const message=e instanceof Error?e.message:'导出失败，请保持联网后重试。';
   if(print)setPrintExportError(printExportFailure(output.id,e));
   else notify(message);
   return false;
  }
  finally{exportLock.current=false;setExporting(null);setExportProgress('');}
 }
 async function switchPrintSet(current:PrintSelection,setId:string){
  if(switchingPrintSet||current.cover.mark?.setId===setId)return;
  setSwitchingPrintSet(true);setPrintSetError('');
  try{
   const {id,story,images,mark}=await readPrintExportSource(current.targetId,current.format,setId);
   setLandscapeCover(value=>value===current?{...current,sourceId:id,story,cover:{index:firstAvailableCover(images),images,mark}}:value);
  }catch(error){setPrintSetError(error instanceof Error?error.message:'暂时无法读取这套横图。');}
  finally{setSwitchingPrintSet(false);}
 }
 async function chooseSavedStory(batch:number,index:number){
  if(!discoveryTarget||gen.active?.id!==discoveryTarget||creating)return;
  setCreating(true);setUnavailable('');
  try{
   await gen.setup({action:'choose',batch,index});
   setConfigure(false);setDiscoveryTarget(null);clearRetained('discovery');
  }catch(error){setUnavailable(error instanceof Error?error.message:'暂时无法使用已存故事。');}
  finally{setCreating(false);}
 }
 async function generate(input:Selection){
  if(creating)return;
  setCreating(true);setUnavailable('');
  try{
   if(discoveryTarget){
    if(gen.active?.id!==discoveryTarget)throw Error('当前任务已切换，请重新打开后修改。');
    const updated=await gen.setup({action:'conditions',conditions:{discovery:input.discovery,source:input.source,sourceCard:input.sourceCard,bookId:input.bookId,customBook:input.customBook,theme:input.theme,discoverySources:input.discoverySources,productionPrompt:input.productionPrompt}});
    setSelection(input);
    if(!updated?.intake?.selected){
     if(input.bookId==='other'&&updated?.generationControl==='paused')await gen.control(discoveryTarget,'resume');
     return;
    }
    setConfigure(false);setDiscoveryTarget(null);clearRetained('discovery');return;
   }
   setSelection(input);gen.leave();session.current=randomId();seen.current=new Set();setPage(0);setSaved(false);setStory(null);setEnded(false);const started=await gen.start({...input,length:'auto',narrativeDetail:input.narrativeDetail||'balanced',voice:false},true);
   // 与关闭新建同一次提交打开制作流程，使流程面板沿用新建面板的历史条目
   setWorkflowTarget(started.id);
   if(started.intake&&!started.intake.selected){setDiscoveryTarget(started.id);return;}
   closeCreate();}
  catch(e){setUnavailable(e instanceof Error?e.message:'任务暂未保存，请重试。');}finally{setCreating(false);}
 }

 // 修改分镜：先关闭分镜剧本再打开修改故事（同一次提交，沿用分镜剧本的历史条目），手机上面板不超过两层
 function editScript(page?:number){setScript(false);revision.open('script',page);}
 function openScript(){setScript(true);revision.prepare();}
 function cancelRevision(){if(!revision.busy){setScript(false);revision.discard();}}
 function reselectStory(originId=story&&isGenerated(story)?story.id:gen.active?.id){
  if(!originId||reselectLock.current||creating||revision.busy||gen.setupBusy||gen.controlBusy||gen.active?.superseded)return;
  if(gen.active?.id===originId&&!offersProductionAction(gen.active,'open-reselection'))return;
  reselectLock.current=true;setReselectTarget(originId);
 }
 function finishReselection(next:SessionView,readOnly=false){
  const previousId=story?.id||gen.active?.id,changed=next.id!==previousId;
  reselectLock.current=false;setReselectTarget(null);if(changed||!settings)setWorkflowTarget(next.id);
  if(changed){setStory(null);setPage(0);setSaved(false);setEnded(false);setDrag(0);setMotion('forward');seen.current=new Set();session.current=randomId();setSettings(false);setSource(false);setScript(false);revision.setTab(null);}
  gen.adopt(next,readOnly||!changed,readOnly||!changed?next.page:0);
 }
 async function inspectImage(storyId:string,index:number,image:string,reload=false){
  setImageIssues(old=>({...old,[image]:'正在核对图片…'}));
  try{
   const next=await gen.checkImage(storyId,index,image),fault=next.faults?.find(f=>f.page===index);
   setImageIssues(old=>({...old,[image]:fault?fault.message:'图片文件可读，可重新加载。'}));
   if(!fault&&reload)setImageReloads(old=>({...old,[image]:(old[image]||0)+1}));
  }catch(e){setImageIssues(old=>({...old,[image]:e instanceof Error?e.message:'暂时无法核对图片，请重试。'}));}
 }
 // Memoized frames need stable handlers; the error handler reads the current story through a ref.
 const frameError=useRef((_index:number,_image:string)=>{});
 frameError.current=(index,image)=>{if(story&&isGenerated(story))void inspectImage(story.id,index,image);};
 const onFrameError=useCallback((index:number,image:string)=>frameError.current(index,image),[]);
 const onFrameLoad=useCallback((image:string)=>setImageIssues(old=>{if(!old[image])return old;const next={...old};delete next[image];return next;}),[]);

 async function deleteStory(){
  if(!deleteTarget||deleting)return;const target=deleteTarget;setDeleting(true);setDeleteError('');
  try{
   const result=await request('reader/library/'+encodeURIComponent(target.id),'DELETE');
   const record:DeletedStory={storyId:target.id,title:target.title,deletedAt:result.deletedAt,kind:'generated'};
   setDeletedStories(rows=>[record,...rows.filter(row=>row.storyId!==record.storyId)]);setUndoTarget(record);setRecoveryError('');setToast('');
   deleted.current.add(target.id);setDeletedIds([...deleted.current]);gen.remove(target.id);
   setProgress(old=>{const rows=old.filter(p=>p.storyId!==target.id);try{localStorage.setItem('yiyu-reading',JSON.stringify(rows));}catch{}return rows;});
   if(lastReadId===target.id){setLastReadId('');try{localStorage.removeItem('shiqu-last-read');}catch{}}
   try{const cache=await caches.open('yiyu-offline-v1');await cache.delete('/offline-data/'+target.id);}catch{}
   if(story?.id===target.id||opening===target.id)home();setDeleteTarget(null);
  }catch(e){setDeleteError(e instanceof Error?e.message:'删除失败，请重试。');}finally{setDeleting(false);}
 }
 async function loadDeletedStories(){
  const attempt=++recoveryLoad.current;setRecoveryLoading(true);setRecoveryError('');
  try{
   // A restore may have committed before its snapshot reload failed; keep that recovery retryable.
   for(const target of pendingRestores.current.values())await restoreStory(target);
   if(pendingRestores.current.size)return;
   const rows:DeletedStory[]=await request('reader/deletions');if(attempt===recoveryLoad.current)setDeletedStories(rows);
  }
  catch(error){if(attempt===recoveryLoad.current)setRecoveryError(error instanceof Error?error.message:'已删除的故事暂未加载，请重试。');}
  finally{if(attempt===recoveryLoad.current)setRecoveryLoading(false);}
 }
 async function restoreStory(target:DeletedStory){
  if(restoreLock.current)return;restoreLock.current=true;setRestoring(target.storyId);setRecoveryError('');
  try{
   pendingRestores.current.set(target.storyId,target);
   await request('reader/library/'+encodeURIComponent(target.storyId)+'/restore','POST');
   await gen.refreshLibrary();
   deleted.current.delete(target.storyId);setDeletedIds([...deleted.current]);
   pendingRestores.current.delete(target.storyId);
   setDeletedStories(rows=>rows.filter(row=>row.storyId!==target.storyId));setUndoTarget(old=>old?.storyId===target.storyId?null:old);
   notify('已恢复《'+target.title+'》，可从书架继续。');
  }catch(error){setRecoveryError(error instanceof Error?error.message:'恢复暂未完成，请重试。');}
  finally{restoreLock.current=false;setRestoring('');}
 }
 function askDelete(id:string,title:string){setDeleteError('');setDeleteTarget({id,title});}
 function exportControl(format:ExportFormat,target:Story){
  const {label,description,Icon}=exportOptions[format];
  const busy=exporting===format;
  const print=format==='pdf-landscape'||format==='pdf-letter',Action=print?ChevronRight:Download;
  const content=<><span className="yu-download-icon" aria-hidden="true"><Icon size={17}/></span><span className="yu-download-copy"><strong>{busy?(format==='zip'?'打包中…':'导出中…'):label}</strong><small>{description}</small></span>{busy?<Loader2 size={16} className="spin" aria-hidden="true"/>:<Action size={16} aria-hidden="true"/>}</>;
  if(print)return <button key={target.id+':'+format} type="button" className="yu-download-option" aria-busy={busy} disabled={!!exporting} onClick={()=>void exportStory(format,target)}>{content}</button>;
  return <StoryExportControl key={target.id+':'+format} loadStory={async()=>(await readExportSource(target)).story} format={format} className="yu-download-option" busy={busy} disabled={!!exporting} onExport={async output=>{await exportStory(format,output);}} onEdit={isGenerated(target)?setPublicationTarget:undefined}>{content}</StoryExportControl>;
 }
 function downloadFormats(target:Story,tone?:'dark'){
  const error=printExportError?.storyId===target.id?printExportError:null,missing=error?.missing;
  const portraits=target.pages.filter(page=>page.image).length;
  return <StoryDownloadFormats downloads={readingExports.map(format=>exportControl(format,target))} printDownloads={printExports.map(format=>exportControl(format,target))} revealPrintRecovery={!!missing}
   exportStatus={exportProgress||(portraits<target.pages.length?`已保存竖图 ${portraits} / ${target.pages.length} 幅。`:'')}
   printStatus={missing?<ol className="production-timeline yu-download-recovery" aria-label="打印所需横图">
    <StoryLandscapeStep key={missing.id} storyId={missing.id} savedPages={JSON.stringify(target.pages.map(page=>[page.image,page.prompt]))} exportMissing={missing} tone={tone} onActivityChange={()=>void gen.refreshLibrary().catch(()=>{})}/>
   </ol>:error?<p className="yu-download-error" role="alert">{error.message}</p>:null}/>;
 }
 // Session lists contain only the newest submission; cached artwork must not resurrect older editions.
 const shelfSessionsById=new Map(gen.sessions.map(session=>[session.id,session]));
 const allStories=gen.sessions.flatMap(s=>s.story?[s.story]:[]).filter(s=>!deletedIds.includes(s.id));
 const heroes=recentShelfHeroes(allStories,deletedIds.includes(lastReadId)?'':lastReadId,progress.filter(p=>!deletedIds.includes(p.storyId)));
 const bookName=(s:Pick<Story,'id'|'bookId'>)=>{const saved=gen.active?.id===s.id?gen.active:shelfSessionsById.get(s.id);return (s.bookId==='other'||isImportedBookId(s.bookId)?saved?.selection.customBook:'')||selectionBookTitle({bookId:s.bookId},importedBooks)||s.bookId;};
 const current=story?.pages[page];
 const captionText=current?.caption||'';
 const captionKey=story?`${story.id}:${page}:${captionText}`:'';
 useLayoutEffect(()=>{
  if(!story||ended){setTypedCaption({key:captionKey,text:''});return;}
  const characters=Array.from(captionText);
  if(!characters.length||window.matchMedia('(prefers-reduced-motion: reduce)').matches){setTypedCaption({key:captionKey,text:captionText});return;}
  let visible=0;
  setTypedCaption({key:captionKey,text:''});
  const timer=window.setInterval(()=>{
   visible=Math.min(visible+1,characters.length);
   setTypedCaption({key:captionKey,text:characters.slice(0,visible).join('')});
   if(visible>=characters.length)window.clearInterval(timer);
  },50);
  return()=>window.clearInterval(timer);
 },[story?.id,page,captionText,ended]);
 const visibleCaption=typedCaption.key===captionKey?typedCaption.text:'';
 const activeProgress=mergeReadingProgress(progress,gen.sessions.map(s=>({storyId:s.id,page:s.page,saved:s.saved?1:0,updatedAt:s.lastReadAt||s.createdAt}))).filter(p=>!deletedIds.includes(p.storyId)&&shelfSessionsById.has(p.storyId));
 const readingSession=story&&gen.active?.id===story.id?gen.active:undefined;
 // 空画幅的提示跟随生命周期：暂停、失败或服务不可用时不显示「正在绘制」，并给出与故事设置相同的入口或原因。
 const readingStatus=readingSession?shelfGenerationStatus(readingSession):null;
 const drawingHeld=!!readingStatus&&(readingStatus.group==='生成已暂停'||readingStatus.group==='生成失败');
 const redrawStatus=readingSession?.redrawPage===page+1?shelfGenerationStatus(readingSession).message:null;
 const reviewStatus=readingSession?.generationProgress?.reviewStatus;
 const canCover=!!readingSession&&offersProductionAction(readingSession,'cover',false);
 const canRedraw=isGenerated(story)&&!!readingSession&&offersProductionAction(readingSession,'redraw',readingSession.state==='completed'&&!readingSession.superseded&&(!reviewStatus||reviewStatus==='passed'));
 const workflowSession=workflowTarget?(gen.active?.id===workflowTarget?gen.active:null):settings?readingSession:!story?gen.active:null;
 // 旧任务打开后沿用同一条记录，在选材页接着选。
 const awaitingMaterials=!!workflowSession?.intake&&!workflowSession.intake.selected&&workflowSession.intake.phase!=='confirmed'
  &&!(workflowSession.selection.discovery?.mode==='auto'&&workflowSession.selection.discovery.combine);
 const materialsTask=awaitingMaterials?workflowSession:null;
 useEffect(()=>{
  if(!materialsTask||configure)return;
  clearRetained('discovery');setCreateSeed(seed=>seed+1);setAutoSearch(false);setBookChosen(true);
  setDiscoveryTarget(materialsTask.id);setSelection(materialsTask.selection);setUnavailable('');setConfigure(true);
 },[materialsTask?.id,configure]);
 const scriptStory=story||gen.active?.story||null;
 const revisionSession=readingSession||(!story?gen.active:null);
 const revisionResuming=!!revisionSession&&revisionSession.state!=='completed'&&!!revisionSession.generationControl&&revisionSession.generationControl!=='active';
 // 会话离开选题阶段后，其设置与标题输入草稿不再需要。
 useEffect(()=>{if(workflowSession&&(!workflowSession.intake||workflowSession.intake.phase==='confirmed')){clearRetained('setup:'+workflowSession.id);clearRetained('search:'+workflowSession.id);}},[workflowSession?.id,workflowSession?.intake?.phase]);

 const panelStory=workflowSession?.story||story;
 const workflowContent=(awaitingMaterials?null:workflowSession?<>
   {workflowSession.intake&&workflowSession.intake.phase!=='confirmed'?<StoryCreationSetup
    session={workflowSession} book={bookName({id:workflowSession.id,bookId:workflowSession.selection.bookId})} busy={gen.setupBusy} onAction={gen.setup}
    retainKey={'setup:'+workflowSession.id}
    onReselect={()=>reselectStory(workflowSession.id)}
    onBackToDiscovery={()=>{clearRetained('discovery');forgetSetup();setAutoSearch(false);setBookChosen(true);setDiscoveryTarget(workflowSession.id);setSelection(workflowSession.selection);setUnavailable('');setConfigure(true);}}
    progress={{busy:gen.busy,controlBusy:!!gen.controlBusy,onControl:gen.control,error:workflowError||gen.error,onRetry:retryWorkflow,onBack:backToShelf,hideBack:true,showSummary:false,onLandscapeExport:exportLandscapePreview}}
   />:<StoryPausedEditing pausedEditing={revisionResuming}
    session={workflowSession} busy={gen.busy} controlBusy={!!gen.controlBusy||creating||revision.busy} onControl={gen.control} error={workflowError||gen.error} onRetry={retryWorkflow} onBack={backToShelf} hideBack showSummary={false}
    onLandscapeActivityChange={()=>void gen.refreshLibrary().catch(()=>{})} onLandscapeExport={exportLandscapePreview}
    navigation={{source:{onClick:()=>setSource(true),disabled:!workflowSession.generationProgress?.sourceReady},reselect:{label:'替换选题',onClick:()=>void reselectStory(),disabled:creating||revision.busy||!!gen.controlBusy||!offersProductionAction(workflowSession,'open-reselection'),title:'替换当前选题，书架保留一张卡片，旧结果保留历史'},reselecting:creating}}
    onAcceptance={()=>revision.open('acceptance')} onHistory={()=>setReviewHistoryId(workflowSession.id)} onEditStyle={()=>revision.open('style')}
    timeline={{
     links:{source:[{label:'制作要求',disabled:!offersProductionAction(workflowSession,'edit-revision'),onClick:()=>revision.open('requirements')},{label:'验收要求',disabled:!offersProductionAction(workflowSession,'edit-revision'),onClick:()=>revision.open('acceptance')}]},
     actions:{count:{label:'修改叙事详略',disabled:!offersProductionAction(workflowSession,'edit-revision'),onClick:()=>revision.open('count')},...(workflowSession.story?{plan:{label:workflowSession.generationProgress?.phase==='plan'?'查看已有分镜':'查看分镜',onClick:openScript}}:{})}
    }}
    editor={revision} onReselect={()=>void reselectStory()}
    reviewTools={<StoryReviewTools onReplan={()=>revision.open('requirements')} session={workflowSession} busy={gen.busy||!!gen.controlBusy||revision.busy} error={gen.controlError} onEdit={page=>editScript(page)} onAutoEdit={revision.sessionId===workflowSession.id?revision.autoSaveSuggestion:undefined} onRetry={()=>void retryWorkflow(workflowSession.faults?.find(f=>f.stage==='review'&&!f.retryReview)?.id)} onDrawAnyway={(faultId,ending)=>void gen.drawAnyway(workflowSession.id,faultId,ending)}/>}
   />}
  </>:<div role="status">{workflowError?<><p role="alert">{workflowError}</p><StoryFlowAction onClick={()=>openWorkflow(workflowTarget!,workflowDocked,workflowOrigin.current==='shelf')}>重新加载制作流程</StoryFlowAction></>:<p>正在打开制作流程…</p>}</div>);

 const panelOpen=!awaitingMaterials&&!!(workflowTarget||(!story&&gen.active)||(settings&&story));
 // 故事设置及其子面板在所有宽度共用小屏布局；书架右栏始终保留在子面板下面。
 const settingsDialogOpen=panelOpen&&!configure&&!reselectTarget&&!dockedSettings;
 const pendingStories=gen.sessions.filter(s=>!deletedIds.includes(s.id)&&!s.story?.cover);
 const latestShelf=activeProgress.flatMap(p=>{const s=shelfSessionsById.get(p.storyId)?.story;return s?.cover?[s]:[];});
 // 宽档停留在书架期间冻结卡片顺序（书库加载完成后取快照，之后新出现的故事排在最前），离开书架后恢复按最近阅读排序
 const shelfOrder=useRef<Map<string,number>|null>(null);
 if(!(wide&&tab==='shelf'))shelfOrder.current=null;
 else if(!shelfOrder.current&&!loading&&!gen.libraryLoading)shelfOrder.current=new Map(latestShelf.map((item,index)=>[item.id,index]));
 const frozen=shelfOrder.current,shelf=frozen?[...latestShelf].sort((a,b)=>(frozen.get(a.id)??-1)-(frozen.get(b.id)??-1)):latestShelf;

 const shelfCount=shelf.length+pendingStories.length;
 const libraryLoading=loading||gen.libraryLoading;
 const progressById=new Map(activeProgress.map(p=>[p.storyId,p]));
 const favoriteCount=shelf.filter(s=>progressById.get(s.id)?.saved).length+pendingStories.filter(s=>progressById.get(s.id)?.saved??s.saved).length;

 // 共享片段：手机树与桌面外壳渲染同一份标记。
 const settingsProps={
  story:panelStory,session:workflowSession,busy:gen.setupBusy||revision.busy||creating,disabled:creating,onBack:backToShelf,
  onRename:workflowSession||isGenerated(panelStory)?(id:string,title:string)=>setRenameTarget({id,title}):undefined,
  workflow:workflowSession||workflowTarget?workflowContent:undefined,
 };
 const discoverLead=<><section className="yu-intro"><div><p className="yu-kicker">把片刻，留给一个好故事</p><h1>今天，想遇见<br/>什么<span>故事</span>？</h1></div><span className="yu-stamp">古意<br/>新生</span></section>
 <RecentStories key={heroes.map(h=>h.story.id).join('|')} items={heroes} loading={libraryLoading} bookName={bookName} onOpen={open} activeStoryId={heroStoryId} onActiveStoryChange={setHeroStoryId}/>
 <button className="yu-new-story-link" onClick={()=>choose()}><Sparkles size={16}/><span>生成我的故事</span><ArrowRight size={16}/></button></>;
 // 新建页的表单已含按章节/按故事/按主题，书目不再显示独立检索入口（新建页无法显示该面板）。
 const bookGrid=(searchLink:boolean)=><section className="yu-section"><div className="yu-section-title"><h2>从一本书开始</h2>{searchLink&&selectableBooks.length>0&&<StoryFlowAction onClick={()=>{setSearchOpen(true);setTab('discover');}}><Search size={14}/>查章节、找故事</StoryFlowAction>}</div>
 {classics?.length===0&&<div className="yu-inline-status"><p>古典书库尚未安装。</p><StoryFlowAction onClick={()=>setClassicsHelp(true)}>安装古典书库</StoryFlowAction><StoryFlowAction onClick={()=>setImportOpen(true)}>导入自备书</StoryFlowAction></div>}
 <div className="yu-books">{(classics?.length===0?selectableBooks:availableChoices).map((b,i)=>{
  const indexed=semanticIndexBooks.find(book=>book.id===b.id);
  const indexLabel=indexed?'yu-book-index-'+b.id:undefined;
  return <button key={b.id} onClick={()=>choose(b.id)} aria-label={'选择'+b.title} aria-describedby={indexLabel}>
   <span className={'yu-book-cover book-'+(i%3)}>
    <span className="yu-book-border"/><small>{b.era} · {b.author}</small><strong className={b.title.length>5?'yu-book-title-long':undefined}>{b.title}</strong><i>{b.genre}</i>
    <span className="yu-book-ornament">{i===0?<Moon size={44} strokeWidth={.7}/>:i===1?<Leaf size={52} strokeWidth={.7}/>:<Feather size={48} strokeWidth={.7}/>}</span>
    {indexed&&<span id={indexLabel} className="yu-book-index-label" title="支持语义检索">{indexed.cardCount.toLocaleString('zh-CN')}故事</span>}
   </span>
   <strong>{b.title}</strong><small>{b.note}</small>
  </button>;
 })}</div></section>;
 const discoverBooks=bookGrid(true);
 const discoverMoods=selectableBooks.length>0&&<section className="yu-section yu-theme-section"><div className="yu-section-title"><h2>或者，跟着心情走</h2><Sparkles size={17}/></div><div className="yu-moods">{moods.map((m,i)=><button key={m} className={selection.theme===m?'selected':''} onClick={()=>{choose(undefined,m,false);}}>{i===0&&<Sparkles size={13}/>} {m}</button>)}</div></section>;
 const discoverSurprise=selectableBooks.length>0&&<button className="yu-surprise" onClick={()=>{const b=selectableBooks[Math.floor(Math.random()*selectableBooks.length)];choose(b.id,moods[Math.floor(Math.random()*(moods.length-1))]);}}><span><Feather size={24}/></span><div><strong>不挑了，给我一个故事</strong><small>让偶然替你翻开第一页</small></div><ArrowRight size={19}/></button>;
 const discoverNote=<div className="yu-generation-note"><Sparkles size={13}/><p>故事、画面与文字，由 AI 为这一次阅读生成。</p></div>;
 const discoverStatus=loading?<p className="yu-inline-status" role="status">正在打开书页…</p>:loadError?<div className="yu-inline-status" role="alert">{loadError}<StoryFlowAction onClick={()=>location.reload()}>重新加载</StoryFlowAction></div>:null;
 const discoverBrowse=<>{discoverBooks}
 {discoverMoods}
 {discoverSurprise}
 {discoverNote}
 {discoverStatus}</>;
 const shelfView=<ReaderShelf onControl={gen.control} onStorySettings={id=>openWorkflow(id,wide,true)} onPresentation={(id,title)=>setPresentation({id,title})} onLandscape={(id,hasSet)=>setShelfLandscape({id,hasSet})} onLandscapeControl={(id,command)=>{
  void request(storyLandscapeRoute(id),'POST',command).then(()=>gen.refreshLibrary()).catch(error=>notify(error instanceof Error?error.message:'横图状态暂未更新，请重试。'));
 }} controlBusy={gen.controlBusy} stories={shelf} pending={pendingStories} sessions={gen.sessions} progress={activeProgress} refreshing={shelfRefreshing||gen.libraryRefreshing} onRefresh={()=>{void refreshShelf();}} loading={loading||gen.libraryLoading} error={loadError||gen.libraryError} tab={shelfTab} onTab={changeShelfTab} query={shelfQuery} onQuery={changeShelfQuery} grouping={shelfGrouping} onGrouping={changeShelfGrouping} bookName={bookName} onOpen={open} onResume={session=>openWorkflow(session.id)} onRetry={(session,faultId)=>{if(session.intake&&!session.intake.selected){openWorkflow(session.id);return;}cancelOpening();setWorkflowTarget(session.id);setWorkflowError('');setStory(null);gen.retrySession(session.id,faultId).catch(e=>setWorkflowError(e.message));}} onDelete={askDelete} onFavorite={favoriteFromShelf} favoriteBusy={favoriteBusy} onCreate={()=>choose()} onDiscover={()=>setTab('discover')}/>;
 const profileView=<section className="yu-profile" aria-label="设置">
  <section className="yu-profile-group" aria-labelledby="profile-overview"><h2 id="profile-overview">故事概览</h2>
  <div className="yu-profile-stats" aria-busy={libraryLoading}>{[[shelfCount,'书架故事'],[favoriteCount,'已收藏'],[deletedStories.length,'已删除']].map(([count,label])=><div key={label}><strong>{libraryLoading?<span className="yu-profile-stat-loading" aria-label="正在统计">—</span>:count}</strong><span>{label}</span></div>)}</div>
  </section>
  <section className="yu-profile-group" aria-labelledby="profile-stories"><h2 id="profile-stories">作品管理</h2><div className="yu-preferences">
   <button onClick={()=>setPublicationDefaultsOpen(true)}><Feather size={20}/>署名与转载<ChevronRight size={18}/></button>
   <button onClick={()=>{setRecoveryOpen(true);void loadDeletedStories();}}><Trash2 size={20}/>已删除的故事<ChevronRight size={18}/></button>
  </div></section>
  <section className="yu-profile-group" aria-labelledby="profile-preferences"><h2 id="profile-preferences">偏好与服务</h2><div className="yu-preferences">
   <button onClick={()=>setSettings(true)}><BookOpenText size={20}/>阅读偏好<ChevronRight size={18}/></button>
   <button type="button" onClick={()=>setEmbeddingOpen(true)}><Search size={20}/>嵌入模型与故事卡索引<ChevronRight size={18}/></button>
   {providerAllowed&&<button type="button" onClick={()=>setProviderOpen(n=>n+1)}><Settings2 size={20}/>生成服务与模型<ChevronRight size={18}/></button>}
  </div></section>
  <ProviderRuntimeSummary runtime={providerRuntime}/>
 </section>;
 // 停靠在书架右栏时阅读是书架主区里的一节（section，不带 data-main），其余时候是页面主区
 const readerEnding=story&&<StoryEndingSurface surfaceRef={endingRef} readerRef={readerRef} onSwipeBack={()=>{suppressEndingSwipeClick.current=true;turn(-1);}} onDrag={setDrag} drag={drag}><div className="yu-ending-mark"><Leaf size={32} strokeWidth={1.3}/></div><p className="yu-kicker">故事到这里，余味留给你</p><h1>{story.reflection}</h1>{!!story.summary.trim()&&<section className="yu-ending-summary" aria-label="故事梗概"><h2>故事梗概</h2><p>{story.summary}</p></section>}<div className="yu-end-line"/><p>有些故事的最后一页，<br/>其实在你的生活里。</p><button className="yu-primary" onClick={()=>open(story,true)}><RotateCcw size={18}/>从头再看<ArrowRight size={19}/></button><div className="yu-ending-navigation"><button onClick={()=>turn(-1)}><ChevronLeft size={17}/>返回上一幅</button><button onClick={()=>{listScroll.current=null;home();setTab('shelf');window.scrollTo({top:0,behavior:'instant'});}}><BookOpen size={16}/>书架</button><button onClick={()=>{home();choose();}}><Sparkles size={16}/>开启下一篇</button></div><section className="yu-ending-downloads" aria-label="下载故事"><h2>把故事带走</h2>{downloadFormats(story,'dark')}</section><StoryPublicationDetails story={story}/><p className="yu-end-source"><StoryFlowAction tone="dark" onClick={()=>setSource(true)}>读一读原文<ChevronRight size={13}/></StoryFlowAction></p></StoryEndingSurface>;
 const ReaderTag=dockedView?'section':'main';
 const readerBook=story?bookName(story):'';
 const referenceTitle=bookReference.busy?'正在保存参考图…'
  :bookReference.selected?'取消本书参考图'
  :bookReference.replacing?'设为本书参考图（替换已有参考图）':'设为本书参考图（每本书仅一幅）';
 const readerMeta=story?[
  {key:'theme',text:story.theme},
  {key:'style',text:(isGenerated(story)&&story.artStyleLabel)||'未记录画风'},
  {key:'model',text:isGenerated(story)?generationModelNames(story.generationModels,'image').join('、')||'未记录模型':''},
 ]:[];
 const readerMain=story&&<ReaderTag className={'yu-reader'+(!metadataVisible&&!ended?' yu-metadata-hidden':'')} ref={readerRef} onPointerDownCapture={()=>{suppressEndingSwipeClick.current=false;}}
  onClickCapture={event=>{
   if(suppressEndingSwipeClick.current&&event.detail){suppressEndingSwipeClick.current=false;event.preventDefault();event.stopPropagation();}
  }} aria-label={'阅读'+story.title} data-main={dockedView?undefined:''}>
 <StoryFilmstrip key={story.id} pages={story.pages} page={ended?story.pages.length:page} ending={readerEnding} reloads={imageReloads} onImageError={onFrameError} onImageLoad={onFrameLoad} onPageChange={readScrolledPage} onCaptionOpacity={setCaptionOpacity} onSwipeBack={leaveReader} onToggleMetadata={()=>setMetadataVisible(visible=>!visible)}/>
 {ended&&<div className="yu-scene-shade"/>}
 {!ended&&!current?.image&&<div className="yu-drawing" role="status"><div className="yu-drawing-orbit"><Feather size={35} strokeWidth={1}/></div><span>{gen.error||drawingHeld?'画笔暂停了一下':redrawStatus||'这一幅，正在展开'}</span><small>{gen.error||(drawingHeld?readingStatus!.detail:redrawStatus?'已保存的分镜和其他画幅已保留':gen.active?.stage)||'正在为你绘制画面'}</small>{gen.error&&gen.active?<StoryRetry session={gen.active} busy={gen.busy} onRetry={gen.retryStep}/>:drawingHeld&&readingSession&&(readingStatus!.group==='生成失败'?<StoryRetry session={readingSession} busy={gen.busy} onRetry={gen.retryStep} display="actions" link/>:<StoryGenerationControl session={readingSession} busy={!!gen.controlBusy} onControl={gen.control} link/>)}</div>}
 <header className="yu-reader-top">
  <div className="yu-progress" aria-label={`第${page+1}幅，共${story.pages.length}幅`}>{story.pages.map((_,i)=><span key={i} className={i<=page?'read':''}/>)}</div>
  <div className="yu-reader-heading">
   {dockedView?<button className="yu-glass" onClick={expand} aria-label="全屏阅读" title="全屏阅读"><Maximize2 size={19}/></button>:<button className="yu-glass" onClick={leaveReader} aria-label={docked?'返回书架':'返回发现'}><ArrowLeft size={21}/></button>}
   <div className="yu-reader-title"><strong>{story.title}</strong>{readerBook&&<span>{readerBook}</span>}</div>
   {!ended&&current?.image&&<button type="button" className="yu-glass yu-reference-star" aria-label="本书参考图" title={referenceTitle}
    aria-pressed={bookReference.selected} aria-busy={bookReference.busy} disabled={bookReference.disabled||bookReference.busy} onClick={bookReference.toggle}>
    <Star size={20} fill={bookReference.selected?'currentColor':'none'}/>
   </button>}
   <button className="yu-glass" onClick={bookmark} aria-label={saved?'取消收藏':'收藏故事'}><Bookmark size={20} fill={saved?'currentColor':'none'}/></button>
   <button className="yu-glass" onClick={()=>openStorySettings(story)} aria-label="故事设置"><Settings2 size={19}/></button>
   <p className="yu-reader-meta">{readerMeta.filter(item=>item.text).map(item=><span key={item.key}>{item.text}</span>)}</p>
  </div>
  {!!readingSession?.reviewIssues?.length&&!settings&&<p className="yu-reader-review-notice">审片还有 {readingSession.reviewIssues.length} 处问题，已停止绘图。<StoryFlowAction onClick={()=>openWorkflow(story.id)}>查看并处理</StoryFlowAction></p>}
 </header>
 {!ended&&<>
 <div className={'yu-scene-caption '+(largeText?'large':'')} key={'caption-'+page}><div className="yu-scene-number"><span>{String(page+1).padStart(2,'0')}</span><i/><span>{String(story.pages.length).padStart(2,'0')}</span>{isGenerated(story)&&gen.busy&&<span className="yu-scene-generation" role="status"><Loader2 size={12} className="spin"/>{gen.active?.stage||'正在生成'}</span>}</div><p aria-label={captionText}>{visibleCaption}</p>{current?.image&&(gen.error||imageIssues[current.image]||!!readingSession?.faults?.length)&&<div className="yu-reader-error">{gen.error||imageIssues[current.image]}{isGenerated(story)&&imageIssues[current.image]&&<StoryFlowAction tone="dark" onClick={()=>void inspectImage(story.id,page,current.image,true)}>重新检查图片</StoryFlowAction>}{readingSession&&<StoryRetry session={readingSession} busy={gen.busy} onRetry={gen.retryStep}/>}</div>}</div>
 <footer className="yu-reader-bottom"><button className="yu-source-button" onClick={()=>setSource(true)} aria-label="原文" title="原文"><BookOpen size={17}/><span>原文</span></button><button className="yu-glass" onClick={()=>setSceneList(true)} aria-label="分镜列表" title="分镜列表"><List size={20}/></button>
  {canRedraw&&<button type="button" className="yu-glass yu-redraw-button" onClick={()=>{redraw.discard();setRedrawNote('');setRedrawFromFirst(false);setFirstImage(undefined);setRedrawPage(page);void redraw.load();}} aria-label="重新生图" title="重新生图">
   <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M10 20H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3.5M3 16l4.5-4.5 4 4"/>
    <circle cx="8.5" cy="8" r="1"/>
    <path d="M21 15a4.5 4.5 0 1 0 .6 4.5M21 11.5V15h-3.5"/>
   </svg>
  </button>}
  <div className="yu-arrows" role="group" aria-label="翻页"><button className="yu-glass" disabled={page===0} onClick={()=>goToPage(0)} aria-label="第一页" title="第一页"><ChevronsLeft size={22}/></button><button className="yu-glass" disabled={page===0} onClick={()=>turn(-1)} aria-label="上一页" title="上一页"><ChevronLeft size={22}/></button><button className="yu-next" onClick={()=>turn(1)} aria-label={page===story.pages.length-1?'读完，回味':'下一页'} title={page===story.pages.length-1?'读完，回味':'下一页'}><ChevronRight size={23}/></button><button className="yu-glass" disabled={page===story.pages.length-1} onClick={()=>goToPage(story.pages.length-1)} aria-label="最后一页" title="最后一页"><ChevronsRight size={22}/></button></div></footer>
 </>}
 </ReaderTag>;

 // 手机树：今天的界面与其专属面板。
 // 重开的选材任务继续使用服务器已保存的批次和候选编号。
 const savedMaterials=materialsTask?.id===discoveryTarget?materialsTask:null;
 const discoveryForm=<StoryDiscoveryForm key={createSeed} retainKey="discovery" autoSearch={autoSearch} bookChosen={bookChosen} selection={selection} books={availableChoices}
  semanticIndexBooks={semanticIndexBooks} busy={creating} error={unavailable}
  savedIntake={savedMaterials?.intake} savedSelection={savedMaterials?.selection}
  savedSearchPaused={!!savedMaterials?.generationControl&&savedMaterials.generationControl!=='active'}
  savedSearchControlBusy={!!savedMaterials&&gen.controlBusy===savedMaterials.id}
  onSavedSearchControl={savedMaterials?action=>gen.control(savedMaterials.id,action):undefined}
  onBookChange={bookId=>setSelection(old=>({...old,bookId,storyTitle:undefined,source:undefined,sourceCard:undefined,discoverySources:undefined}))}
  onSubmit={generate} onImportBook={()=>{setConfigure(false);setImportOpen(true);}} onSavedChoice={savedMaterials?chooseSavedStory:undefined}/>;
 const configureSheet=configure&&<Sheet title="这一篇，想怎样读？" busy={creating} onClose={closeCreate}>{discoveryForm}</Sheet>;
 const sourceSheet=source&&(story||gen.active)&&<Sheet title="故事从哪里来" onClose={()=>setSource(false)}>{story?<><StorySource key={story.id} story={story} book={bookName(story)}/><StoryPublicationDetails story={story}/></>:<StorySource key={gen.active!.id} sessionId={gen.active!.id} book={bookName({id:gen.active!.id,bookId:gen.active!.selection.bookId})}/>}</Sheet>;
 const sceneSheet=sceneList&&story&&<Sheet title="分镜列表" onClose={()=>setSceneList(false)}><StorySceneList story={story} page={page} onSelect={index=>{goToPage(index);setSceneList(false);}}/></Sheet>;
 const storySheets=<>
 {reviewHistoryId&&<Sheet title="审核记录" onClose={()=>setReviewHistoryId(null)}><StoryReviewHistory key={reviewHistoryId} sessionId={reviewHistoryId}/></Sheet>}
 {(!desktop||panelOpen)&&sourceSheet}
 {script&&scriptStory&&<Sheet title="分镜剧本" busy={revision.busy} onClose={cancelRevision}><StoryScript key={scriptStory.id} story={scriptStory} editor={isGenerated(scriptStory)&&scriptStory.id===revision.sessionId&&!revisionSession?.superseded?revision:undefined} onEdit={editScript} onCancel={()=>{if(!revision.busy)revision.reset();}}/></Sheet>}
 {revision.tab&&<Sheet title={revision.tab==='review'?'修改审核意见':'修改故事'} busy={revision.busy} onClose={cancelRevision}><StoryRevisionEditor editor={revision} reviewIssues={revisionSession?.reviewIssues} onCancel={cancelRevision}/></Sheet>}
 </>;
 const embeddingSheet=embeddingOpen&&<Sheet title="嵌入模型与故事卡索引" onClose={()=>setEmbeddingOpen(false)}><StoryEmbeddingSettings/></Sheet>;
 const importSheet=importOpen&&<Sheet title="导入自备书" onClose={()=>setImportOpen(false)}><BookImport onClose={()=>setImportOpen(false)} onComplete={id=>{setImportOpen(false);request('reader/books/imported').then(({books})=>{if(Array.isArray(books))setImportedBooks(books);}).catch(()=>{}).finally(()=>choose(id));}}/></Sheet>;
 const openingStory=opening&&<p className="yu-inline-status" role="status">正在打开故事…</p>;
 const phoneTree=<>
 {story?readerMain:<>
 <header className="yu-header"><button className="yu-logo" onClick={()=>{setSearchOpen(false);setTab('discover');}} aria-label="拾趣，返回发现"><span><Feather size={22}/></span><strong>拾趣</strong><i/></button><span className="yu-header-note">片刻入戏，久久回味</span><button className="yu-avatar" onClick={()=>{setSearchOpen(false);setTab('me');}} aria-label="设置"><Settings size={19}/></button></header>
 <main className="yu-home" data-main="">
 {searchOpen?<StoryCardSearch books={availableChoices} onClose={()=>setSearchOpen(false)}/>:<>{openingStory}{tab==='discover'?<>{discoverLead}{discoverBrowse}</>:tab==='shelf'?shelfView:profileView}</>}
 </main>
 <nav className="yu-tabbar" aria-label="主导航">{[{id:'discover',title:'发现',Icon:Compass},{id:'shelf',title:'书架',Icon:BookOpen},{id:'me',title:'设置',Icon:Settings}].map(({id,title,Icon})=><button key={id} className={tab===id?'active':''} aria-current={tab===id?'page':undefined} onClick={()=>{setSearchOpen(false);setTab(id);window.scrollTo({top:0,behavior:'instant'});}}><Icon size={22} strokeWidth={tab===id?2:1.6}/><span>{title}</span>{tab===id&&<i/>}</button>)}</nav>
 </>}
 {configureSheet}
 {sceneSheet}
 </>;

 // 桌面只组合新建、阅读与标签页；故事设置及编辑、分镜、审核、原文始终使用共享对话框。
 const flags:DesktopFlags={configure,panelOpen,revisionTab:revision.tab,script,reviewHistoryId,source,sceneList,story:!!story,docked:dockedView,dockedWorkflow,tab};
 const view=desktopView({...flags,panelOpen:false,revisionTab:null,script:false,reviewHistoryId:null,source:panelOpen?false:source,docked:dockedView||dockedWorkflow});
 function navigate(target:TopItem){
  const steps=topBarSteps(flags,target);if(!steps)return;
  exitToShell(steps);
  if(target==='create')choose();else{setTab(target);window.scrollTo({top:0,behavior:'instant'});}
 }
 // 桌面书架：宽档可阅读卡片打开右栏阅读，制作中卡片打开同栏故事设置；窄档沿用整页入口。
 const openDocked=(target:ShelfStory,restart=false)=>{if(!restart&&(opening===target.id||dockedView&&!workflowTarget&&story?.id===target.id))return;open(target,restart,true);};
 const librarySettings=dockedSettings&&!awaitingMaterials&&<section className="yu-library-settings" aria-label={storyWorkflowHeading(workflowSession)}><header><h2>{storyWorkflowHeading(workflowSession)}</h2><button type="button" className="yu-icon" aria-label="关闭故事设置" disabled={settingsProps.busy} onClick={backToShelf}><X size={20}/></button></header>{StorySettingsContent(settingsProps)}</section>;
 const sideContent=librarySettings||(dockedView?readerMain:docked?openingStory:null);
 const desktopLibrary=wide?cloneElement(shelfView,{
  selectedId:workflowDocked?workflowTarget:docked?(opening||story?.id):null,
  onSelect:(id:string|null)=>{const target=id&&shelf.find(item=>item.id===id);if(target)openDocked(target);},
  onOpen:openDocked,onResume:(session:ShelfSession)=>openWorkflow(session.id,true),onCreate:()=>navigate('create'),
  productionDock:{active:!sideContent,show:backToShelf,layout:(grid:ReactNode,productions:ReactNode)=><DesktopLibrary shelf={grid} reader={sideContent} productions={productions}/>},
 }):<DesktopLibrary shelf={shelfView}/>;
 const tabContent=tab==='shelf'?desktopLibrary:tab==='me'?profileView:<div className="yu-discover">{searchOpen?<StoryCardSearch books={availableChoices} onClose={()=>setSearchOpen(false)}/>:<><div className="yu-discover-lead">{discoverLead}</div><div className="yu-discover-browse">{discoverBrowse}</div></>}</div>;
 // 桌面新建页：选择在左（或上），内联表单在右（或下），与手机面板共用表单组件与属性。
 const createPage=view.kind==='create'&&<main className="yu-home yu-desktop-main" data-main=""><DesktopCreate
  choices={<>{bookGrid(false)}{discoverMoods}{discoverSurprise}</>}
  form={discoveryForm}/></main>;
 // 桌面阅读：舞台加可选侧栏（分镜列表或原文）；侧栏里选分镜只翻页，不关闭侧栏。
 const readerPanel=view.kind!=='reader'||!story?null:view.panel==='scenes'?<StorySceneList story={story} page={page} onSelect={goToPage}/>:view.panel==='source'?<><StorySource key={story.id} story={story} book={bookName(story)}/><StoryPublicationDetails story={story}/></>:null;
 const desktopReader=view.kind==='reader'&&<DesktopReader stage={readerMain} panel={readerPanel} title={view.panel==='scenes'?'分镜列表':'故事从哪里来'} onClose={()=>{setSource(false);setSceneList(false);}}/>;
 const desktopTree=<DesktopShell active={activeTopItem(view)} hidden={view.kind==='reader'} onNavigate={navigate}>
  {view.kind==='create'?createPage:view.kind==='reader'?desktopReader:<main className="yu-home yu-desktop-main" data-main="">{(!docked||!wide||tab!=='shelf')&&openingStory}{tabContent}</main>}
</DesktopShell>;
 const reading=desktop?view.kind==='reader':!!story;
 // 返回键的非对话框步骤（阅读 0、新建页 1、抽屉 2）；设置和子面板由 Sheet 管理。
 useHistoryStep(!!story&&!dockedView&&!dockedSettings||!!opening&&!docked,0,leaveReader);
 // 变窄时只同步阅读地址，保留停靠来源与手动全屏状态，放宽后由布局恢复右栏。
 useEffect(()=>{if(!wide&&docked&&view.kind==='reader'&&story)history.replaceState(history.state,'','/read?id='+encodeURIComponent(story.id));},[wide,docked,view.kind,story?.id]);
 useHistoryStep(desktop&&view.kind==='create',1,closeCreate,()=>!!document.querySelector('.yu-create-form [data-dirty="true"]'));
 useHistoryStep(desktop&&drawerForm&&view.kind==='reader'&&!!view.panel,2,()=>{setSource(false);setSceneList(false);});

 return <div className={'yu-world'+(reading?' yu-reading-world':'')+(desktop?' yu-desktop':'')} data-layout={desktop?'shell':'phone'}><div className={'yu-app'+(reading?' yu-immersive':'')}>
 <ProviderSettings onRuntime={setProviderRuntime} onAvailability={setProviderAllowed} openRequest={providerOpen} showEntry={false} showPrompt={!story}/>
 {desktop?desktopTree:phoneTree}
 {settingsDialogOpen&&<StorySettingsPanel {...settingsProps} onClose={()=>{setSettings(false);closeWorkflow();}}/>}
 {embeddingSheet}
 {importSheet}
 {classicsHelp&&<Sheet title="安装古典书库" onClose={()=>setClassicsHelp(false)}><p>桌面版在控制台选择「安装古典书库」。CLI 可运行下方命令，安装后重启拾趣服务。</p><p><code>npx @apprun/shiqu books install --books-dir &lt;目录&gt;</code></p><a className="story-flow-link" href="https://github.com/yysun/shiqu/releases" target="_blank" rel="noopener noreferrer">查看发布页</a></Sheet>}
 {storySheets}
 {story&&redrawPage!==null&&<Sheet title={firstImage?"替换首幅":"重新生图"} busy={redraw.busy} onClose={()=>setRedrawPage(null)}>
  <p className="yu-sheet-intro">{firstImage?'确认后保存所选图片为首幅竖图。':`确认后立即重绘第 ${redrawPage+1} 幅竖图。`}{(!firstImage||redrawFromFirst)&&'重绘可能消耗额度。'}</p>
  {(!firstImage||redrawFromFirst)&&<div className="yu-redraw-models"><p>原图像模型：{isGenerated(story)?generationImageModelForPage(story.generationModels,redrawPage)||'未记录':'未记录'}</p><p>本次将使用的图像模型：{providerRuntime?.models.image.trim()||(providerRuntime?'未配置':'正在读取…')}</p></div>}
  {redraw.loading&&<p role="status">正在载入制作内容…</p>}
  {redraw.error&&<p role="alert">{redraw.error}</p>}
  {redrawPage===0&&canCover&&<label className="yu-revision-field">选择图片替换首幅（选填）<input type="file" accept="image/png,image/jpeg,image/webp" disabled={redraw.busy} onChange={event=>setFirstImage(event.target.files?.[0])}/></label>}
  {!firstImage&&<label className="yu-revision-field">重绘说明（选填）<textarea rows={3} maxLength={redrawNoteMaxLength} value={redrawNote} disabled={redraw.busy} onChange={event=>setRedrawNote(event.target.value)} placeholder="例如，把背景光线调暗，保留主体的位置"/></label>}
  {redrawPage===0&&story.pages.length>1&&<label><input type="checkbox" checked={redrawFromFirst} disabled={redraw.busy} onChange={event=>setRedrawFromFirst(event.target.checked)}/> 同时按新首幅重绘其余 {story.pages.length-1} 幅</label>}
  <div className="yu-revision-buttons">
   {!redraw.loading&&!redraw.base?<StoryFlowAction onClick={()=>void redraw.load()}>重新载入</StoryFlowAction>:<button type="button" className="yu-primary" disabled={!redraw.base||redraw.loading||redraw.busy} onClick={()=>{
    const frame=redrawPage+1,note=firstImage?'':redrawNote.trim();
    const redrawPages=redrawPage===0&&redrawFromFirst?story.pages.map((_,index)=>index+1):[frame];
    void redraw.submit({redrawPages,...(note?{redrawNotes:{[frame]:note}}:{})},true,firstImage);
   }}>{redraw.busy?'正在提交…':firstImage?'确认替换首幅':'确认重新生图'}</button>}
   <button type="button" disabled={redraw.busy} onClick={()=>setRedrawPage(null)}>取消</button>
  </div>
 </Sheet>}
 {reselectTarget&&<StoryReselection key={reselectTarget} parentId={reselectTarget} books={availableChoices} semanticIndexBooks={semanticIndexBooks} onSubmitted={next=>finishReselection(next)} onCancelled={(next,error)=>{if(next)finishReselection(next,true);else{reselectLock.current=false;setReselectTarget(null);backToShelf();void gen.refreshLibrary().catch(()=>{});if(error)notify(error);}}}/>}
 {recoveryOpen&&<Sheet title="已删除的故事" onClose={()=>{if(!restoring)setRecoveryOpen(false);}}><DeletedStories items={deletedStories} loading={recoveryLoading} error={recoveryError} busy={restoring} onRestore={item=>void restoreStory(item)} onRetry={()=>void loadDeletedStories()}/></Sheet>}
 {undoTarget&&!recoveryOpen&&<div className="yu-undo-notice" role="status"><div><span>已删除《{undoTarget.title}》</span>{recoveryError&&<small role="alert">{recoveryError}</small>}</div><button type="button" disabled={!!restoring} onClick={()=>void restoreStory(undoTarget)}><RotateCcw size={17}/>{restoring?'恢复中…':'撤销删除'}</button><button type="button" className="yu-undo-dismiss" aria-label="关闭撤销提示" disabled={!!restoring} onClick={()=>setUndoTarget(null)}><X size={18}/></button></div>}
 {deleteTarget&&<Sheet title="删除这篇故事？" onClose={()=>{if(!deleting)setDeleteTarget(null);}}><div className="yu-delete-confirm"><h3>{deleteTarget.title}</h3><p>将从首页、书架和收藏中移除。故事文件和阅读进度会保留，可撤销删除，也可在「设置 → 已删除的故事」中恢复。</p>{deleteError&&<p role="alert">{deleteError}</p>}<div><button className="yu-delete-cancel" disabled={deleting} onClick={()=>setDeleteTarget(null)}>保留故事</button><button className="yu-delete-submit" disabled={deleting} onClick={deleteStory}>{deleting?'正在删除…':'删除故事'}</button></div></div></Sheet>}
 {gen.controlError&&<div className="yu-toast" role="alert">{gen.controlError}</div>}
 {settings&&!story&&!workflowTarget&&!gen.active&&<Sheet title="舒服地读" onClose={()=>setSettings(false)}><div className="yu-setting-row"><div><strong>大一点的文字</strong><p>让画面上的旁白更容易读</p></div><button className={'yu-switch '+(largeText?'on':'')} role="switch" aria-checked={largeText} aria-label="大一点的文字" onClick={()=>{setLargeText(!largeText);localStorage.setItem('yiyu-large-text',largeText?'0':'1');}}><i/></button></div></Sheet>}
 {publicationDefaultsOpen&&<StoryPublicationDefaults onClose={()=>setPublicationDefaultsOpen(false)} onSaved={()=>notify('默认说明已保存，导出时会实时补全单篇未填写的内容。')}/>}
 {presentation&&<Sheet title="作品导出" onClose={()=>{setPresentation(null);setPrintExportError(null);}}>
  <p className="yu-publication-work">{presentation.session?.story?.title||presentation.title}</p>
  {presentation.error?<div role="alert"><p>{presentation.error}</p><StoryFlowAction onClick={()=>{setPresentation({...presentation,error:undefined});setPresentationRead(value=>value+1);}}>重试打开</StoryFlowAction></div>
   :presentation.session?.story?<StoryDownloads story={presentation.session.story} exporting={!!exporting} onPublicationEdit={()=>setPublicationTarget(presentation.session!.story)}>
    {downloadFormats(presentation.session.story)}
   </StoryDownloads>
   :<p role="status">{presentation.session?'当前版本尚未保存分镜。':'正在打开作品…'}</p>}
 </Sheet>}
 {publicationTarget&&<StoryPublicationEditor key={publicationTarget.id} story={publicationTarget} onClose={()=>setPublicationTarget(null)} onSave={async(value,expected)=>{
  const session=await gen.savePublication(publicationTarget.id,value,expected);
  setPresentation(item=>item?.session?.id===session.id?{...item,session}:item);
  notify('署名与转载说明已保存。');
 }}/>}
 {shelfLandscape&&(shelfLandscape.hasSet?<LandscapePreview key={shelfLandscape.id} storyId={shelfLandscape.id} onClose={()=>setShelfLandscape(null)} onExport={exportLandscapePreview}/>:
  <LandscapeStartDialog key={shelfLandscape.id} storyId={shelfLandscape.id} onClose={()=>setShelfLandscape(null)} onStarted={()=>{
   setShelfLandscape(null);void gen.refreshLibrary().catch(()=>{});
  }}/>)}
 {landscapeCover&&<Sheet title={'导出'+exportOptions[landscapeCover.format].label} busy={exporting===landscapeCover.format} onClose={()=>setLandscapeCover(null)}>
  <div className="yu-export-confirmation">
   <p className="yu-publication-work">{landscapeCover.story.title}</p>
   {landscapeCover.format==='pdf-letter'&&<p>打印时选 Letter 纵向、实际大小（100%）、每张一页、双面长边翻转。</p>}
   {landscapeCover.sets.length>0&&<label className="yu-revision-field">横图套图
    <select value={landscapeCover.cover.mark?.setId??''} disabled={switchingPrintSet||!!exporting} onChange={event=>void switchPrintSet(landscapeCover,event.target.value)}>
     {landscapeSetOptions(landscapeCover.sets).map(({id,label})=><option key={id} value={id}>{label}</option>)}
    </select>
   </label>}
   {landscapeCover.cover.mark?.draft&&<p>试印稿保留缺图画幅的位置、配文和页码。</p>}
   {landscapeCover.cover.index===null?<p>封面将使用故事标题。</p>:<fieldset className="yu-cover-options" aria-label="封面画幅" disabled={switchingPrintSet}>
    {landscapeCover.cover.images.map((image,index)=>image&&<label key={index}>
     <img src={image} alt="" loading="lazy" decoding="async"/>
     <span><input type="radio" name="landscape-pdf-cover" checked={landscapeCover.cover.index===index} onChange={()=>setLandscapeCover({...landscapeCover,cover:{...landscapeCover.cover,index}})}/>第 {index+1} 幅</span>
    </label>)}
   </fieldset>}
   {switchingPrintSet&&<p role="status">正在读取横图套图…</p>}
   {exportProgress&&<p role="status">{exportProgress}</p>}
   {printSetError&&<p role="alert">{printSetError}</p>}
   <div className="yu-export-confirmation-actions">
    <StoryExportControl key={landscapeCover.cover.mark?.setId??landscapeCover.story.id} loadStory={async()=>{
     const latest=await readPrintExportSource(landscapeCover.targetId,landscapeCover.format,landscapeCover.cover.mark?.setId).catch(error=>{
      const failure=printExportFailure(landscapeCover.targetId,error);
      if(!failure.missing)throw error;
      setPrintExportError(failure);setLandscapeCover(null);return null;
     });
     if(!latest)return null;
     if(latest.id!==landscapeCover.sourceId||latest.story.id!==landscapeCover.story.id||
      JSON.stringify(landscapeCover.cover.images)!==JSON.stringify(latest.images)||JSON.stringify(landscapeCover.cover.mark)!==JSON.stringify(latest.mark)){
      const index=landscapeCover.cover.index;
      const {mark,images}=latest;
      setLandscapeCover({...landscapeCover,sourceId:latest.id,story:latest.story,
       cover:{index:index!==null&&images[index]?index:firstAvailableCover(images),images,mark},
       sets:landscapeCover.sets.map(set=>set.id===mark?.setId?{...set,total:images.length,ready:images.filter(Boolean).length,
        matchesSavedPages:mark.revision===undefined,state:mark.draft?(set.state==='completed'?'partial':set.state):'completed'}:set)});
      throw Error('这套横图的打印内容已更新，请核对后再次导出。');
     }
     return latest.story;
    }} format="pdf" className="yu-primary" busy={exporting===landscapeCover.format} disabled={!!exporting||switchingPrintSet} onEdit={target=>{
     setPublicationTarget({...target,id:landscapeCover.sourceId});setLandscapeCover(null);
    }} onExport={async output=>{
     if(await exportStory(landscapeCover.format,output,landscapeCover.cover))setLandscapeCover(null);
    }}>{landscapeCover.cover.mark?.draft?'导出试印稿':'导出'+exportOptions[landscapeCover.format].label}</StoryExportControl>
    <button type="button" className="yu-revision-open" disabled={!!exporting} onClick={()=>setLandscapeCover(null)}>取消</button>
   </div>
  </div>
 </Sheet>}
 {renameTarget&&<StoryTitleEditor key={renameTarget.id} title={renameTarget.title} onClose={()=>setRenameTarget(null)} onSave={async title=>{
  await gen.renameTitle(renameTarget.id,title);
  notify('故事名已保存。');
 }}/>}
 {toast&&<div className="yu-toast" role="status"><Check size={16}/>{toast}</div>}
 </div></div>;
}
