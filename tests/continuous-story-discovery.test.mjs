// Exercise the real browser observation loop and queued discovery with isolated SQLite and fake inference.
import test from 'node:test';
import assert from 'node:assert/strict';
import {productionFixture,until,selection,turn} from './fixtures/production.mjs';
import {observeStoryGeneration} from '../lib/reader-production-client.ts';
import {createReaderProvider} from '../server/generation.ts';
import {withLocalBooks} from '../server/local-generation.ts';
import {saveStoryOriginal} from '../lib/reader-source-storage.ts';
const candidate=title=>({stories:[{title,description:'来自原书的完整故事。'}],note:''});
const create=async f=>{const saved=await f.json('sessions','POST',{requestId:crypto.randomUUID(),intake:true,selection:{...selection,storyTitle:undefined,length:'auto',narrativeDetail:'balanced'}});await f.startDiscovery(saved.id);return saved.id;};
const choose=async(f,id,generation)=>(f.json(`sessions/${id}/setup`,'POST',{requestId:crypto.randomUUID(),generation:generation??(await f.read(id)).intake.generation,action:'choose',batch:0,index:0}));
test('Codex, Gemini and OpenAI custom-book adapters request usable citations and keep up to five stories',async()=>{
 const stories=Array.from({length:6},(_,index)=>({title:`第 ${index+1} 篇`,description:'独立故事。',sourceLabel:`《测试古籍》卷${index+1}`,artRecommendation:{artStyle:'ink-pencil',reason:'符合故事。'}}));
 for(const name of ['codex','gemini','openai']){
  let payload,schema;
  const runner={status:async()=>({configured:true}),run:async job=>{payload=JSON.parse(job.prompt);schema=job.schema;return {text:JSON.stringify({stories,note:''}),model:'fake'};}};
  const transport=async(_url,options)=>{
   const body=JSON.parse(options.body);payload=JSON.parse(name==='openai'?body.input[0].content:body.contents[0].parts[0].text);
   schema=name==='openai'?body.text.format.schema:body.generationConfig.responseFormat.text.schema;
   return Response.json(name==='openai'?{status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({stories,note:''})}]}]}:{candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({stories,note:''})}]}}]});
  };
  const adapter=createReaderProvider({SHIQU_AI_PROVIDER:name,GEMINI_API_KEY:'test-only',OPENAI_API_KEY:'test-only'}, {},transport,runner);
  const provider=withLocalBooks(adapter,{book:async()=>null},{});
  for(const maxStories of [1,5]){
   const result=await provider.suggestions({...selection,bookId:'other',customBook:'测试古籍'},[],undefined,{maxStories,signal:new AbortController().signal,onProgress:()=>{}});
   assert.equal(payload.maxStories,maxStories,name);
   assert.ok(schema.properties.stories.items.required.includes('sourceLabel'),name);
   assert.deepEqual(result.stories,stories.slice(0,maxStories),name);
  }
  await provider.suggestions({...selection,bookId:'other',customBook:'测试古籍',theme:'县官让失主杀牛',discovery:{mode:'auto',plot:true,themeInput:'custom'}},[]);
  assert.equal(payload.theme,'匹配这则故事情节：县官让失主杀牛',name);
 }
});

test('chapter discovery and preparation use only the selected chapter, including an Other title known to the built-in library',async t=>{
 const f=await productionFixture(t),calls=[],lookups=[];
 const story='包拯断牛舌案',passage='有人割牛舌，牛主告到天长县。包拯让牛主归去宰牛，并问告发者为什么割牛舌。那人服罪。',monkey='那座山上有块仙石，仙石迸裂，生出一只石猴。石猴后来同群猴探入水帘洞。';
 const wiki=async(url,{signal})=>{
  signal.throwIfAborted();
  const params=new URL(url).searchParams,page=params.get('page');lookups.push(page);
  if(params.get('action')==='query')return Response.json({query:{search:[]}});
  if(page==='宋史/卷316')return Response.json({parse:{title:page,revid:316,text:`<h2>包拯</h2><p>${passage}</p><h2>吴奎</h2><p>吴奎在另一节有自己的任官事迹，不能混入本节。</p>`}});
  if(page==='西遊記/第001回')return Response.json({parse:{title:page,revid:1,text:`<p>${monkey}</p>`}});
  return Response.json({error:{code:'missingtitle'}});
 };
 const generator=f.generation.generator.bind(f.generation);
 const wrapped=withLocalBooks({...f.generation,generator:()=>({...generator(),original:(selected,hint,id)=>saveStoryOriginal(f.media,selected,hint,id,wiki)}),
  suggestions:async(selected,excluded,chapter)=>{
   assert.ok(chapter);calls.push({selected,excluded,chapter});
   const title=selected.customBook==='宋史'?story:'石猴出世';
   const source={sectionId:'chapter',edition:chapter.edition,firstUnit:'p1',lastUnit:'p1'};
   return {stories:[{title,description:'本节可独立改编的完整事件。',source,sourceLabel:'《别书》别卷'},
    {title:'越界的段落',description:'其尾段没有出现在本次输入。',source:{...source,lastUnit:'p99'}}],note:''};
  }},f.app.services.localBooks,f.media,undefined,undefined,wiki);
 f.generation.suggestions=wrapped.suggestions;f.generation.generator=wrapped.generator;
 const newSearch=async(customBook,chapter)=>{
  const created=await f.json('sessions','POST',{requestId:crypto.randomUUID(),intake:true,
   selection:{...selection,bookId:'other',customBook,storyTitle:undefined,theme:'原典故事',discovery:{mode:'auto',chapter}}});
  await f.demand(created.id);await until(async()=>(await f.read(created.id)).intake.search.state==='idle');
  return f.read(created.id);
 };
 const first=await newSearch('宋史','卷316 包拯');
 assert.deepEqual(first.selection.discovery,{mode:'auto',chapter:'卷316 包拯'});
 const [accepted]=first.intake.batches[0].stories;
 assert.equal(first.intake.batches[0].stories.length,1);assert.match(accepted.sourceFingerprint,/^[a-f0-9]{64}$/u);
 assert.equal(accepted.title,story);assert.equal(accepted.sourceLabel,'《宋史》卷316#包拯');assert.equal(accepted.source,undefined);
 assert.match(calls[0].chapter.text,/牛舌/u);assert.doesNotMatch(calls[0].chapter.text,/吴奎/u);
 await choose(f,first.id);await until(async()=>(await f.read(first.id)).intake.phase==='confirming');
 assert.equal(f.control.recommendations.at(-1).verifiedOriginal.text,passage);
 assert.equal(lookups.filter(page=>page==='宋史/卷316').length,2);

 const alias=await newSearch('西游记','第一回');
 assert.equal(alias.intake.batches[0].stories[0].title,'石猴出世');
 await choose(f,alias.id);await until(async()=>(await f.read(alias.id)).intake.phase==='confirming');
 assert.equal(f.control.recommendations.at(-1).verifiedOriginal.text,monkey);

 const missing=await newSearch('宋史','卷317 包拯');
 assert.deepEqual(missing.intake.batches[0].stories,[]);assert.match(missing.intake.batches[0].note,/未核对/u);
 assert.equal(calls.length,2);
});

test('one public-link field supports chapter, plot and theme before using the same source in preparation',async t=>{
 const f=await productionFixture(t),inputs=[],pages=[];
 const link='https://example.org/original',url='https://example.org/book/1',rain='乡人听说山上无雨，约定先去察看水井，再回村报告所见，并安排寻找新水源。',departure='另一章说明旅人返乡后发生的事，与山里寻水的故事没有关系。';
 let resolved=url;
 const html=`<h1>乡间记事</h1><h2>第一章 问雨</h2><p>${rain}</p><h2>第二章</h2><p>${departure}</p>`;
 const fetchPage=async(page,{signal})=>{
  signal?.throwIfAborted();assert.equal(page,link);pages.push(page);
  return {url:resolved,contentType:'text/html',bytes:new TextEncoder().encode(html),fetchedAt:'2026-12-01T00:00:00.000Z'};
 };
 const wrapped=withLocalBooks({...f.generation,suggestions:async(selected,exclude,scope)=>{
  inputs.push({selected,exclude,scope});
  return {stories:[{title:'山里问雨',description:'乡人商量寻找新的水源。',...(scope?{source:{edition:scope.edition,sectionId:'chapter',firstUnit:'p1',lastUnit:'p1'}}:{sourceLabel:'旧来源'})}],note:''};
 }},f.app.services.localBooks,f.media,undefined,undefined,async()=>assert.fail('link must use the public page reader'),fetchPage);
 f.generation.suggestions=wrapped.suggestions;f.generation.generator=wrapped.generator;
 const open=async(theme,discovery)=>{
  const {id}=await f.json('sessions','POST',{requestId:crypto.randomUUID(),intake:true,selection:{...selection,bookId:'other',customBook:link,theme,discovery}});
  await f.demand(id);await until(async()=>(await f.read(id)).intake.search.state==='idle');return f.read(id);
 };
 const chapter=await open('原典故事',{mode:'auto',readLink:true,chapter:'第一章'});
 assert.equal(chapter.intake.batches[0].stories[0].sourceLabel,'第一章 问雨');
 assert.doesNotMatch(inputs[0].scope.text,/旅人返乡/u);
 await choose(f,chapter.id);await until(async()=>(await f.read(chapter.id)).intake.phase==='confirming');
 assert.equal(f.control.recommendations.at(-1).verifiedOriginal.url,url);
 assert.equal(f.control.recommendations.at(-1).verifiedOriginal.text,rain);
 await open('村里去问是否有雨',{mode:'auto',readLink:true,plot:true,themeInput:'custom'});
 await open('人情冷暖',{mode:'auto',readLink:true,themeInput:'preset'});
 assert.equal(inputs[1].selected.theme,'匹配这则故事情节：村里去问是否有雨');
 assert.match(inputs[2].selected.theme,/人情的厚薄/u);
 assert.match(inputs[1].scope.text,/旅人返乡/u);assert.match(inputs[2].scope.text,/旅人返乡/u);
 assert.equal(inputs[1].selected.customBook,'网页原文 · 乡间记事');
 const missing=await open('原典故事',{mode:'auto',readLink:true,chapter:'第三章'});
 assert.deepEqual(missing.intake.batches[0].stories,[]);assert.match(missing.intake.batches[0].note,/没有找到对应章节/u);
 const legacy=await open('人情冷暖',{mode:'auto',themeInput:'preset'});
 assert.equal(legacy.intake.batches[0].stories[0].sourceLabel,'旧来源');
 assert.equal(inputs.at(-1).scope,undefined);assert.equal(inputs.at(-1).selected.customBook,link);
 assert.equal(pages.length,5);
 const changed=await open('原典故事',{mode:'auto',readLink:true,chapter:'第一章'});
 const restarted=await f.json(`sessions/${changed.id}/setup`,'POST',{requestId:crypto.randomUUID(),generation:changed.intake.generation,action:'search',title:''});
 assert.deepEqual(restarted.selection.discovery,changed.selection.discovery);
 await until(async()=>(await f.read(changed.id)).intake.search.state==='idle');
 const priorRecommendations=f.control.recommendations.length;
 resolved='https://example.org/book/2';
 await choose(f,changed.id);await until(async()=>(await f.read(changed.id)).state==='failed');
 assert.match((await f.read(changed.id)).error,/原文地址或正文已变化/u);
 assert.equal(f.control.recommendations.length,priorRecommendations);
 const invalid=await f.request('sessions','POST',{requestId:crypto.randomUUID(),intake:false,selection:changed.selection});
 assert.equal(invalid.status,400);
});
function observe(f,id){
 let active=true,continuing=false;const calls=[],seen=[];
 const promise=observeStoryGeneration({sessionId:id,focus:{viewerId:crypto.randomUUID(),page:()=>0},watchChoices:true,continueChoices:()=>continuing,isActive:()=>active,onSession:s=>seen.push(s),sleep:turn,
  request:async(path,method,body)=>{calls.push({path,method,body});return f.json(path.replace(/^reader\//,''),method,body);}});
 return {calls,seen,promise,continueSearch(){continuing=true;},stop(){active=false;}};
}

test('each saved story appears before the next completes; choosing fences the late result and automatic restart',async t=>{
 const f=await productionFixture(t);f.control.hold=false;let count=0,release;
 f.generation.suggestions=async(_s,excluded,_local,reading)=>{
  assert.equal(reading.maxStories,1);count++;
  if(count===2){assert.deepEqual(excluded,['庄周梦蝶']);await new Promise(resolve=>release=resolve);}
  return candidate(count===1?'庄周梦蝶':'迟到的故事');
 };
 const id=await create(f);await f.app.services.production.tick();assert.equal(count,0,'A shelf/background intent cannot start discovery');
 const observer=observe(f,id);t.after(async()=>{observer.stop();release?.();await observer.promise;});
 await until(()=>observer.seen.filter(s=>s.intake.search.state==='idle'&&s.intake.batches.length===1).length>=2);
 assert.equal(count,1,'The visible first batch awaits an explicit continuation');observer.continueSearch();
 await until(()=>release);
 const first=await f.read(id);assert.equal(first.intake.batches.length,1);assert.equal(first.intake.search.state,'searching');
 assert.ok(observer.seen.some(s=>s.intake.batches[0]?.stories[0]?.title==='庄周梦蝶'));
 const selected=await choose(f,id);assert.equal(selected.intake.search.state,'idle');release();
 await f.app.services.production.tick();await f.app.services.production.queue.settle();
 const late=await f.json(`sessions/${id}/setup`,'POST',{action:'more',automatic:true,requestId:crypto.randomUUID(),generation:0});
 assert.equal(late.intake.search.state,'idle');assert.equal(late.selection.storyTitle,'庄周梦蝶');assert.equal(late.intake.batches.length,1);
 observer.stop();await observer.promise;await f.app.services.production.tick();
 assert.equal(count,2);assert.equal(f.control.plans.length,0);assert.equal(f.control.calls.length,0);
});

test('leaving drops the opt-in; reopening keeps candidates and another opt-in continues until an empty batch',async t=>{
 const f=await productionFixture(t);let count=0,release;
 f.generation.suggestions=async()=>{count++;if(count===2)await new Promise(resolve=>release=resolve);return count<4?candidate('故事'+count):{stories:[],note:'已查完。'};};
 const id=await create(f),observer=observe(f,id);t.after(async()=>{observer.stop();release?.();await observer.promise;});
 await until(()=>observer.seen.some(s=>s.intake.batches.length===1&&s.intake.search.state==='idle'));
 observer.continueSearch();await until(()=>release);
 observer.stop();await observer.promise;await f.app.services.production.tick();release();await f.app.services.production.queue.settle();
 await f.app.services.production.tick();assert.equal(count,2);
 const saved=await f.read(id);assert.ok(saved.intake.batches[0].stories.length);
 const reopened=observe(f,id);t.after(async()=>{reopened.stop();await reopened.promise;});
 await until(()=>reopened.seen.filter(s=>s.intake.search.state==='idle').length>=2);
 assert.equal(reopened.calls.filter(call=>call.path.endsWith('/setup')).length,0);
 reopened.continueSearch();
 await until(async()=>(await f.read(id)).intake.batches.at(-1)?.stories.length===0);
 const ended=await f.read(id);assert.equal(ended.intake.search.state,'idle');assert.equal(ended.intake.batches.flatMap(b=>b.stories).length,3);
 for(let n=0;n<5;n++)await turn();assert.equal(count,4,'Empty results do not spin');
 reopened.stop();await reopened.promise;assert.equal(f.control.plans.length,0);
});

test('one viewer leaving preserves another; the last viewer and expired leases stop paid discovery',async t=>{
 const f=await productionFixture(t);let reading,calls=0;
 f.generation.suggestions=async(_s,_e,_l,observer)=>{calls++;reading=observer;await new Promise((_resolve,reject)=>observer.signal.addEventListener('abort',()=>reject(observer.signal.reason),{once:true}));};
 const id=await create(f),a=crypto.randomUUID(),b=crypto.randomUUID();await f.demand(id,a);await f.demand(id,b);await until(()=>reading);
 await f.leave(id,a);await f.app.services.production.tick();assert.equal(reading.signal.aborted,false);
 await f.leave(id,b);await f.app.services.production.tick();assert.equal(reading.signal.aborted,true);await f.app.services.production.queue.settle();
 await f.app.services.production.tick();assert.equal(calls,1);
 reading=null;await f.demand(id,a);await until(()=>reading);assert.equal(calls,2);
 await f.app.services.database.prepare('UPDATE production_demand SET expires_at=0 WHERE session_id=?').bind(id).run();
 await f.app.services.production.tick();assert.equal(reading.signal.aborted,true);await f.app.services.production.queue.settle();
 f.generation.suggestions=async()=>candidate('恢复后的故事');await f.demand(id,b);
 await until(async()=>(await f.read(id)).intake.search.state==='idle');assert.equal((await f.read(id)).intake.batches.length,1);
});

test('automatic more cannot race past a chosen story at the SQL write fence',async t=>{
 const f=await productionFixture(t);f.generation.suggestions=async()=>candidate('庄周梦蝶');const id=await create(f);await f.demand(id);
 await until(async()=>(await f.read(id)).intake.phase==='choosing');
 // 写入本身是同步事务，不能在中途插入；在「读取之后、写入之前」的替换检查处暂停，让选择先落库，再放行自动查找的写入。
 const database=f.app.services.database,prepare=database.prepare.bind(database);let resume,blocked=false;
 const gate=new Promise(resolve=>resume=resolve);
 database.prepare=sql=>{
  const statement=prepare(sql);
  if(!blocked&&sql.startsWith('SELECT id FROM stories WHERE id=? AND user_id=? AND EXISTS(SELECT 1 FROM stories newer')){
   const bind=statement.bind.bind(statement);statement.bind=(...values)=>{const bound=bind(...values),first=bound.first.bind(bound);bound.first=async()=>{if(!blocked){blocked=true;await gate;}return first();};return bound;};
  }
  return statement;
 };
 t.after(()=>{database.prepare=prepare;resume();});
 const pending=f.json(`sessions/${id}/setup`,'POST',{action:'more',automatic:true,requestId:crypto.randomUUID(),generation:0});
 await until(()=>blocked);await choose(f,id);resume();const result=await pending;
 assert.equal(result.intake.search.state,'idle');assert.equal(result.intake.selected.index,0);assert.equal(result.intake.batches.length,1);
});
