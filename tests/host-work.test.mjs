// 通过正式 CLI、制作协调器和受控提供方验证宿主提交，使用独立的临时书库。
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {readFile,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createCanvas} from '@napi-rs/canvas';
import {strFromU8,unzipSync} from 'fflate';
import {until} from './fixtures/production.mjs';
import {jobs,runHost,setup,source,storySelection,submitArgs} from './fixtures/host-driver.mjs';
import {saved} from './fixtures/production-dag-story.mjs';
import {emptyPublication} from '../lib/story-publication.ts';
import {zipMetadataStory} from '../lib/reader-zip-content.ts';
import {assertStoryWebp} from '../lib/story-webp-metadata.ts';

test('browser manuscripts save the submitted source and stop at preparation confirmation',async t=>{
 const f=await setup(t);
 const initialBooks=await f.json('books/imported');
 assert.equal((await f.request('manuscripts/preview','POST',{url:'不是网址'})).status,400);
 assert.equal((await f.request('manuscripts/preview','POST',{url:'https://example.invalid/fiction'},{origin:'https://example.invalid'})).status,403);
 assert.deepEqual(await f.json('library/shelf'),[]);
 const text='庄周在柳下睡着，梦见自己化为蝴蝶。\n\n醒来之后，他记得梦里的自在。';
 const originals=[
  {kind:'original',title:'纸灯梦',text,author:'测试作者'},
  {kind:'web',title:'梦蝶小记',text,url:'https://example.invalid/fiction',license:'公版'},
 ];
 f.app.startGeneration();
 for(const original of originals){
  const id=randomUUID(),body={requestId:id,original};
  const created=await f.json('sessions','POST',body);
  assert.equal(created.id,id);
  assert.equal(created.generationControl,'active');
  assert.ok(created.intake.selected);
  await until(async()=>(await f.read(id)).intake.phase==='confirming');
  const {source}=await f.json(`sessions/${id}/source`);
  assert.equal(source.text,text);
  assert.equal(source.url,original.url??'');
  assert.equal(source.manuscript.author,original.author);
  assert.equal(source.manuscript.license,original.license);
  assert.equal((await f.json('sessions','POST',body)).id,id);
  assert.equal(f.control.recommendations.at(-1).verifiedOriginal.text,text);
 }
 assert.equal(f.control.recommendations.length,originals.length);
 assert.equal(f.control.calls.length,0);
 assert.deepEqual(f.control.dagCalls,[]);
 assert.deepEqual(await f.json('books/imported'),initialBooks);
});

test('standalone web and original manuscripts complete through host CLI and retain provenance in the public ZIP',async t=>{
 const f=await setup(t);
 f.app.startGeneration();
 const publication={...emptyPublication,author:'连环画制作署名'};
 await f.cli(['api','POST','reader/publication-defaults'],{publication,expected:null});
 const initialBooks=await f.cli(['books','imported']);
 const text='庄周在柳下睡着，梦见自己化为蝴蝶。\n醒来后，他记得梦里的自在，心中仍有疑问。\n';
 // 标题与内置书籍相同，流程仍须使用提交的底稿。
 const original={kind:'original',title:'庄子',text,author:'原创底稿作者'};
 const web={kind:'web',title:'梦蝶小记',text,author:'网页原作者',url:'https://example.invalid/story',license:'作者明确授权改编和转载'};
 const create=(manuscript,requestId=randomUUID())=>f.cli(['stories','create','--request-id',requestId],{original:manuscript,settings:{artStyle:'watercolor'}});
 for(const malformed of [{...web,url:undefined},{...web,url:'file:///tmp/story'},{...web,url:'https://user:pass@example.invalid/story'},{...web,license:''},{...original,url:web.url},{...original,text:' \n '},{...original,title:'庖丁\0解牛'}])
  await assert.rejects(create(malformed),/底稿或制作设置无效/);
 assert.deepEqual(await f.cli(['stories','list']),[]);
 const bookId='standalone-manuscript-'+randomUUID();
 await assert.rejects(f.cli(['stories','create'],{...storySelection,bookId}),/请提交 original/);
 const {session:ordinary}=await f.cli(['stories','create'],{...storySelection,source:undefined});
 await assert.rejects(f.cli(['stories','setup',ordinary.id],{action:'conditions',generation:ordinary.intake.generation,
  conditions:{bookId,theme:'原典故事',productionPrompt:''}}),/请提交 original/);
 const unchanged=await f.cli(['stories','get',ordinary.id]);
 assert.deepEqual([unchanged.selection,unchanged.intake],[ordinary.selection,ordinary.intake]);
 assert.equal((await f.request('sessions','POST',{requestId:randomUUID(),original},{origin:'https://example.invalid'})).status,403);

 const image=path.join(f.root,'standalone-portrait.png');
 await writeFile(image,createCanvas(54,96).toBuffer('image/png'));
 const completed=[];
 for(const manuscript of [original,web]){
  const id=randomUUID(),get=()=>f.cli(['stories','get',id]),sourceInfo=()=>f.cli(['stories','source',id]);
  const {session}=await create(manuscript,id);
  assert.equal(session.id,id);
  assert.equal(session.lifecycle.control,'paused');
  assert.equal(session.intake.phase,'preparing');
  assert.equal((await create(manuscript,id)).session.id,id);
  const {source}=await sourceInfo();
  assert.equal(source.text,manuscript.text);
  assert.equal(source.url,manuscript.url??'');
  assert.deepEqual(source.manuscript,{kind:manuscript.kind,author:manuscript.author,...(manuscript.license?{license:manuscript.license}:{})});
  const resets=[
   {action:'conditions',conditions:{bookId:'zhuangzi',theme:'原典故事',productionPrompt:''}},
   {action:'search',title:'其他故事'},
   {action:'more'},
   {action:'choose',batch:0,index:0},
  ];
  for(const action of resets){
   assert(!session.lifecycle.actions.some(entry=>entry.event===action.action));
   await assert.rejects(f.cli(['stories','setup',id],{...action,generation:session.intake.generation}),/已保存的独立底稿/);
  }
  assert.deepEqual((await sourceInfo()).source,source);
  assert.deepEqual((await get()).intake,session.intake);
  assert(!session.lifecycle.actions.some(entry=>entry.event==='open-reselection'));
  await assert.rejects(f.cli(['stories','reselect',id]),/已保存的独立底稿/);
  assert.equal((await f.cli(['stories','current',id])).id,id);
  assert.deepEqual(await jobs(f,id),[]);

  const call=()=>f.cli(['stories','work',id]);
  const {steps:[prepare]}=await call();
  assert.equal(prepare.call,'prepareSuggestions');
  assert.equal(prepare.input.verifiedOriginal.text,text);
  await f.cli(submitArgs(id,prepare),await f.planned(JSON.stringify(prepare.input),prepare.schema));
  const ready=await get();
  assert.equal(ready.intake.phase,'confirming');
  assert.equal(ready.selection.artStyle,'watercolor');
  const confirmation=await f.cli(['stories','confirm',id],{generation:ready.intake.generation,draftToken:ready.intake.draftToken,settings:{length:4}});
  assert.equal(confirmation.session.lifecycle.control,'paused');
  assert.equal((await create(manuscript,id)).session.intake.phase,'confirmed');
  await assert.rejects(create({...manuscript,text:text+'换一份底稿。'},id),/创建编号已用于其他内容/);
  await assert.rejects(create({...manuscript,author:'另一位作者'},id),/创建编号已用于其他内容/);
  assert.deepEqual(await jobs(f,id),[]);

  let audited=false;
  for(let round=0;round<22;round++){
   const {steps:[step]}=await call();
   if(!step)break;
   const args=submitArgs(id,step);
   if(step.call==='draw'){
    assert.equal(step.referenceFiles.length,step.page===1?0:1);
    await f.cli([...args,'--image',image]);
   }
   else{
    if(step.call==='review'){
     assert.equal(step.input.verifiedOriginal.text,text);
     assert.equal(step.input.verifiedOriginal.url,manuscript.url??'');
     audited=true;
    }
    await f.cli(args,await f.planned(JSON.stringify(step.input),step.schema));
   }
  }
  const complete=await get();
  assert(audited);
  assert.equal(complete.lifecycle.phase,'completed');
  assert.equal(complete.lifecycle.control,'paused');
  assert.equal(complete.lifecycle.review,'approved');
  assert.deepEqual(await jobs(f,id),[]);
  const output=path.join(f.root,manuscript.kind+'.zip');
  await f.cli(['export',id,'--format','zip','--output',output]);
  const files=unzipSync(await readFile(output)),story=JSON.parse(strFromU8(files['故事.json']));
  assert.equal(story.sourceText,text);
  assert.equal(story.sourceReference,manuscript.title);
  assert.equal(story.bookId,manuscript.title);
  assert.equal(story.sourceUrl,manuscript.url??'');
  assert.equal(story.author,publication.author);
  const disclosure=story.importedSourceDisclosure;
  assert(disclosure.sourceNote.includes(manuscript.author));
  assert.equal(disclosure.license,manuscript.license??'');
  assert.deepEqual(disclosure.sources,[{originalName:manuscript.title,...(manuscript.url?{sourceUrl:manuscript.url}:{})}]);
  assert(strFromU8(files['署名与转载.txt']).includes('原作者：'+manuscript.author));
  assert.equal(story.pages.length,4);
  for(const [index,page] of story.pages.entries())assertStoryWebp(files[page.image],zipMetadataStory(story),index,page);
  await f.cli(['stories','reference',id],{page:0,starred:true});
  completed.push(complete);
 }
 assert.deepEqual(await f.cli(['books','imported']),initialBooks);
 assert.equal(f.control.textVia.size,0);
 assert.equal(f.control.calls.length,0);

 const destination=await setup(t),sourceId=completed[0].id;
 const copy=async()=> (await destination.cli(['stories','copy',sourceId,'--from-data-dir',f.dataDirectory,'--copy-images'])).session;
 const first=await copy(),second=await copy();
 assert.notEqual(first.selection.bookId,second.selection.bookId);
 assert.notEqual(first.selection.bookId,completed[0].selection.bookId);
 assert.equal(first.lifecycle.phase,'completed');
 assert.equal(second.lifecycle.phase,'completed');
});

test('host and queue use the same contracts and adopt the same caption repair through completion',async t=>{
 const f=await setup(t);
 const id=await f.create();
 const hold=await f.app.services.database.prepare("SELECT request_id FROM reader_commands WHERE session_id=? AND action='cli-hold'").bind(id).first();
 assert.ok(hold);
 assert.equal((await f.cli(['stories','get',id])).lifecycle.control,'active');
 await assert.rejects(f.cli(['stories','work',id]),/暂停或停止/);
 await f.cli(['stories','pause',id]);
 const inspect=()=>f.cli(['api','GET',`reader/sessions/${id}/host-work`]);
 const before=await saved(f,id);
 await inspect();
 assert.deepEqual(await saved(f,id),before,'GET cannot initialize work');
 const supported=[[864,1536],[1024,1792],[768,1344],[54,96]];
 const portraits=supported.map(([width,height])=>createCanvas(width,height).toBuffer('image/png'));
 const image=path.join(f.root,'portrait.png');
 const wrong=path.join(f.root,'landscape.png'),corrupt=path.join(f.root,'corrupt.png');
 await writeFile(wrong,createCanvas(96,64).toBuffer('image/png'));
 await writeFile(corrupt,portraits[0].subarray(0,42));

 const issue={page:2,category:'caption',problem:'配文没有交代庄周醒来',instruction:'补写醒来的动作',requiresReplan:false};
 let reviews=0;
 f.control.beforeText=name=>name==='review'&&reviews++===0?{issues:[issue]}:undefined;
 const prompts=[];
 let replayed=false,rejectedImage=false;
 for(let round=0;round<24;round++){
  const {steps,reason}=await f.cli(['stories','work',id]);
  const step=steps[0];
  if(!step){assert.match(reason,/已完成/);break;}
  const args=submitArgs(id,step);
  if(step.call==='draw'){
   assert.equal(step.referenceFiles.length,step.page===1?0:1);
   if(!rejectedImage){
    await assert.rejects(f.cli([...args,'--image',wrong]),/接近 9∶16/);
    await assert.rejects(f.cli([...args,'--image',corrupt]),/接近 9∶16/);
    rejectedImage=true;
   }
   if(step.page>1)assert.deepEqual(await readFile(step.referenceFiles[0]),portraits[0]);
   await writeFile(image,portraits[step.page-1]);
   await f.cli([...args,'--image',image]);
  }else{
   const snapshot=await saved(f,id);
   const result=await f.planned(JSON.stringify(step.input),step.schema);
   if(!replayed){
    await assert.rejects(f.cli(args,{}),/输出契约/);
    await assert.rejects(f.cli(submitArgs(id,{...step,hash:'0'.repeat(64)}),result),/更新|当前/);
    await assert.rejects(f.cli(submitArgs(id,{...step,id:'0'.repeat(64)}),result),error=>error.details.status===409);
    assert.deepEqual(await saved(f,id),snapshot);
    assert.deepEqual((await f.cli(['stories','get',id])).lifecycle.faults,[]);
   }
   prompts.push(step);
   if(step.call==='storyboard'){
    const invalid=structuredClone(result);invalid.frames[1].number=invalid.frames[0].number;
    await assert.rejects(f.cli(args,invalid),error=>error.details.status===400);
    await assert.rejects(f.cli(submitArgs(id,step,id),result),/已用于创建/);
   }
   const receipt=await f.cli(args,result);
   if(!replayed){
    const committed=await saved(f,id),expiredId=randomUUID();
    await assert.rejects(f.cli(submitArgs(id,step,expiredId),result),error=>error.details.status===409);
    assert.deepEqual(await saved(f,id),committed);
    assert.equal(await f.app.services.database.prepare('SELECT request_id FROM reader_commands WHERE request_id=?').bind(expiredId).first(),null);
    assert.deepEqual(await f.cli(args,result),receipt);
    await assert.rejects(f.cli(args,{different:true}),/编号已用于其他内容/);
    replayed=true;
   }
  }
  assert.deepEqual(await jobs(f,id),[]);
 }
 const host=await saved(f,id),status=await f.cli(['stories','get',id]);
 assert.equal(status.lifecycle.phase,'completed');
 assert.equal(host.dag.repairs.used,1);
 assert.equal(host.images.length,4);
 assert.ok(host.usage.every(entry=>entry.model==='host:controlled'));
 assert.equal(f.control.textVia.size,0);
 assert.equal(f.control.calls.length,0);
 const queue=await f.create(),queuePrompts=[];
 reviews=0;f.control.dagCalls.length=0;
 f.control.portraitForPage=page=>portraits[page-1].toString('base64');
 f.control.onTextJob=job=>queuePrompts.push(job);
 f.app.startGeneration();
 const queueResult=await f.cli(['run',queue,'--until','completed','--timeout','15']);
 assert.equal(queueResult.reason,'completed');
 const produced=await saved(f,queue);
 const normalize=value=>JSON.stringify(value).replaceAll(id,'STORY').replaceAll(queue,'STORY');
 assert.deepEqual(prompts.map(({instructions,input,schema})=>[instructions,normalize(input),schema]),
  queuePrompts.map(({instructions,prompt,schema})=>[instructions,normalize(JSON.parse(prompt)),schema]));
 assert.deepEqual(host.plan,produced.plan);
 assert.deepEqual(host.dag.repairs,produced.dag.repairs);
 assert.equal(queueResult.session.lifecycle.review,status.lifecycle.review);
});

test('a running queue call is excluded after pause and its overlapping host submission is refused',async t=>{
 const f=await setup(t),id=await f.create();
 await f.cli(['stories','pause',id]);
 const {steps:[step]}=await f.cli(['stories','work',id]);
 const value=await f.planned(JSON.stringify(step.input),step.schema);
 let release;
 const barrier=new Promise(resolve=>{release=resolve;});
 f.control.beforeText=()=>barrier;
 try{
  f.app.startGeneration();
  await f.json(`sessions/${id}/production-control`,'POST',{action:'resume'});
  await until(async()=>(await jobs(f,id)).some(job=>job.state==='running'));
  await f.cli(['stories','pause',id]);
  assert.ok(!(await f.cli(['stories','work',id])).steps.some(item=>item.id===step.id));
  await assert.rejects(f.cli(submitArgs(id,step),value),/正在收尾/);
  release();
  await until(async()=>!(await jobs(f,id)).some(job=>job.state==='running'));
 }finally{release();}
});

test('host landscape replaces one frame while the prior complete set remains printable',async t=>{
 const {completedStory}=await import('./fixtures/production-dag-story.mjs');
 const f=await setup(t),{id}=await completedStory(f,{length:5});
 f.generation.status=async()=>({configured:false,provider:'readonly',models:{text:'',image:''},voiceEnabled:false});
 const route=`reader/sessions/${id}/landscape`;
 const status=()=>f.cli(['api','GET',route]);
 const list=()=>f.cli(['api','GET',route+'/sets']);
 const start=async input=>f.cli(['api','POST',route],{startToken:(await status()).startToken,...input});
 await assert.rejects(start({artStyle:'watercolor'}),/阅读器/);
 const cachedStart=(await status()).startToken;
 const first=await start({drawBy:'host',artStyle:'watercolor'});
 await assert.rejects(f.cli(['api','POST',route],{startToken:cachedStart,drawBy:'host',artStyle:'watercolor'}),error=>error.details.status===409);
 assert.equal(first.hostWaitingPage,1);
 assert.equal((await status()).startToken,undefined);
 assert.deepEqual(await jobs(f,id),[]);
 const image=path.join(f.root,'landscape.png'),canvas=createCanvas(96,64);
 await writeFile(image,canvas.toBuffer('image/png'));
 const {steps}=await f.cli(['stories','work',id]);
 assert.equal(steps.length,5);
 const {id:other}=await completedStory(f,{length:5}),otherRoute=`reader/sessions/${other}/landscape`;
 const otherStart=async()=>(await f.cli(['api','GET',otherRoute])).startToken;
 const otherSet=await f.cli(['api','POST',otherRoute],{startToken:await otherStart(),drawBy:'host',artStyle:'watercolor'});
 const foreign=(await f.cli(['stories','work',other])).steps[0];
 const before=await saved(f,id),otherBefore=await saved(f,other),foreignRequest=randomUUID();
 await assert.rejects(f.cli([...submitArgs(id,foreign,foreignRequest),'--image',image]),error=>error.details.status===409);
 assert.deepEqual(await saved(f,id),before);
 assert.deepEqual(await saved(f,other),otherBefore);
 assert.deepEqual(await jobs(f,id),[]);
 assert.deepEqual(await jobs(f,other),[]);
 assert.equal(await f.app.services.database.prepare('SELECT request_id FROM reader_commands WHERE request_id=?').bind(foreignRequest).first(),null);
 await f.json(`sessions/${other}/landscape`,'POST',{discardPrintId:otherSet.printId});
 for(const step of steps){
  assert.equal(step.referenceFiles.length,1);
  await f.cli([...submitArgs(id,step),'--image',image]);
 }
 const [original]=await list();
 assert.equal(original.state,'completed');
 assert.equal(original.artStyle,'watercolor');
 await assert.rejects(f.cli(['api','POST',otherRoute],{startToken:await otherStart(),drawBy:'host',refresh:{setId:original.id,page:5}}),
  error=>error.details.status===404);
 assert.deepEqual(await f.cli(['api','GET',otherRoute+'/sets']),[]);
 assert.deepEqual(await jobs(f,other),[]);
 assert.deepEqual(await list(),[original]);
 await start({drawBy:'host',refresh:{setId:original.id,page:5}});
 const pending=await list();
 assert.ok(pending.some(set=>set.id===original.id&&set.state==='completed'));
 assert.equal(pending.find(set=>set.replaces===original.id).hostWaitingPage,5);
 const exportSource=await import('../server/landscape-print.ts');
 const row=await f.app.services.production.repository.get(id,f.app.services.ownerId),doc=await saved(f,id);
 const printable=await exportSource.landscapeExportSource(f.app.services.database,f.app.services.media,row,doc);
 assert.deepEqual(printable.images,original.images);
 const {steps:[replacement]}=await f.cli(['stories','work',id]);
 assert.equal(replacement.page,5);
 canvas.getContext('2d').fillRect(0,0,12,12);
 await writeFile(image,canvas.toBuffer('image/png'));
 const args=[...submitArgs(id,replacement),'--image',image];
 const post=async()=>{
  const form=new FormData();
  const metadata={requestId:args[args.indexOf('--request-id')+1],work:replacement.id,hash:replacement.hash,model:'controlled'};
  for(const [name,value] of Object.entries(metadata))form.set(name,value);
  form.set('image',new Blob([canvas.toBuffer('image/png')]),'replacement.png');
  const response=await f.app.handle(new Request(`http://localhost/api/reader/sessions/${id}/host-work`,{method:'POST',body:form}),true);
  assert.equal(response.status,200);
  return response.json();
 };
 const [accepted,replayed]=await Promise.all([post(),post()]);
 assert.deepEqual(accepted,replayed);
 assert.deepEqual(await f.cli(args),accepted);
 const [complete]=await list();
 assert.equal(complete.replaces,original.id);
 assert.equal(complete.state,'completed');
 const bytes=async url=>(await f.app.services.media.get('reader/'+url.split('/media/')[1])).body;
 for(let index=0;index<4;index++)assert.deepEqual(await bytes(complete.images[index]),await bytes(original.images[index]));
 assert.notDeepEqual(await bytes(complete.images[4]),await bytes(original.images[4]));
 assert.ok((await jobs(f,id)).every(job=>job.state==='succeeded'&&job.attempts===0));
});

test('revision authority keeps the next version paused and reuses unchanged pictures',async t=>{
 const {completedStory}=await import('./fixtures/production-dag-story.mjs');
 const f=await setup(t);
 const {id}=await completedStory(f,{length:4,selection:storySelection,extra:{original:await f.app.services.localBooks.storyOriginal(storySelection)}});
 const snapshot=await f.cli(['stories','revisions',id]),plan=structuredClone(snapshot.plan);
 plan.pages[1].caption='鲍叔牙听了管仲的解释，仍然愿意相信他的选择。';
 const edited=await f.cli(['stories','edit',id],{token:snapshot.token,changes:{plan}});
 const child=edited.session.id;
 assert.notEqual(child,id);
 const requestId=randomUUID(),args=['stories','continue',child,'--paused','--request-id',requestId];
 assert.equal((await f.cli(args)).session.lifecycle.control,'paused');
 assert.equal((await f.cli(args)).session.lifecycle.control,'paused');
 await assert.rejects(f.cli(['stories','continue',child,'--request-id',requestId]),/编号已用于其他内容/);
 const offers=await f.cli(['stories','work',child]);
 assert.ok(offers.steps.length>0);
 assert.ok(offers.steps.every(step=>step.call!=='draw'));
 const childDoc=await saved(f,child),parentDoc=await saved(f,id);
 const images=async doc=>Promise.all(doc.images.map(async url=>(await f.app.services.media.get('reader/'+url.split('/media/')[1])).body));
 assert.deepEqual(await images(childDoc),await images(parentDoc));
 assert.deepEqual(await jobs(f,child),[]);
});

test('a portrait loss confirmed while opening a host landscape set invalidates the offer',async t=>{
 const {completedStory}=await import('./fixtures/production-dag-story.mjs');
 const f=await setup(t),{id}=await completedStory(f,{length:4});
 const doc=await saved(f,id),route=`reader/sessions/${id}/landscape`;
 const {startToken}=await f.cli(['api','GET',route]);
 const media=f.app.services.media,read=media.get.bind(media);
 const key=url=>'reader/'+url.split('/media/')[1];
 let lost=false;
 media.get=async name=>{
  const bytes=await read(name);
  if(!lost&&name===key(doc.images[3])){
   lost=true;
   await media.delete(key(doc.images[0]));
   await f.json(`sessions/${id}/image-health`,'POST',{page:0,image:doc.images[0]});
  }
  return bytes;
 };
 await assert.rejects(f.cli(['api','POST',route],{startToken,drawBy:'host',artStyle:'watercolor'}),/作品已更新/);
 assert.equal(lost,true);
 assert.deepEqual((await saved(f,id)).landscapePrints??[],[]);
 assert.deepEqual(await jobs(f,id),[]);
});

test('DAG 14: a selected source can use host preparation before confirmation',async t=>{
 const f=await setup(t);
 const {session}=await f.cli(['stories','create'],{selection:{
  ...storySelection,sourceCard:{title:'庄周梦蝶',description:'庄周梦见自己化为蝴蝶，醒来后思索自己与蝴蝶的分别。'},
 }});
 const id=session.id;
 await f.cli(['stories','pause',id]);
 for(let count=0;count<4;count++){
  const {steps,reason}=await f.cli(['stories','work',id]);
  if(!steps.length){assert.match(reason,/等待读者确认/);break;}
  const [step]=steps;
  assert.ok(['prepareArt','prepareSuggestions'].includes(step.call));
  await f.cli(submitArgs(id,step),await f.planned(JSON.stringify(step.input),step.schema));
 }
 const prepared=await f.cli(['stories','get',id]);
 assert.equal(prepared.intake.phase,'confirming');
 const confirmed=await f.cli(['stories','confirm',id],{generation:prepared.intake.generation,draftToken:prepared.intake.draftToken,settings:{length:4}});
 assert.equal(confirmed.session.intake.phase,'confirmed');
 assert.equal(confirmed.session.selection.length,4);
 await f.cli(['stories','pause',id]);
 assert.deepEqual((await f.cli(['stories','work',id])).steps.map(step=>step.call),['storyboard']);
 assert.deepEqual(await jobs(f,id),[]);
});

test('host work adopts a retained paid portrait when only the book reference changed',async t=>{
 const {completedStory}=await import('./fixtures/production-dag-story.mjs');
 const {dagJobSpec}=await import('../server/dag-production.ts');
 const {work}=await import('../lib/production-dag/runner.ts');
 const {readerImageAsset}=await import('../lib/reader-image-assets.ts');
 const f=await setup(t),id=await f.create();
 await f.cli(['stories','pause',id]);
 let drawing;
 for(let count=0;count<10;count++){
  const [step]=(await f.cli(['stories','work',id])).steps;
  if(step.call==='draw'){drawing=step;break;}
  await f.cli(submitArgs(id,step),await f.planned(JSON.stringify(step.input),step.schema));
 }
 assert.ok(drawing);
 const document=await saved(f,id),row=await f.app.services.production.repository.get(id,f.app.services.ownerId);
 const story={id,doc:document,dag:document.dag,selection:JSON.parse(row.selection),confirmed:true,faults:[]};
 const item=work(story).find(step=>step.call==='draw'),{spec}=dagJobSpec(row.user_id,story,item,0);
 const asset=readerImageAsset(id,0,'png','a'.repeat(64));
 await f.app.services.media.put(asset.key,createCanvas(54,96).toBuffer('image/png'),{contentType:'image/png'});
 const paid={value:asset.url,model:'controlled',requestId:'paid-before-pause',usage:{calls:1}};
 await f.app.services.database.prepare(`INSERT INTO production_jobs(id,session_id,owner_id,kind,pool,version,payload,state,priority,created_at,updated_at)
  VALUES(?,?,?,?,'image','dag',?,'queued',0,1,1)`).bind(spec.id,id,row.user_id,spec.kind,JSON.stringify({...spec.payload,paid})).run();
 const reference=await completedStory(f,{length:4,selection:storySelection});
 await f.cli(['stories','reference',reference.id],{page:0,starred:true});
 const beforeGet=await saved(f,id),pendingJobs=await jobs(f,id);
 assert.ok(!(await f.cli(['api','GET',`reader/sessions/${id}/host-work`])).steps.some(step=>step.page===1));
 assert.deepEqual(await saved(f,id),beforeGet);
 assert.deepEqual(await jobs(f,id),pendingJobs);
 const refreshed=await f.cli(['stories','work',id]);
 assert.ok(refreshed.steps.every(step=>step.page!==1));
 assert.equal((await saved(f,id)).images[0],asset.url);
 assert.deepEqual(await jobs(f,id),[]);
 assert.equal(f.control.calls.length,0);
});

for(const action of ['resume','replace'])test(`host commit rejects a concurrent ${action} after image validation and cleans the staged asset`,async t=>{
 const {authorizeControl}=await import('../server/reader-commands.ts');
 const {createApplication}=await import('../server/app.ts');
 const f=await setup(t),id=await f.create();
 await f.cli(['stories','pause',id]);
 let drawing;
 for(let count=0;count<10;count++){
  const [step]=(await f.cli(['stories','work',id])).steps;
  if(step.call==='draw'){drawing=step;break;}
  await f.cli(submitArgs(id,step),await f.planned(JSON.stringify(step.input),step.schema));
 }
 assert.ok(drawing);
 const filename=path.join(f.root,'commit-race.png');
 await writeFile(filename,createCanvas(54,96).toBuffer('image/png'));
 const media=f.app.services.media,write=media.put.bind(media);
 const writer=createApplication(f.options);
 t.after(()=>writer.close());
 const revision=await f.cli(['stories','revisions',id]),child=randomUUID();
 let staged,changed=false;
 media.put=async(key,bytes,options)=>{
  await write(key,bytes,options);
  if(key.includes('/artifacts/')){
   staged=key;
   if(action==='resume')await authorizeControl(writer.services.database,f.app.services.ownerId,id,randomUUID(),'resume');
   else{
    const response=await writer.handle(new Request(`http://localhost/api/reader/sessions/${id}/revisions`,{
     method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId:child,token:revision.token,changes:{reviewNotes:'请复核旁白中的因果。'}}),
    }));
    assert.ok(response.ok,await response.text());
   }
   changed=true;
  }
 };
 const args=[...submitArgs(id,drawing),'--image',filename];
 await assert.rejects(f.cli(args),error=>error.details.status===409);
 assert.ok(staged&&changed);
 assert.equal(await media.get(staged),null);
 assert.equal((await saved(f,id)).images.filter(Boolean).length,0);
 assert.deepEqual(await jobs(f,id),[]);
 assert.equal(await f.app.services.database.prepare('SELECT request_id FROM reader_commands WHERE request_id=?').bind(args[args.indexOf('--request-id')+1]).first(),null);
 if(action==='replace')assert.equal((await f.cli(['stories','current',id])).id,child);
});

test('DAG 3, 6, 15, 16 and 26: a revised requirement or caption reopens review while saved pictures remain available',async t=>{
 const f=await setup(t),id=await f.create();
 await f.cli(['stories','pause',id]);
 const image=path.join(f.root,'portrait.png');
 await writeFile(image,createCanvas(54,96).toBuffer('image/png'));
 const used=[];
 async function finish(storyId){
  for(let count=0;count<28;count++){
   const {steps,reason}=await f.cli(['stories','work',storyId]);
   if(!steps.length){assert.match(reason,/已完成/);return;}
   const [step]=steps;used.push(step.call);
   if(step.call==='draw')await f.cli([...submitArgs(storyId,step),'--image',image]);
   else await f.cli(submitArgs(storyId,step),await f.planned(JSON.stringify(step.input),step.schema));
  }
  assert.fail('Host did not converge within the fixture budget');
 }
 await finish(id);
 const current=await f.cli(['stories','revisions',id]),original=await saved(f,id);
 const same=await f.cli(['stories','edit',id],{token:current.token,changes:{productionPrompt:` ${storySelection.productionPrompt} `}});
 assert.equal(same.session.id,id);
 const {session:requirement}=await f.cli(['stories','edit',id],{token:(await f.cli(['stories','revisions',id])).token,changes:{acceptancePrompt:'画面与配文须交代庄周梦醒时的反应。'}});
 assert.notEqual(requirement.id,id);
 const priorToken=(await f.cli(['stories','revisions',requirement.id])).token;
 await f.cli(['stories','rename',requirement.id,'--title','梦蝶记']);
 assert.equal((await f.cli(['stories','revisions',requirement.id])).token,priorToken);
 await f.cli(['stories','continue',requirement.id,'--paused']);
 const offer=(await f.cli(['stories','work',requirement.id])).steps.find(step=>step.call==='review');
 assert.ok(offer);
 await assert.rejects(f.cli(submitArgs(id,offer),{}),/当前版本|当前故事版本/);
 const before=used.length;
 await finish(requirement.id);
 assert.deepEqual(used.slice(before),['review']);
 const reviewed=await saved(f,requirement.id);
 const captions=structuredClone(reviewed.plan);
 captions.pages[1].caption='庄周醒后不知自己的梦是真是假，坐在柳荫下细想。';
 const {session:caption}=await f.cli(['stories','edit',requirement.id],{token:(await f.cli(['stories','revisions',requirement.id])).token,changes:{plan:captions}});
 await f.cli(['stories','continue',caption.id,'--paused']);
 const since=used.length;
 await finish(caption.id);
 assert.deepEqual(used.slice(since),['review']);
 const finished=await saved(f,caption.id);
 assert.equal(finished.plan.pages[1].caption,captions.pages[1].caption);
 assert.deepEqual(finished.plan.pages.map(page=>page.prompt),original.plan.pages.map(page=>page.prompt));
 const bytes=async doc=>Promise.all(doc.images.map(async url=>(await f.app.services.media.get('reader/'+url.split('/media/')[1])).body));
 assert.deepEqual(await bytes(finished),await bytes(original));
 assert.deepEqual(await jobs(f,caption.id),[]);
});

test('DAG 42: a confirmed portrait loss can be repaired through the paused host without another queue job',async t=>{
 const f=await setup(t),id=await f.create();
 await f.cli(['stories','pause',id]);
 assert.match((await runHost(f,id)).reason,/已完成/);
 const before=await saved(f,id),page=1,image=before.images[page];
 await f.app.services.media.delete('reader/'+image.split('/media/')[1]);
 await f.json(`sessions/${id}/image-health`,'POST',{page,image});
 assert.equal((await f.cli(['stories','get',id])).lifecycle.faults[0].kind,'image-loss');
 const fixed=await runHost(f,id);
 assert.deepEqual(fixed.seen.map(step=>[step.call,step.page]),[['draw',page+1]]);
 assert.match(fixed.reason,/已完成/);
 const after=await saved(f,id);
 assert.notEqual(after.images[page],image);
 assert.deepEqual(after.images.filter((_,index)=>index!==page),before.images.filter((_,index)=>index!==page));
 assert.deepEqual((await f.cli(['stories','get',id])).lifecycle.faults,[]);
 assert.deepEqual(await jobs(f,id),[]);
});

test('DAG 37 and 58: host repairs consume the existing allowance and explicit override uses the existing review exit',async t=>{
 const f=await setup(t),id=await f.create();
 await f.cli(['stories','pause',id]);
 const issue={page:2,category:'caption',problem:'配文没有交代庄周醒来',instruction:'补写醒来的动作',requiresReplan:false};
 f.control.beforeText=name=>name==='review'?{issues:[issue]}:undefined;
 const blocked=await runHost(f,id);
 assert.match(blocked.reason,/审片需要读者处理/);
 assert.equal(blocked.seen.filter(step=>step.call==='sceneRepair').length,20);
 const session=await f.cli(['stories','get',id]);
 assert.equal((await saved(f,id)).dag.repairs.used,20);
 assert.ok(session.lifecycle.reviewAttention.some(item=>item.reason==='limit'));
 assert.ok(session.reviewOverride?.faultId);
 await f.cli(['stories','override',id],{faultId:session.reviewOverride.faultId,ending:'default'});
 const completed=await runHost(f,id);
 assert.deepEqual(completed.seen.map(step=>step.call),['draw','draw','draw','draw']);
 assert.match(completed.reason,/已完成/);
 assert.deepEqual(await jobs(f,id),[]);
});

test('DAG 41 and 49: a 25-frame storyboard uses successive production batches with one opening cast and outline',async t=>{
 const f=await setup(t);
 const {session}=await f.cli(['stories','create'],{selection:{...storySelection,length:25},intake:false});
 await f.cli(['stories','pause',session.id]);
 const text=await runHost(f,session.id,{until:step=>step.call==='draw'});
 const batches=text.seen.filter(step=>step.call==='storyboard');
 assert.deepEqual(batches.flatMap(step=>Array.from({length:step.input.batch.last-step.input.batch.first+1},(_,offset)=>step.input.batch.first+offset)),Array.from({length:25},(_,index)=>index+1));
 assert.ok(batches[0].schema.properties.outline&&batches[0].schema.properties.characters);
 assert.ok(batches.slice(1).every(step=>!step.schema.properties.outline&&!step.schema.properties.characters));
 assert.equal(text.step.call,'draw');
 assert.equal((await saved(f,session.id)).plan.pages.length,25);
 assert.deepEqual(await jobs(f,session.id),[]);
});

test('DAG 26 and 40: restoring a known drawing input reuses the canonical family image',async t=>{
 const f=await setup(t),id=await f.create();
 await f.cli(['stories','pause',id]);
 assert.match((await runHost(f,id)).reason,/已完成/);
 const original=await saved(f,id),changed=structuredClone(original.plan);
 changed.pages[2].prompt='庭院里的庄周坐在柳树下，双手扶住膝盖，远处可见蝴蝶从细枝旁飞过。';
 async function revise(parent,plan){
  const {token}=await f.cli(['stories','revisions',parent]);
  const {session}=await f.cli(['stories','edit',parent],{token,changes:{plan}});
  await f.cli(['stories','continue',session.id,'--paused']);
  return session.id;
 }
 const child=await revise(id,changed),change=await runHost(f,child);
 assert.deepEqual(change.seen.filter(step=>step.call==='draw').map(step=>step.page),[3]);
 const restored=await revise(child,original.plan),reuse=await runHost(f,restored);
 assert.match(reuse.reason,/已完成/);
 assert.ok(reuse.seen.every(step=>step.call!=='draw'));
 const db=f.app.services.database,pictureRecord=async storyId=>{
  const {dag}=await saved(f,storyId);
  return db.prepare(`SELECT p.content,p.content_hash FROM production_product_refs r
   JOIN production_products p ON p.id=r.product_id WHERE r.session_id=? AND r.target=?`).bind(storyId,`frameImage:${dag.order[2]}`).first();
 };
 assert.deepEqual(await pictureRecord(restored),await pictureRecord(id));
 assert.deepEqual(await jobs(f,restored),[]);
});

test('DAG 19 and 43: host review cannot rewrite a protected manual visual',async t=>{
 const f=await setup(t),id=await f.create();
 await f.cli(['stories','pause',id]);
 assert.match((await runHost(f,id)).reason,/已完成/);
 const revision=await f.cli(['stories','revisions',id]),plan=structuredClone(revision.plan);
 const manual='庄周站在窗边注视庭中的蝴蝶，屋内以桌案和灯盏确定前后距离。';
 plan.pages[1].prompt=manual;
 const {session}=await f.cli(['stories','edit',id],{token:revision.token,changes:{plan}});
 await f.cli(['stories','continue',session.id,'--paused']);
 f.control.beforeText=name=>name==='review'?{issues:[{page:2,category:'composition',problem:'窗和小径的位置不清。',instruction:'交代窗外小径的方向。',requiresReplan:false}]}:undefined;
 const blocked=await runHost(f,session.id);
 assert.match(blocked.reason,/审片需要读者处理/);
 assert.ok(blocked.seen.every(step=>step.call!=='visualRepair'));
 const current=await f.cli(['stories','get',session.id]);
 assert.ok(current.lifecycle.reviewAttention.some(item=>item.reason==='hand-edited'&&item.pages.includes(2)));
 assert.equal(current.story.pages[1].prompt,manual);
 assert.deepEqual(await jobs(f,session.id),[]);
});

test('DAG 1 and 2: reselect a verified source, preserve a cleared acceptance field, and prepare before confirmation',async t=>{
 const f=await setup(t),id=await f.create();
 await f.cli(['stories','pause',id]);
 assert.match((await runHost(f,id)).reason,/已完成/);
 const original=await saved(f,id);
 const {session:draft}=await f.cli(['stories','reselect',id]);
 const otherSource={...source,sectionId:'zhuangzi-03',firstUnit:'zhuangzi-03-002',lastUnit:'zhuangzi-03-008'};
 const {session:staged}=await f.cli(['stories','setup',draft.id],{
  generation:draft.intake.generation,action:'conditions',conditions:{
   bookId:'zhuangzi',theme:'循理而行',source:otherSource,
   sourceCard:{title:'庖丁解牛',description:'庖丁给文惠君解牛，刀声合于古乐。文惠君由他的解释领会养生。'},
   productionPrompt:'交代文惠君如何从用刀领会养生。',
  },
 });
 assert.deepEqual((await f.cli(['stories','list'])).map(session=>session.id),[id]);
 const next=await f.cli(['stories','replace',id,draft.id],{...staged.intake.selected,generation:staged.intake.generation});
 await f.cli(['stories','pause',next.id]);
 const preparing=await f.cli(['stories','get',next.id]);
 await f.cli(['stories','setup',next.id],{
  generation:preparing.intake.generation,action:'draft',draftToken:preparing.intake.draftToken,
  requirementsEdited:{acceptancePrompt:true},settings:{artStyle:'ink-pencil',narrativeDetail:'balanced',length:'auto',productionPrompt:preparing.selection.productionPrompt,acceptancePrompt:''},
 });
 const prepared=await runHost(f,next.id);
 assert.match(prepared.reason,/等待读者确认/);
 const view=await f.cli(['stories','get',next.id]);
 assert.equal(view.intake.phase,'confirming');
 assert.equal(view.intake.draft.acceptancePrompt,'');
 assert.equal(view.lifecycle.phase,'confirmation');
 assert.deepEqual((await saved(f,id)).images,original.images);
 assert.deepEqual(await jobs(f,next.id),[]);
});

test('DAG 28 and 40: restyle preserves the manual visual and records the new style dependency',async t=>{
 const f=await setup(t),id=await f.create();
 await f.cli(['stories','pause',id]);
 assert.match((await runHost(f,id)).reason,/已完成/);
 const first=await f.cli(['stories','revisions',id]),plan=structuredClone(first.plan);
 const manual='庄周倚在半开的木门旁，蝴蝶停在窗槛，斜阳把影子留在木地板上。';
 plan.pages[1].prompt=manual;
 async function revise(parent,changes){
  const {token}=await f.cli(['stories','revisions',parent]);
  const {session}=await f.cli(['stories','edit',parent],{token,changes});
  await f.cli(['stories','continue',session.id,'--paused']);
  return session.id;
 }
 const manualId=await revise(id,{plan});
 assert.match((await runHost(f,manualId)).reason,/已完成/);
 const before=await saved(f,manualId),key=before.dag.order[1],target=`visual:${key}`;
 const transforms=[];
 f.control.beforeText=(name,payload)=>{
  if(name!=='restyle')return;
  transforms.push(...payload.frames.map(frame=>frame.scenePrompt));
  return {frames:payload.frames.map(frame=>({number:frame.number,prompt:frame.scenePrompt+' 把窗光改成透明的水彩晕染。',drawn:['庄周']}))};
 };
 const styled=await revise(manualId,{artStyle:'watercolor'}),end=await runHost(f,styled);
 assert.match(end.reason,/已完成/);
 assert.deepEqual(end.seen.filter(step=>step.call==='restyle').length,1);
 assert.equal(end.seen.filter(step=>step.call==='draw').length,4);
 assert.ok(transforms.includes(manual));
 const next=await saved(f,styled);
 assert.equal(next.dag.products[target].handEdited,true);
 assert.notEqual(next.dag.products[target].inputs.style,before.dag.products[target].inputs.style);
 assert.ok(next.dag.frames[key].visual.startsWith(manual));
 assert.deepEqual(await jobs(f,styled),[]);
});

test('DAG 30, 31, 36 and 52: host review batches local visual edits and discards findings outside the allowed pages',async t=>{
 const f=await setup(t);
 const {session}=await f.cli(['stories','create'],{selection:{...storySelection,length:40},intake:false});
 const id=session.id;
 await f.cli(['stories','pause',id]);
 assert.match((await runHost(f,id)).reason,/已完成/);
 const issue={page:30,category:'composition',problem:'远处桌案的方向不清。',instruction:'核对该处位置。',requiresReplan:false};
 f.control.beforeText=name=>name==='review'?{issues:[issue]}:undefined;
 async function revise(parent,indices){
  const {token,plan}=await f.cli(['stories','revisions',parent]);
  for(const index of indices)plan.pages[index].prompt+=' 远处加一处明亮留白，让人物轮廓更清楚。';
  const {session}=await f.cli(['stories','edit',parent],{token,changes:{plan}});
  await f.cli(['stories','continue',session.id,'--paused']);
  return session.id;
 }
 const first=await saved(f,id),local=await revise(id,[9]),localRun=await runHost(f,local);
 assert.match(localRun.reason,/已完成/);
 const reviews=localRun.seen.filter(step=>step.call==='review');
 assert.equal(reviews.length,1);
 assert.ok(reviews[0].instructions.includes('允许清单内画幅（9、10、11）'));
 assert.ok(localRun.seen.every(step=>!step.call.endsWith('Repair')));
 const localDoc=await saved(f,local),unaffected=`frameVerdict:${first.dag.order[29]}`;
 assert.deepEqual(localDoc.dag.products[unaffected],first.dag.products[unaffected]);
 const batch=await revise(local,Array.from({length:15},(_,index)=>index)),batchRun=await runHost(f,batch);
 assert.match(batchRun.reason,/已完成/);
 assert.equal(batchRun.seen.filter(step=>step.call==='review').length,1);
 assert.ok(batchRun.seen.every(step=>!step.call.endsWith('Repair')));
 assert.deepEqual((await saved(f,batch)).dag.products[unaffected],first.dag.products[unaffected]);
 assert.deepEqual(await jobs(f,batch),[]);
});

test('a finished active story reports completion when pause is unavailable',async t=>{
 const {completedStory}=await import('./fixtures/production-dag-story.mjs');
 const f=await setup(t),{id}=await completedStory(f,{length:4});
 await assert.rejects(f.cli(['stories','pause',id]),error=>error.details.status===409);
 assert.deepEqual(await f.cli(['stories','work',id]),{steps:[],reason:'故事已完成。',completed:true});
 assert.equal(await f.app.services.database.prepare("SELECT request_id FROM reader_commands WHERE session_id=? AND action='cli-hold'").bind(id).first(),null);
 assert.equal((await f.cli(['stories','get',id])).lifecycle.control,'active');
 assert.deepEqual(await jobs(f,id),[]);
});

test('cross-surface queue controls persist and host completion leaves the reader control in place',async t=>{
 const f=await setup(t),id=await f.create();
 assert.equal((await f.cli(['stories','stop',id])).session.lifecycle.control,'stopped');
 assert.equal((await f.cli(['stories','get',id])).lifecycle.control,'stopped');
 assert.equal((await f.cli(['stories','run',id])).reason,'paused');
 assert.ok((await f.cli(['stories','work',id])).steps.length);
 await f.restart();
 assert.equal((await f.cli(['stories','get',id])).lifecycle.control,'stopped');
 assert.equal((await f.json(`sessions/${id}/production-control`,'POST',{action:'resume'})).lifecycle.control,'active');
 await assert.rejects(f.cli(['stories','work',id]),/暂停或停止/);
 assert.equal((await f.json(`sessions/${id}/production-control`,'POST',{action:'pause'})).lifecycle.control,'paused');
 assert.match((await runHost(f,id)).reason,/已完成/);
 const view=await f.cli(['stories','get',id]);
 assert.equal(view.lifecycle.phase,'completed');
 assert.equal(view.lifecycle.control,'paused');
});

test('reader can discard an unfinished host landscape set without changing the story control',async t=>{
 const {completedStory}=await import('./fixtures/production-dag-story.mjs');
 const f=await setup(t),{id}=await completedStory(f,{length:4});
 const route=`sessions/${id}/landscape`;
 const {startToken}=await f.cli(['api','GET','reader/'+route]);
 const started=await f.cli(['api','POST','reader/'+route],{startToken,drawBy:'host',artStyle:'watercolor'});
 assert.equal(started.hostWaitingPage,1);
 await assert.rejects(f.cli(['api','POST','reader/'+route],{printId:started.printId,control:'resume'}),error=>error.details.status===409);
 const dismissed=await f.json(route,'POST',{discardPrintId:started.printId});
 assert.equal(dismissed.printId,undefined);
 assert.equal((await f.cli(['stories','get',id])).lifecycle.control,'active');
 assert.deepEqual(await f.cli(['stories','work',id]),{steps:[],reason:'故事已完成。',completed:true});
 assert.deepEqual(await jobs(f,id),[]);
});

test('reader pause can preempt CLI scope while resume waits for that scope to exit',async t=>{
 const f=await setup(t),id=await f.create(),production=f.app.services.production;
 const scope=await production.beginCliRun(f.app.services.ownerId,id,true);
 try{
  const paused=await f.json(`sessions/${id}/production-control`,'POST',{action:'pause'});
  assert.equal(paused.lifecycle.control,'paused');
  const resume=await f.request(`sessions/${id}/production-control`,'POST',{action:'resume'});
  assert.equal(resume.status,409);
  assert.match((await resume.json()).error,/正在由 CLI 制作/);
  assert.equal((await f.cli(['stories','get',id])).lifecycle.control,'paused');
 }finally{scope.finish('hold');}
 const resumed=await f.json(`sessions/${id}/production-control`,'POST',{action:'resume'});
 assert.equal(resumed.lifecycle.control,'active');
 assert.equal(await f.app.services.database.prepare("SELECT request_id FROM reader_commands WHERE session_id=? AND action='cli-hold'").bind(id).first(),null);
});

test('DAG 25 and 56: automatic length receives a real frame-count check through the host contract',async t=>{
 const f=await setup(t);
 const {session}=await f.cli(['stories','create'],{selection:{...storySelection,length:'auto'},intake:false});
 await f.cli(['stories','pause',session.id]);
 const result=await runHost(f,session.id,{until:step=>step.call==='draw'});
 const counts=result.seen.filter(step=>step.call==='frameCheck');
 assert.equal(counts.length,1);
 assert.ok(counts[0].schema.properties.frameCountReview);
 assert.equal(counts[0].input.plan.pages.length,f.control.autoLength);
 const history=await f.cli(['stories','prompts',session.id]);
 assert.ok(history.records.some(item=>item.step==='dag:frameCheck'&&item.model==='host:controlled'));
 const review=await f.cli(['stories','review-history',session.id]);
 assert.ok(review.length>0||review.entries?.length>0);
 assert.deepEqual(await jobs(f,session.id),[]);
});

for(const action of ['pause','stop'])test(`an authorized recovery waits when the reader uses ${action} with the story open`,async t=>{
 const f=await setup(t);
 const id=randomUUID();
 await f.json('sessions','POST',{requestId:id,selection:storySelection});
 await f.demand(id);
 f.control.beforeText=name=>{if(name==='brief')throw Error('controlled recovery case');};
 f.app.startGeneration();
 let failed;
 await until(async()=>{failed=await f.read(id);return failed.lifecycle.faults.some(fault=>fault.state==='pending');});
 const fault=failed.lifecycle.faults.find(fault=>fault.state==='pending');
 const release=f.app.services.production.suspendDispatch();
 try{
  const recovery=await f.cli(['stories','retry',id],{faultId:fault.id});
  assert.ok((await jobs(f,id)).some(job=>job.recovery_id===recovery.requestId&&job.state==='queued'));
  await f.json(`sessions/${id}/production-control`,'POST',{action});
  const calls=f.control.dagCalls.length;
  release();
  await f.app.services.production.tick();
  assert.ok((await jobs(f,id)).some(job=>job.recovery_id===recovery.requestId&&job.state==='queued'));
  assert.equal(f.control.dagCalls.length,calls);
  assert.match((await f.cli(['stories','work',id])).reason,/已有恢复授权/);
  f.control.beforeText=null;
  await f.json(`sessions/${id}/production-control`,'POST',{action:'resume'});
  await until(async()=>{
   const receipt=await f.app.services.database.prepare('SELECT status FROM reader_commands WHERE request_id=?').bind(recovery.requestId).first();
   return receipt?.status==='succeeded';
  });
 }finally{release();}
});

test('host applies edited production, acceptance, style and frame prompts through the formal work offers',async t=>{
 const f=await setup(t),id=await f.create();
 await f.cli(['stories','pause',id]);
 assert.match((await runHost(f,id)).reason,/已完成/);
 const productionPrompt='保留庄周醒后仍有疑问的情节。',acceptancePrompt='明确写出庄周从梦中醒来。';
 const artStylePrompt='以冷灰和淡青的湿水彩表现晨雾。',visual='庄周在柳下醒来，柳枝和淡青薄雾形成前后两层。';
 const edit=async(parent,changes)=>{
  const {token,plan}=await f.cli(['stories','revisions',parent]);
  const {session}=await f.cli(['stories','edit',parent],{token,changes:typeof changes==='function'?changes(plan):changes});
  await f.cli(['stories','continue',session.id,'--paused']);
  return session.id;
 };
 const requirements=await edit(id,{productionPrompt,acceptancePrompt,artStylePrompt});
 const revised=await runHost(f,requirements);
 assert.match(revised.reason,/已完成/);
 const storyboard=revised.seen.find(step=>step.call==='storyboard'),review=revised.seen.find(step=>step.call==='review');
 assert.equal(storyboard.input.productionPrompt,productionPrompt);
 assert.equal(review.input.acceptancePrompt,acceptancePrompt);
 assert.ok(storyboard.input.artDirection.includes(artStylePrompt));
 const frame=await edit(requirements,plan=>{plan.pages[1].prompt=visual;return {plan};});
 const ran=await runHost(f,frame),draws=ran.seen.filter(step=>step.call==='draw');
 assert.deepEqual(draws.map(step=>step.page),[2]);
 assert.ok(draws[0].input.includes(visual));
 assert.ok(draws[0].input.includes(artStylePrompt));
 assert.equal((await saved(f,frame)).plan.pages[1].prompt,visual);
 assert.deepEqual(await jobs(f,frame),[]);
});

test('host submission removes an overlapping unclaimed queue job and resume draws only the missing pages',async t=>{
 const f=await setup(t,{imageWorkers:1}),id=await f.create();
 await f.cli(['stories','pause',id]);
 const {step}=await runHost(f,id,{until:work=>work.call==='draw'});
 assert.equal(step.page,1);
 await f.cli(['stories','resume',id]);
 await f.demand(id);
 const pending=(await jobs(f,id)).find(job=>job.kind==='dag-draw'&&JSON.parse(job.payload).page===0);
 assert.equal(pending?.state,'queued');
 const paused=(await f.cli(['stories','pause',id])).session;
 assert.equal(paused.lifecycle.control,'paused');
 assert.ok((await jobs(f,id)).some(job=>job.id===pending.id&&job.state==='queued'));
 const image=path.join(f.root,'portrait.png'),bytes=createCanvas(54,96).toBuffer('image/png');
 await writeFile(image,bytes);
 await f.cli([...submitArgs(id,step),'--image',image]);
 assert.ok(!(await jobs(f,id)).some(job=>job.id===pending.id));
 const first=(await saved(f,id)).images[0];
 assert.ok(first);
 f.app.startGeneration();
 await f.cli(['stories','resume',id]);
 assert.equal((await f.cli(['run',id,'--timeout','15'])).reason,'completed');
 assert.deepEqual(f.control.calls.map(call=>call.page),[1,2,3]);
 assert.equal((await saved(f,id)).images[0],first);
});
