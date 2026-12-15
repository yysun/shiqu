// 共用正式 API、生产调度与媒体；动态生成配置在每项任务入口固定，不重启服务或数据库。
import path from 'node:path';
import {readFile,realpath,stat} from 'node:fs/promises';
import {currentMediaKeys} from './library-upgrade.ts';
import {openDatabase} from './database.ts';
import {LibraryMedia} from './media.ts';
import {localOwnerId} from './config.ts';
import {createReaderProvider} from './generation.ts';
import type {ReaderProvider} from '../lib/reader-provider.ts';
import {createApi} from '../lib/server.ts';
import type {Services} from '../lib/services.ts';
import {LocalBooks} from './local-books.ts';
import {applicationStorySearch} from './local-story-search.ts';
import {withLocalBooks} from './local-generation.ts';
import {ReaderProductionCoordinator,configuredImageWorkers} from './reader-production.ts';
import {currentSnapshot,providerForSnapshot,type ModelSnapshot} from './provider-snapshot.ts';
import type {ProductionOptions,SnapshotService} from './reader-production.ts';
import {providerSignature} from './provider-runtime.ts';
import {providerReady} from './cli-setup.ts';
import {StoryDiscoveryCache} from './story-discovery-cache.ts';
import {ReaderError} from '../lib/reader-model.ts';
import {setTimeout as delay} from 'node:timers/promises';
import {compatibleClassicsVectors} from './classics-paths.ts';
import {desktopLibraryPaths} from './library-directory.ts';
import {fetchImportUrl} from './book-import-fetch.ts';

type Variables=Record<string,string|undefined>;
// 属性读取绑定当前实例，生产 capture 则返回固定代际；退出和错误处理不再访问设置库。
export function liveReaderProvider(initial:Variables,read:()=>Variables,create:(variables:Variables)=>ReaderProvider):ReaderProvider{
 let current=create(initial),signature=providerSignature(initial);
 function snapshot(){
  let variables:Variables;
  try{variables=read();}catch{throw new ReaderError(503,'暂时无法读取生成配置，请重新读取设置后再试。');}
  const nextSignature=providerSignature(variables);
  if(signature!==nextSignature){const next=create(variables);current=next;signature=nextSignature;}
  let ready=false;try{ready=variables.SHIQU_AI_PROVIDER!=='readonly'&&providerReady(variables);}catch{/* 无效启动凭据不能派发新任务。 */}
  return {provider:current,ready};
 }
 return new Proxy(current,{get(_target,property){
  if(property==='capture')return ()=>{const next=snapshot();return next.ready?next.provider:null;};
  if(property==='status'){const next=snapshot();return async()=>{const status=await next.provider.status();return next.ready?status:{...status,configured:false};};}
  const provider=['safeError','discoveryBusy','settleDiscovery'].includes(String(property))?current:snapshot().provider;
  const value=Reflect.get(provider,property);return typeof value==='function'?value.bind(provider):value;
 }});
}

const types:Record<string,string>={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.woff':'font/woff','.woff2':'font/woff2','.ico':'image/x-icon'};
export function createApplication(options:{root:string;dataDirectory:string;classicsSettings?:string;variables?:Variables;providerVariables?:()=>Variables;snapshotVariables?:(snapshot:ModelSnapshot)=>Variables;transport?:typeof fetch;generation?:ReaderProvider;production?:ProductionOptions;commandOnly?:boolean;exportOnly?:boolean}){
 const local=openDatabase(options.dataDirectory,options.root,options.exportOnly);
 // 模型与检索请求共用的停服信号：强停时中止进行中的请求，不等其返回。
 const shutdown=new AbortController(),baseTransport=options.transport||fetch;
 const transport:typeof fetch=(input,init)=>baseTransport(input,{...init,signal:init?.signal?AbortSignal.any([init.signal,shutdown.signal]):shutdown.signal});
 const fetchPage:typeof fetchImportUrl=(url,options)=>fetchImportUrl(url,{...options,signal:options?.signal?AbortSignal.any([options.signal,shutdown.signal]):shutdown.signal});
 const media=new LibraryMedia(path.join(options.dataDirectory,'media'),local.database);
 const vectors=compatibleClassicsVectors(options.root,options.classicsSettings??desktopLibraryPaths({variables:{...process.env,...options.variables}}).settings);
 const storySearch=applicationStorySearch(options.root,options.dataDirectory,()=>localBooks,transport,vectors);
 const localBooks:LocalBooks=new LocalBooks(options.root,storySearch,options.dataDirectory);
 const cache=new StoryDiscoveryCache(media),create=(variables:Variables)=>withLocalBooks(createReaderProvider(variables,media,transport),localBooks,media,cache,storySearch,transport,fetchPage);
 const liveVariables=()=>options.providerVariables?options.providerVariables():options.variables||{};
 const generation=options.generation||(options.providerVariables?liveReaderProvider(options.variables||{},liveVariables,create):create(options.variables||{}));
 const imageWorkers=configuredImageWorkers(options.variables?.SHIQU_IMAGE_WORKERS);
 let retainedLegacyArt:Set<string>|undefined;
 // 模型快照服务只在由设置构造提供方时启用；测试等直接注入的提供方沿用其自身，不按快照重建。
 const textVariables=()=>{const variables=liveVariables();return {...variables,SHIQU_AI_PROVIDER:variables.SHIQU_AI_PROVIDER||'gemini',SHIQU_IMAGE_PROVIDER:''};};
 const textProvider=options.generation?undefined:liveReaderProvider(textVariables(),textVariables,create);
 const snapshots:SnapshotService|undefined=options.generation?undefined:{
  current:()=>{const variables=liveVariables();return variables.SHIQU_AI_PROVIDER==='readonly'?undefined:currentSnapshot(variables);},
  provider:snapshot=>{const result=providerForSnapshot(snapshot,options.snapshotVariables?options.snapshotVariables(snapshot):liveVariables(),media,transport);return result.available?withLocalBooks(result.provider,localBooks,media,cache,storySearch,transport,fetchPage):null;},
 };
 const production=options.exportOnly?undefined:new ReaderProductionCoordinator(local.database,generation,media,{imageWorkers,textProvider,...(snapshots?{snapshots}:{}),...options.production});
 if(!options.providerVariables&&options.variables?.SHIQU_AI_PROVIDER==='readonly'&&options.production?.autoStart!==false)production?.stop();
 let active=0,maintenance=false,draining=false;
 const cancels=new Set<()=>void>();
 function trackWork<T>(work:Promise<T>,cancel?:()=>void){
  active++;
  // 停服等候开始后才登记的流式任务也立即取消，服务不必等它跑完。
  if(cancel){cancels.add(cancel);if(draining)queueMicrotask(cancel);}
  return work.finally(()=>{active--;if(cancel)cancels.delete(cancel);});
 }
 const services:Services={trackWork,db:local.db,database:local.database,media,variables:options.variables||{},ownerId:localOwnerId,localBooks,transport:transport,generation,textGeneration:textProvider,production,commandOnly:options.commandOnly};
 // 已派发的工作保留捕获的提供方，后续任务和快照只从桌面配置读取。
 function enableDesktop(config:Pick<typeof options,'variables'|'providerVariables'|'snapshotVariables'>){
  options.variables=services.variables=config.variables||{};
  options.providerVariables=config.providerVariables;
  options.snapshotVariables=config.snapshotVariables;
  production?.enableDesktop();
 }
 const api=createApi(services),publicDirectory=path.resolve(options.root,'dist/client');
 let closed=false,closing:Promise<void>|undefined;
 function pauseMaintenance(otherWork:()=>boolean){
  if(maintenance)return;
  maintenance=true;
  const resume=production?.suspendDispatch();
  const release=()=>{maintenance=false;resume?.();};
  if(active||production?.activeWork||otherWork()){release();return;}
  return release;
 }
 // 停服等候：停收新请求与新派发，取消可续跑的流式任务，等已接收的请求和已领取的制作任务结束。暂停保持到退出。
 function drainForStop(otherWork:()=>boolean){
  draining=true;
  if(!maintenance){maintenance=true;production?.suspendDispatch();}
  for(const cancel of [...cancels])cancel();
  const idle=()=>!active&&!production?.activeWork&&!otherWork();
  return {idle:idle(),settled:(async()=>{while(!idle())await delay(100);})()};
 }
 // 立即停止：先停止调度，使中止的任务按停服中断处理、下次启动重新执行，再中止进行中的模型请求。
 function interruptWork(){production?.stop();shutdown.abort();}
 function handleApi(work:()=>Promise<Response>){
  if(maintenance||shutdown.signal.aborted)return Promise.resolve(Response.json({error:'正在处理书库维护，请稍候。'},{status:503}));
  return trackWork(work());
 }
 return {services,enableDesktop,pauseMaintenance,drainForStop,interruptWork,handleApi,get generating(){return production?.busy??false;},startGeneration:()=>production?.start(),stopGeneration:()=>production?.stop(),close(){
  if(closed)return closing;
  production?.stop();closed=true;
  if(!production?.busy){void production?.close();local.close();return;}
  return closing=production.close().then(()=>local.close());
 },async handle(request:Request,cli=false){
  const url=new URL(request.url);
  try{
   if(url.pathname==='/api'||url.pathname.startsWith('/api/')){
    const segments=url.pathname.slice(5).split('/').filter(Boolean).map(decodeURIComponent);
    return await handleApi(()=>api(request,segments,cli));
   }
   if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405});
   const pathname=decodeURIComponent(url.pathname);
   if(pathname.split('/').some(segment=>segment.startsWith('.')||segment.includes('\\')))return new Response('Not found',{status:404});
   // Legacy art is served only while a current story uses it. Inventory once on first request so startup
   // never scans the library; an unreadable inventory serves nothing instead of failing the app.
   if(pathname.startsWith('/art/')){
    const key='legacy-art/'+pathname.slice(5);
    if(!retainedLegacyArt)try{retainedLegacyArt=currentMediaKeys(local.sqlite,options.dataDirectory);}catch{retainedLegacyArt=new Set();}
    if(!retainedLegacyArt.has(key))return new Response('Not found',{status:404});
    const object=await media.get(key);if(!object)return new Response('Not found',{status:404});
    return new Response(request.method==='HEAD'?null:object.body,{headers:{'Content-Type':object.contentType,'X-Content-Type-Options':'nosniff','Cache-Control':'no-cache'}});
   }
   const file=path.join(publicDirectory,pathname==='/'||pathname==='/read'?'index.html':pathname);
   let resolved,publicRoot;
   try{publicRoot=await realpath(publicDirectory);resolved=await realpath(file);}catch{return new Response('Not found',{status:404});}
   if(!resolved.startsWith(publicRoot+path.sep)||!(await stat(resolved)).isFile())return new Response('Not found',{status:404});
   const headers=new Headers({'Content-Type':types[path.extname(resolved)]||'application/octet-stream','X-Content-Type-Options':'nosniff','Cache-Control':pathname.startsWith('/assets/')?'public, max-age=31536000, immutable':'no-cache'});
   return new Response(request.method==='HEAD'?null:new Uint8Array(await readFile(resolved)),{headers});
  }catch(error){
   if(error instanceof URIError)return Response.json({error:'无效路径'},{status:400});
   console.error('request_failed',error instanceof Error?error.name:'Unknown');
   return Response.json({error:'服务暂时不可用，请稍后重试。'},{status:500});
  }
 }};
}
