// 通过 CLI 操作现行制作 DAG 场景。两种执行路径使用独立书库和同一受控回执。
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {readFile,writeFile} from 'node:fs/promises';
import {createCanvas} from '@napi-rs/canvas';
import {unzipSync} from 'fflate';
import {jobs,prepare,runHost,submitArgs} from './fixtures/host-driver.mjs';
import {saved} from './fixtures/production-dag-story.mjs';
import {until} from './fixtures/production.mjs';
import {referenceImageKey} from '../lib/reader-image-assets.ts';

test('DAG 8: editing production and acceptance after the opening batch fences the remaining old work',async t=>{
 const productionPrompt='交代梦醒之后叙事者的犹疑。',acceptancePrompt='开篇交代庄周入梦。';
 const outcomes=[];
 for(const mode of ['host','queue']){
  const f=await prepare(t,mode,{length:25}),{id}=f;
  let batches=0,child;
  if(mode==='host'){
   await f.cli(['stories','pause',id]);
   const {step}=await runHost(f,id,{until:work=>work.call==='storyboard'&&++batches===2});
   assert.equal(step.call,'storyboard');
   const oldResult=await f.planned(JSON.stringify(step.input),step.schema);
   child=await f.edit(id,{productionPrompt,acceptancePrompt});
   await assert.rejects(f.cli(submitArgs(id,step),oldResult),/当前|更新|替换/);
   assert.deepEqual(await jobs(f,child),[]);
  }else{
   const gate=Promise.withResolvers();
   f.control.beforeText=async name=>{if(name==='storyboard'&&++batches===2)await gate.promise;};
   f.app.startGeneration();
   const pending=f.cli(['run',id,'--until','completed','--timeout','15']);
   try{
    await until(()=>batches===2);
    await f.json(`sessions/${id}/production-control`,'POST',{action:'pause'});
    await pending;
    child=await f.edit(id,{productionPrompt,acceptancePrompt});
   }finally{gate.resolve();await pending;}
  }
  assert.notEqual(child,id);
  const compiled=[];
  f.control.beforeText=(name,payload,_schema,result)=>{
   if(name!=='storyboard')return;
   compiled.push({batch:payload.batch,hasOutline:!!result.outline,requirements:payload.productionPrompt});
   if(result.outline)return {...result,outline:{...result.outline,summary:'梦境改变了庄周对醒来以后所见事物的理解。'}};
  };
  const result=await f.drive(child);
  assert.equal(result.lifecycle.phase,'completed');
  assert.equal(result.selection.productionPrompt,productionPrompt);
  assert.equal(result.selection.acceptancePrompt,acceptancePrompt);
  assert.equal(result.story.pages.length,25);
  assert.deepEqual(compiled,[
   {batch:{first:1,last:20},hasOutline:true,requirements:productionPrompt},
   {batch:{first:21,last:25},hasOutline:false,requirements:productionPrompt},
  ]);
  assert.match((await saved(f,child)).dag.outline.summary,/醒来以后/);
  outcomes.push({captions:result.story.pages.map(page=>page.caption),review:result.lifecycle.review});
 }
 assert.deepEqual(outcomes[0],outcomes[1]);
});

test('DAG 17 and 35: an appearance edit redraws the visually present cast, not people only mentioned',async t=>{
 const outcomes=[];
 for(const mode of ['host','queue']){
  const f=await prepare(t,mode),{id}=f;
  f.control.beforeText=(name,_,_schema,result)=>{
   if(name!=='storyboard')return;
   return {...result,characters:[...result.characters,{name:'惠施',aliases:[],text:'战国时宋国人，身穿灰白布衣，神情沉静。'}],
    frames:result.frames.map((frame,index)=>index===1?{...frame,prompt:'惠施穿灰白布衣，独自站在院中，晨光初照，中景。',drawn:['惠施']}
     :{...frame,caption:index===2?'庄周想起惠施说过的话，在柳树下久久沉思。':'庄周想起旧友的一句话，在柳树下久久沉思。'})};
  };
  assert.equal((await f.drive(id)).lifecycle.phase,'completed');
  const prompts=(await f.cli(['stories','prompts',id])).records.filter(record=>record.step==='dag:draw');
  assert.match(prompts[0].record.input,/庄周/);
  assert.doesNotMatch(prompts[0].record.input,/惠施/);
  assert.match(prompts[1].record.input,/惠施/);
  const before=await saved(f,id);
  const child=await f.edit(id,({plan})=>({plan:{...plan,characters:plan.characters.replace('灰白布衣','深蓝长袍')}}));
  const after=await f.drive(child);
  const doc=await saved(f,child),changed=doc.images.flatMap((image,index)=>image===before.images[index]?[]:[index+1]);
  // 同家族的沿用图会改成新版 URL，按产物的绘图输入与提交记录判定重绘。
  const draws=doc.usage.filter(call=>call.step==='dag:draw'&&!call.originId);
  const old=before.dag,renewed=doc.dag.order.flatMap((key,index)=>
   doc.dag.products[`frameImage:${key}`].inputs['characters@drawn']!==old.products[`frameImage:${old.order[index]}`].inputs['characters@drawn']?[index+1]:[]);
  assert.deepEqual(renewed,[2]);
  assert.equal(draws.length,1);
  assert.equal(after.lifecycle.phase,'completed');
  assert.match(doc.plan.characters,/深蓝长袍/);
  assert.ok(changed.includes(2));
  const onlyCaption=await f.edit(child,({plan})=>{
   plan.pages[0].caption+=' 此时惠施的话又浮现在他脑海里。';
   return {plan};
  });
  const mentioned=await f.drive(onlyCaption),mentionedDoc=await saved(f,onlyCaption);
  assert.equal(mentioned.lifecycle.phase,'completed');
  assert.equal(mentionedDoc.usage.filter(call=>call.step==='dag:draw'&&!call.originId).length,0);
  for(const key of doc.dag.order){
   assert.deepEqual(mentionedDoc.dag.frames[key].drawn,doc.dag.frames[key].drawn);
   assert.deepEqual(mentionedDoc.dag.products[`frameImage:${key}`],doc.dag.products[`frameImage:${key}`]);
  }
  outcomes.push({plan:mentionedDoc.plan,renewed,review:after.lifecycle.review});
 }
 assert.deepEqual(outcomes[0],outcomes[1]);
});

test('DAG 18: approval of a blocked conclusion expires when its acceptance input changes',async t=>{
 const outcomes=[];
 for(const mode of ['host','queue']){
  const f=await prepare(t,mode,{acceptancePrompt:'保留庄周入梦。'}),{id}=f;
  f.control.beforeText=name=>name==='review'?{
   issues:[],storyIssues:[{page:1,category:'caption',problem:'第一幅没有交代入梦。',instruction:'交代入梦的起点。',requiresReplan:false}],
   acceptanceResults:[{criterion:1,status:'failed',pages:[1],evidence:'第一幅没有交代入梦。'}],
  }:undefined;
  const blocked=await f.drive(id);
  assert.ok(blocked.reviewOverride?.faultId);
  await f.cli(['stories','override',id],{faultId:blocked.reviewOverride.faultId,ending:'default'});
  assert.equal((await f.drive(id)).lifecycle.phase,'completed');
  const child=await f.edit(id,{acceptancePrompt:'保留庄周醒来。'});
  const before=await f.details(child);
  assert.notEqual(before.lifecycle.review,'approved');
  assert.equal((await f.cli(['stories','review-history',child])).overridden,false);
  const after=await f.drive(child);
  assert.equal(after.lifecycle.review,'attention');
  assert.ok(after.reviewOverride?.faultId);
  outcomes.push({phase:after.lifecycle.phase,review:after.lifecycle.review,attention:after.lifecycle.reviewAttention.map(item=>item.reason)});
 }
 assert.deepEqual(outcomes[0],outcomes[1]);
});

test('DAG 26 and phase 0: both executors recover the text and image when earlier inputs return',async t=>{
 const outcomes=[];
 for(const mode of ['host','queue']){
  const f=await prepare(t,mode),{id}=f;
  const initial=await f.drive(id),original=await saved(f,id);
  const image=async(version,doc)=>Buffer.from((await f.media.get(referenceImageKey(version,doc.images[1]))).body);
  const originalImage=await image(id,original);
  const tinted=createCanvas(54,96),context=tinted.getContext('2d');
  context.fillStyle='navy';context.fillRect(0,0,54,96);
  const changedImage=tinted.toBuffer('image/png');
  f.control.beforeText=(name,_,_schema,result)=>name==='storyboard'?{...result,
   outline:{...result.outline,summary:'庄周不确定自己是梦见蝴蝶，还是蝴蝶梦见了自己。'},
   frames:result.frames.map(frame=>frame.number===2?{...frame,prompt:frame.prompt+' 此处改为雨夜。'}:frame),
  }:undefined;
  const changed=await f.edit(id,{productionPrompt:'突出人物在梦里看到的变化。'});
  f.control.portraitForPage=()=>changedImage.toString('base64');
  if(mode==='host'){
   await f.cli(['stories','continue',changed,'--paused']);
   await runHost(f,changed,{portraitForPage:()=>changedImage});
  }
  assert.equal((await f.drive(changed)).lifecycle.phase,'completed');
  const other=await saved(f,changed);
  assert.notDeepEqual(other.dag.outline,original.dag.outline);
  assert.deepEqual(await image(changed,other),changedImage);
  const invoked=[],draws=f.control.calls.length;
  f.control.beforeText=name=>{invoked.push(name);};
  const restored=await f.edit(changed,{productionPrompt:initial.selection.productionPrompt});
  let offered,seen;
  if(mode==='host'){
   await f.cli(['stories','continue',restored,'--paused']);
   offered=(await f.cli(['stories','work',restored])).steps.map(step=>step.call);
   seen=(await runHost(f,restored)).seen.map(step=>step.call);
  }else await f.drive(restored);
  assert.equal((await f.details(restored)).lifecycle.phase,'completed');
  assert.equal(f.control.calls.length,draws);
  assert.ok(invoked.every(call=>['review','reflection'].includes(call)),JSON.stringify(invoked));
  const savedAgain=await saved(f,restored);
  assert.deepEqual(savedAgain.dag.outline,original.dag.outline);
  assert.deepEqual(await image(restored,savedAgain),originalImage);
  const performed=savedAgain.usage.filter(entry=>!entry.originId).map(entry=>entry.step.replace('dag:',''));
  assert.ok(performed.every(call=>['review','ending'].includes(call)),JSON.stringify(performed));
  if(offered){
   assert.deepEqual(offered,performed.slice(0,offered.length));
   assert.deepEqual(seen,performed);
  }
  outcomes.push({outline:savedAgain.dag.outline,rendered:savedAgain.images.filter(Boolean).length,performed});
 }
 assert.deepEqual(outcomes[0],outcomes[1]);
});

test('DAG 18: a local release survives an unrelated edit and is replaced when its own caption changes',async t=>{
 for(const mode of ['host','queue']){
  const f=await prepare(t,mode),{id}=f;
  f.control.beforeText=name=>name==='review'?{issues:[{
   page:2,category:'caption',problem:'第二幅没有交代庄周醒来。',instruction:'补写醒来动作。',requiresReplan:false,
  }]}:undefined;
  const blocked=await f.drive(id);
  await f.cli(['stories','override',id],{faultId:blocked.reviewOverride.faultId,ending:'default'});
  assert.equal((await f.drive(id)).lifecycle.phase,'completed');
  const baseline=(await saved(f,id)).dag,target=`frameVerdict:${baseline.order[1]}`;
  assert.equal(baseline.products[target].overridden,true);
  f.control.beforeText=undefined;
  const outside=await f.edit(id,({plan})=>{
   plan.pages[3].caption='庄周起身望向院里的柳树，仍然沉浸在方才的梦中。';
   return {plan};
  });
  assert.equal((await f.drive(outside)).lifecycle.phase,'completed');
  assert.deepEqual((await saved(f,outside)).dag.products[target],baseline.products[target]);
  const adjusted=await f.edit(outside,({plan})=>{
   plan.pages[1].caption='庄周睁开眼，认出了身旁的柳荫和石凳。';
   return {plan};
  });
  assert.equal((await f.drive(adjusted)).lifecycle.phase,'completed');
  const reviewed=(await saved(f,adjusted)).dag.products[target];
  assert.equal(reviewed.outcome,'pass');
  assert.equal(reviewed.overridden,undefined);
  assert.notEqual(reviewed.inputs['scene@window'],baseline.products[target].inputs['scene@window']);
 }
});

test('DAG 33 and 34: CLI previews lost redraw notes and retains untouched identities through merge and split',async t=>{
 const outcomes=[];
 for(const mode of ['host','queue']){
  const f=await prepare(t,mode,{length:6});
  assert.equal((await f.drive(f.id)).lifecycle.phase,'completed');
  const manual='庄周醒来以后记得蝴蝶绕过院中的柳树。';
  const edited=await f.edit(f.id,({plan})=>{plan.pages[1].caption=manual;return {plan};});
  assert.equal((await f.drive(edited)).lifecycle.phase,'completed');
  const id=await f.edit(edited,{redrawPages:[2,3,4,6],redrawNotes:{2:'保留第二幅晨光',3:'第三幅用晨光',4:'第四幅用阴天',6:'第六幅用夜色'}});
  assert.equal((await f.drive(id)).lifecycle.phase,'completed');
  const before=(await saved(f,id)).dag;
  const changes={structureEdits:[
   {from:3,to:4,scenes:[{caption:'庄周把梦里的前因后果合在一次交谈中说清。'}]},
   {from:6,to:6,scenes:[{caption:'庄周先向同伴道谢，说出心里的想法。'},{caption:'同伴递过旧物，二人终于相视一笑。'}]},
  ]};
  const preview=await f.cli(['api','POST',`reader/sessions/${id}/revisions/preview`],{token:(await f.revisions(id)).token,changes});
  assert.deepEqual(preview.droppedRedrawNotePages,[3,4,6]);
  const child=await f.edit(id,changes);
  const after=await f.drive(child),doc=await saved(f,child);
  assert.deepEqual(doc.dag.order.filter(key=>before.order.includes(key)),[before.order[0],before.order[1],before.order[4]]);
  assert.equal(doc.dag.order.length,6);
  assert.equal(doc.dag.frames[before.order[1]].scene,manual);
  assert.equal(doc.dag.frames[before.order[1]].redrawNote,'保留第二幅晨光');
  assert.ok(doc.dag.order.filter(key=>key!==before.order[1]).every(key=>!doc.dag.frames[key].redrawNote));
  assert.equal(after.lifecycle.phase,'completed');
  const productionPrompt='按故事底稿重新组织因果与动作。';
  const handEdit=await f.cli(['api','POST',`reader/sessions/${child}/revisions/preview`],{
   token:(await f.revisions(child)).token,changes:{productionPrompt},
  });
  assert.deepEqual(handEdit.lostHandEdits,[{page:2,caption:manual},...[3,5,6].map(page=>({page,caption:doc.plan.pages[page-1].caption}))]);
  await assert.rejects(f.edit(child,{productionPrompt}),/第 2、3、5、6 幅.*手改/);
  assert.equal((await f.details(child)).story.pages[1].caption,manual);
  const confirmed=await f.edit(child,{productionPrompt,confirmHandEditLoss:true});
  const final=await f.drive(confirmed);
  assert.equal(final.lifecycle.phase,'completed');
  assert.notEqual(final.story.pages[1].caption,manual);
  outcomes.push({plan:doc.plan,review:after.lifecycle.review,final:final.story.pages.map(page=>page.caption)});
 }
 assert.deepEqual(outcomes[0],outcomes[1]);
});

test('DAG 47 and 48: a moved reveal blocks drawing and an ending-only edit leaves frame verdicts and images intact',async t=>{
 const outcomes=[];
 for(const mode of ['host','queue']){
  const f=await prepare(t,mode,{length:6,acceptancePrompt:'结语呼应开篇。'}),{id}=f;
  await f.drive(id);
  const original=await saved(f,id),ending='他醒来以后，愿意让疑问留在心里。';
  f.control.beforeText=(name,input)=>{
   if(name!=='review')return;
   assert.equal(input.plan.reflection,ending);
   assert.equal(input.acceptancePrompt,'结语呼应开篇。');
   return {issues:[],acceptanceResults:[{criterion:1,status:'passed',pages:[0,1],evidence:'结语保留了开篇关于梦境的疑问。'}]};
  };
  const endingId=await f.edit(id,({plan})=>({plan:{...plan,reflection:ending}}));
  const edited=await f.drive(endingId),done=await saved(f,endingId);
  assert.equal(edited.lifecycle.phase,'completed');
  assert.equal(done.dag.ending.confirmed.ending,ending);
  assert.equal(edited.story.reflection,ending);
  assert.deepEqual(done.dag.verdicts['narrativeVerdict:'].acceptance[0].pages,[0,1]);
  const frameVerdicts=doc=>doc.dag.order.map(key=>doc.dag.products[`frameVerdict:${key}`]);
  assert.deepEqual(frameVerdicts(done),frameVerdicts(original));
  assert.notEqual(done.dag.products['narrativeVerdict:'].inputs.endingConfirmed,original.dag.products['narrativeVerdict:'].inputs.endingConfirmed);
  assert.equal(done.usage.filter(call=>call.step==='dag:review'&&!call.originId).length,1);
  assert.equal(done.usage.filter(call=>call.step==='dag:draw'&&!call.originId).length,0);
  f.control.beforeText=(name,payload)=>name==='review'&&payload.plan.pages[0].caption.includes('隐藏的身份')?{
   issues:[],storyIssues:[{page:1,category:'caption',problem:'开篇已揭示身份。',instruction:'结尾再揭示身份。',requiresReplan:false}],
   acceptanceResults:[{criterion:1,status:'failed',pages:[1],evidence:'第一幅已说出身份。'}],
  }:undefined;
  const moved=await f.edit(endingId,({plan})=>{
   [plan.pages[0],plan.pages[4]]=[plan.pages[4],plan.pages[0]];
   plan.pages[0].caption='他在开篇就直接说出了自己隐藏的身份。';
   return {plan,acceptancePrompt:'结尾才揭示身份'};
  });
  assert.equal((await f.drive(moved)).lifecycle.review,'attention');
  const blocked=await saved(f,moved);
  assert.deepEqual(blocked.dag.verdicts['narrativeVerdict:'].acceptance.map(({status,pages})=>[status,pages]),[['failed',[1]]]);
  assert.equal(blocked.usage.filter(call=>call.step==='dag:draw'&&!call.originId).length,0);
  assert.equal(blocked.plan.reflection,ending);
  outcomes.push({review:edited.lifecycle.review,ending,blocked:blocked.dag.verdicts['narrativeVerdict:'].outcome});
 }
 assert.deepEqual(outcomes[0],outcomes[1]);
});

test('DAG 24, 57 and 59: optional landscape issues preserve portrait export and the original set survives redraw',async t=>{
 const outcomes=[];
 for(const mode of ['host','queue']){
  const f=await prepare(t,mode,{length:8}),{id}=f;
  const portrait=await f.drive(id);
  assert.equal(portrait.lifecycle.phase,'completed');
  const route=`sessions/${id}/landscape`,status=()=>f.json(route);
  const file=path.join(f.root,'landscape.png');
  const source=await f.media.get(referenceImageKey(id,portrait.story.pages[7].image));
  let request;
  let remaining;
  if(mode==='host'){
   await f.cli(['api','POST','reader/'+route],{startToken:(await status()).startToken,drawBy:'host'});
   await writeFile(file,createCanvas(96,64).toBuffer('image/png'));
   const {steps}=await f.cli(['stories','work',id]);
   for(const step of steps.slice(0,7))await f.cli([...submitArgs(id,step),'--image',file]);
   remaining=steps[7];
   request=remaining.input;
   assert.deepEqual(await readFile(remaining.referenceFiles[0]),Buffer.from(source.body));
   await writeFile(file,createCanvas(96,96).toBuffer('image/png'));
   await assert.rejects(f.cli([...submitArgs(id,remaining),'--image',file]),/3∶2/);
   assert.equal((await status()).hostWaitingPage,8);
  }else{
   f.control.beforeImage=call=>{if(call.landscape&&call.page===7)throw Error('controlled landscape failure');};
   await f.json(route,'POST',{startToken:(await status()).startToken});
   await until(async()=>(await status()).state==='partial',15000);
   assert.deepEqual((await status()).failed,[8]);
   const call=f.control.calls.find(item=>item.landscape&&item.page===7);
   request=call.prompt;
   assert.equal(call.reference,Buffer.from(source.body).toString('base64'));
  }
  assert.match(request,/3:2 landscape/);
  assert.ok(!request.includes(portrait.story.pages[7].caption));
  assert.ok(!request.includes(portrait.selection.productionPrompt));
  assert.equal((await f.details(id)).lifecycle.phase,'completed');
  const output=path.join(f.root,'portrait.zip');
  await f.cli(['export',id,'--format','zip','--allow-unsigned','--output',output]);
  const fileCount=Object.keys(unzipSync(await readFile(output))).filter(name=>name.startsWith('图片/')).length;
  assert.equal(fileCount,8);
  if(mode==='host'){
   await writeFile(file,createCanvas(96,64).toBuffer('image/png'));
   await f.cli([...submitArgs(id,remaining),'--image',file]);
  }else{
   f.control.beforeImage=undefined;
   const count=f.control.calls.length;
   await f.json(route,'POST',{retryToken:(await status()).retryToken});
   await until(async()=>(await status()).state==='completed',15000);
   assert.deepEqual(f.control.calls.slice(count).map(call=>[call.landscape,call.page]),[[true,7]]);
  }
  const complete=await status();
  if(mode==='host'){
   await f.app.services.media.delete(referenceImageKey(id,complete.images[7]));
   assert.equal((await status()).hostWaitingPage,8);
   const missing=path.join(f.root,'portrait-after-loss.zip');
   await f.cli(['export',id,'--format','zip','--allow-unsigned','--output',missing]);
   assert.equal(Object.keys(unzipSync(await readFile(missing))).filter(name=>name.startsWith('图片/')).length,8);
   const {steps:[target]}=await f.cli(['stories','work',id]);
   assert.equal(target.page,8);
   await f.cli([...submitArgs(id,target),'--image',file]);
  }
  const original=(await status()).images;
  assert.equal(original.length,8);
  const child=await f.edit(id,{redrawPages:[8]});
  const result=await f.drive(child);
  assert.equal(result.lifecycle.phase,'completed');
  const revised=path.join(f.root,'revised-portrait.zip');
  await f.cli(['export',child,'--format','zip','--allow-unsigned','--output',revised]);
  assert.equal(Object.keys(unzipSync(await readFile(revised))).filter(name=>name.startsWith('图片/')).length,8);
  assert.equal((await saved(f,child)).usage.filter(call=>call.step==='dag:draw'&&!call.originId).length,1);
  const [inherited]=await f.cli(['api','GET',`reader/sessions/${child}/landscape/sets`]);
  assert.deepEqual(inherited.images,original);
  const printed=await f.json(`sessions/${child}/export?layout=landscape&setId=${inherited.id}`);
  assert.deepEqual(printed.images,original);
  assert.ok((await jobs(f,child)).every(job=>job.kind!=='landscape-print'));
  outcomes.push({fileCount,request,sourceBytes:await Promise.all(original.map(url=>f.media.get(referenceImageKey(id,url)).then(asset=>asset?.body))),
   review:result.lifecycle.review});
 }
 assert.deepEqual(outcomes[0],outcomes[1]);
});
