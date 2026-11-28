// 用正式入口比较修订前后保留的产物、执行顺序与续作边界。
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,rm,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {createCanvas} from '@napi-rs/canvas';
import {compareExecutors,currentPromptRecords,jobs,runHost,source,storySelection,submitArgs} from './fixtures/host-driver.mjs';
import {saved} from './fixtures/production-dag-story.mjs';
import {until} from './fixtures/production.mjs';
import {referenceImageKey} from '../lib/reader-image-assets.ts';

const bytes=async(f,id,image)=>Buffer.from((await f.media.get(referenceImageKey(id,image))).body);
const mediaKeys=doc=>doc.images.map(image=>referenceImageKey(doc.id,image));
const visual='庄周倚在半开的木门旁，蝴蝶停在窗槛，斜阳把影子留在木地板上。';
const caption='庄周睁开眼，认出了身旁的柳荫和石凳。';
const reviewCalls=steps=>steps.filter(record=>record.step==='dag:review');
const oneIssue=(page,category,requiresReplan=false)=>({page,category,requiresReplan,problem:'庄周醒来的位置没有说明。',instruction:'补写醒来时的动作和位置。'});

async function pauseAfterTwoPictures(f,host){
 const {id}=f;
 if(host){
  await f.cli(['stories','pause',id]);
  assert.equal((await runHost(f,id,{until:step=>step.call==='draw'&&step.page===3})).step.page,3);
  return;
 }
 f.control.hold=true;
 f.app.startGeneration();
 const pending=f.cli(['run',id,'--timeout','15']);
 try{
  await until(()=>f.control.calls.some(call=>call.page===0));
  f.control.calls.find(call=>call.page===0).resolve();
  await until(()=>f.control.calls.some(call=>call.page===1));
  await f.json(`sessions/${id}/production-control`,'POST',{action:'pause'});
  assert.equal((await pending).reason,'paused');
 }finally{
  f.control.hold=false;
  for(const call of f.control.calls)call.resolve();
  await pending;
 }
 await until(async()=>(await saved(f,id)).images.filter(Boolean).length===2);
}

test('DAG 1, 2 and 14: replacement and saved setup remain at confirmation',async t=>{
 await compareExecutors(t,{productionPrompt:''},async(f,host)=>{
  const {id}=f;
  await pauseAfterTwoPictures(f,host);
  assert.equal((await f.details(id)).lifecycle.control,'paused');
  const original=await saved(f,id),{session:draft}=await f.cli(['stories','reselect',id]);
  const otherSource={...source,sectionId:'zhuangzi-03',firstUnit:'zhuangzi-03-002',lastUnit:'zhuangzi-03-008'};
  const {session:staged}=await f.cli(['stories','setup',draft.id],{
   generation:draft.intake.generation,action:'conditions',conditions:{bookId:'zhuangzi',theme:'循理而行',source:otherSource,
    sourceCard:{title:'庖丁解牛',description:'庖丁给文惠君解牛，刀声合于古乐。文惠君由他的解释领会养生。'},
    productionPrompt:'',
   },
  });
  const next=(await f.cli(['stories','replace',id,draft.id],{...staged.intake.selected,generation:staged.intake.generation})).id;
  await f.cli(['stories','pause',next]);
  const preparing=await f.details(next),settings={
   artStyle:'ink-pencil',narrativeDetail:'balanced',length:'auto',productionPrompt:preparing.selection.productionPrompt,acceptancePrompt:'',
  };
  assert.equal(preparing.selection.productionPrompt??'','');
  const {session:edited}=await f.cli(['stories','setup',next],{generation:preparing.intake.generation,
   action:'draft',draftToken:preparing.intake.draftToken,requirementsEdited:{acceptancePrompt:true},settings,
  });
  f.control.dagCalls.length=0;
  if(host)assert.match((await runHost(f,next)).reason,/等待读者确认/);
  else{
   await f.cli(['stories','resume',next]);
   const result=await f.cli(['run',next,'--until','prepared','--timeout','15']);
   assert.ok(['prepared','already_prepared'].includes(result.reason),result.reason);
  }
  const view=await f.details(next);
  assert.equal(view.intake.phase,'confirming');
  assert.equal(view.lifecycle.phase,'confirmation');
  assert.equal(view.intake.draft.acceptancePrompt,'');
  assert.equal(view.intake.draft.artStyle,edited.intake.draft.artStyle);
  assert.equal(view.selection.source.sectionId,otherSource.sectionId);
  assert.deepEqual((await saved(f,id)).images,original.images);
  assert.ok(f.control.recommendations.some(call=>call.chosenStory==='庖丁解牛'));
  assert.match(view.frameRecommendation.requirements.productionPrompt,/庖丁解牛/);
  assert.match(view.frameRecommendation.requirements.acceptancePrompt,/庖丁解牛/);
  assert.equal(view.intake.draft.productionPrompt,view.frameRecommendation.requirements.productionPrompt);
  assert.deepEqual(f.control.dagCalls,[]);
  assert.equal((await jobs(f,next)).some(job=>['storyboard','draw'].includes(JSON.parse(job.payload).work?.call)),false);
  const productionPrompt='重点交代庖丁停刀观察的原因。';
  const {session:refresh}=await f.cli(['stories','setup',next],{generation:view.intake.generation,
   action:'recommend',draftToken:view.intake.draftToken,requirementsEdited:{productionPrompt:true},
   settings:{...settings,productionPrompt},
  });
  assert.equal(refresh.intake.phase,'preparing');
  assert.equal(refresh.intake.draft.productionPrompt,productionPrompt);
  if(host)assert.match((await runHost(f,next)).reason,/等待读者确认/);
  else assert.equal((await f.cli(['run',next,'--until','prepared','--timeout','15'])).reason,'prepared');
  const refreshed=await f.details(next);
  assert.equal(refreshed.lifecycle.phase,'confirmation');
  assert.equal(refreshed.intake.draft.productionPrompt,productionPrompt);
  assert.equal(refreshed.intake.draft.acceptancePrompt,'');
  assert.equal((await currentPromptRecords(f,next)).some(record=>['dag:storyboard','dag:draw'].includes(record.step)),false);
  return {draft:refreshed.intake.draft,estimate:refreshed.frameRecommendation.count,phase:refreshed.lifecycle.phase};
 });
});

test('DAG 3 and 16: acceptance and caption each run one scoped review without redrawing',async t=>{
 await compareExecutors(t,{},async(f)=>{
  const {id}=f;
  await f.drive(id);
  const original=await saved(f,id);
  const acceptance=await f.edit(id,{acceptancePrompt:'开篇交代庄周入梦。'});
  assert.notEqual((await f.details(acceptance)).lifecycle.review,'approved');
  assert.deepEqual(await jobs(f,acceptance),[]);
  assert.equal((await f.drive(acceptance)).lifecycle.phase,'completed');
  const edited=await f.edit(acceptance,({plan})=>{plan.pages[1].caption=caption;return {plan};});
  assert.equal((await f.drive(edited)).lifecycle.phase,'completed');
  const result=await saved(f,edited),scopes=[];
  for(const [version,allowed] of [[acceptance,'1、2、3、4'],[edited,'1、2、3']]){
   const steps=await currentPromptRecords(f,version),reviews=reviewCalls(steps);
   assert.equal(reviews.length,1);
   if(version===edited)assert.match(reviews[0].record.instructions,new RegExp(`允许清单内画幅（${allowed}）`));
   assert.equal(steps.some(record=>record.step==='dag:draw'),false);
   scopes.push(reviews[0].record.instructions);
  }
  assert.deepEqual(result.dag.order,original.dag.order);
  assert.deepEqual(mediaKeys(result),mediaKeys(original));
  assert.equal(result.plan.pages[1].caption,caption);
  assert.equal(result.plan.pages[1].prompt,original.plan.pages[1].prompt);
  return {plan:result.plan,scopes};
 });
});

test('DAG 4 and 9: ordinary redraw and first-frame replacement preserve or invalidate the required dependencies',async t=>{
 await compareExecutors(t,{},async(f,host)=>{
  const {id}=f;
  await pauseAfterTwoPictures(f,host);
  const partial=await saved(f,id),firstKey=partial.dag.order[0];
  assert.ok(partial.dag.frames[firstKey].image);
  const secondKey=partial.dag.order[1];
  assert.ok(partial.dag.frames[secondKey].image);
  assert.equal(partial.dag.frames[partial.dag.order[2]].image,undefined);
  const revised=await f.edit(id,({plan})=>{plan.pages[1].prompt=visual;return {plan};});
  assert.deepEqual(await jobs(f,revised),[]);
  assert.equal((await f.drive(revised)).lifecycle.phase,'completed');
  const current=await saved(f,revised);
  assert.deepEqual(await bytes(f,revised,current.images[0]),await bytes(f,id,partial.images[0]));
  const continued=await currentPromptRecords(f,revised);
  assert.match(reviewCalls(continued)[0].record.instructions,/允许清单内画幅（1、2、3）/);
  assert.deepEqual(continued.filter(record=>record.step==='dag:draw').map(record=>Number(record.record.input.match(/Scene (\d+):/)[1])),[2,3,4]);
  assert.notDeepEqual(current.dag.products[`frameImage:${secondKey}`].inputs,partial.dag.products[`frameImage:${secondKey}`].inputs);
  const ordinary=await f.edit(revised,{redrawPages:[3],redrawNotes:{3:'让画面有斜阳。'}});
  assert.equal((await f.drive(ordinary)).lifecycle.phase,'completed');
  const ordinaryDoc=await saved(f,ordinary),ordinarySteps=await currentPromptRecords(f,ordinary);
  assert.deepEqual(ordinaryDoc.plan,current.plan);
  assert.deepEqual(ordinaryDoc.dag.products[`frameVerdict:${current.dag.order[2]}`],current.dag.products[`frameVerdict:${current.dag.order[2]}`]);
  assert.deepEqual(ordinarySteps.map(record=>record.step),['dag:draw']);
  assert.match(ordinarySteps[0].record.input,/斜阳/);
  const canvas=createCanvas(54,96),ctx=canvas.getContext('2d');
  ctx.fillStyle='#3a414f';ctx.fillRect(0,0,54,96);
  const cover=canvas.toBuffer('image/png'),name=path.join(f.root,'new-cover.png');
  await writeFile(name,cover);
  const replaced=async pages=>(await f.cli(['stories','edit',ordinary,'--cover',name],{token:(await f.revisions(ordinary)).token,changes:{redrawPages:pages}})).session.id;
  const firstOnly=await replaced([1]),firstOnlyDoc=await saved(f,firstOnly);
  assert.deepEqual(await bytes(f,firstOnly,firstOnlyDoc.images[0]),cover);
  assert.deepEqual(mediaKeys(firstOnlyDoc).slice(1),mediaKeys(ordinaryDoc).slice(1));
  assert.equal((await f.details(firstOnly)).lifecycle.phase,'completed');
  assert.deepEqual(await currentPromptRecords(f,firstOnly),[]);
  const all=(await f.cli(['stories','edit',firstOnly,'--cover',name],{token:(await f.revisions(firstOnly)).token,
   changes:{redrawPages:[1,2,3,4]}})).session.id;
  const before=f.control.calls.length;
  assert.equal((await f.drive(all)).lifecycle.phase,'completed');
  const allDoc=await saved(f,all),renders=(await currentPromptRecords(f,all)).filter(record=>record.step==='dag:draw');
  assert.equal(renders.length,3);
  for(const [index,record] of renders.entries())assert.match(record.record.input,new RegExp(`Scene ${index+2}:`));
  if(!host)assert.ok(f.control.calls.slice(before).every(call=>call.reference===cover.toString('base64')));
  assert.deepEqual(await bytes(f,all,allDoc.images[0]),cover);
  const rerendered=await f.edit(all,{redrawPages:[1,2,3,4]});
  if(host){
   await f.cli(['stories','continue',rerendered,'--paused']);
   assert.deepEqual((await f.cli(['stories','work',rerendered])).steps.map(step=>step.page),[1]);
   await runHost(f,rerendered,{until:step=>step.call==='draw'&&step.page!==1,portraitForPage:()=>cover});
   const references=(await f.cli(['stories','work',rerendered])).steps.flatMap(step=>step.referenceFiles);
   assert.equal(references.length,3);
   const generatedFirst=(await saved(f,rerendered)).images[0];
   for(const filename of references)assert.deepEqual(await bytes(f,rerendered,generatedFirst),await readFile(filename));
   await f.drive(rerendered);
  }else{
   const begin=f.control.calls.length;
   f.control.hold=true;
   const running=f.drive(rerendered);
   try{
    await until(()=>f.control.calls.length>begin);
    const [first]=f.control.calls.slice(begin);
    assert.deepEqual(f.control.calls.slice(begin).map(call=>call.page),[0]);
    f.control.hold=false;
    first.resolve();
    await running;
    assert.equal(f.control.calls.length-begin,4);
    assert.ok(f.control.calls.slice(begin+1).every(call=>call.reference===first.bytes));
   }finally{
    f.control.hold=false;
    for(const call of f.control.calls)call.resolve();
    await running;
   }
  }
  assert.equal((await f.details(rerendered)).lifecycle.phase,'completed');
  return {ordinary:ordinaryDoc.plan,rendered:renders.map(record=>record.record.input),referenced:allDoc.dag.order.map(key=>allDoc.dag.products[`frameImage:${key}`].inputs)};
 });
});

test('DAG 6, 13 and 15: stale reviews cannot authorize a revision, and rename and equivalent settings do not replace it',async t=>{
 for(const [origin,changes,first] of [
  ['running',{productionPrompt:'突出庄周醒来的动作。'},'prepareBrief'],
  ['running',{artStyle:'watercolor'},'restyle'],
  ['paused',{acceptancePrompt:'保留醒来时的动作。'},'review'],
  ['completed',{acceptancePrompt:'保留醒来时的动作。'},'review'],
 ]){
  await t.test(`${origin} → ${first}`,async branch=>compareExecutors(branch,{},async(f,host)=>{
   const {id}=f;
   let release,pending,submission,parent=id;
   let begun=false;
   try{
    if(origin==='completed')await f.drive(id);
    else if(host){
     await f.cli(['stories','pause',id]);
     const {step}=await runHost(f,id,{until:step=>step.call==='review'});
     assert.equal(step.call,'review');
     const result=await f.planned(JSON.stringify(step.input),step.schema);
     submission=()=>f.cli(submitArgs(id,step),result);
    }else{
     const gate=Promise.withResolvers();
     release=gate.resolve;
     f.control.beforeText=async name=>{if(name==='review'){begun=true;await gate.promise;}};
     f.app.startGeneration();
     pending=f.cli(['run',id,'--timeout','15']);
     await until(()=>begun);
     await f.json(`sessions/${id}/production-control`,'POST',{action:'pause'});
     await pending;
    }
    if(origin==='running'){
     const snapshot=await f.revisions(id);
     const oldControl=(await f.details(id)).lifecycle.control;
     const rename=await f.cli(['stories','rename',id,'--title','同一版本的新标题']);
     assert.equal(rename.id,id);
     assert.equal((await f.revisions(id)).token,snapshot.token);
     const equivalent=await f.edit(id,{productionPrompt:` ${(await f.details(id)).selection.productionPrompt??''} `});
     assert.equal(equivalent,id);
     assert.equal((await f.details(id)).lifecycle.control,oldControl);
    }
    const createCallCount=f.control.dagCalls.length;
    parent=await f.edit(id,changes);
    assert.notEqual(parent,id);
    let next=await f.details(parent);
    assert.equal(next.lifecycle.continuation,true);
    assert.equal((await f.cli(['run',parent,'--timeout','5'])).reason,'continue_required');
    assert.deepEqual(await jobs(f,parent),[]);
    assert.equal(f.control.dagCalls.length,createCallCount);
    if(submission)await assert.rejects(submission(),/当前|更新|替换/);
    if(release){
     release();
     await until(async()=>(await jobs(f,id)).every(job=>job.state!=='running'));
    }
    next=await f.details(parent);
    assert.notEqual(next.lifecycle.review,'approved');
    f.control.beforeText=undefined;
    f.control.dagCalls.length=0;
    assert.equal((await f.drive(parent)).lifecycle.phase,'completed');
    const calls=(await currentPromptRecords(f,parent)).map(record=>record.step.slice(4));
    assert.equal(calls[0],first);
    if(first==='restyle')assert.ok(!calls.some(call=>['outline','storyboard','reflection'].includes(call)));
    if(first==='prepareBrief')assert.ok(calls.includes('storyboard'));
    return {plan:(await saved(f,parent)).plan,calls};
   }finally{release?.();await pending;}
  }));
 }
});

test('DAG 12: two concurrent writes and replay create one revision and leave it waiting',async t=>{
 await compareExecutors(t,{},async(f)=>{
  const {id}=f;
  await f.drive(id);
  const {token}=await f.revisions(id),requestIds=[randomUUID(),randomUUID()];
  const input={token,changes:{productionPrompt:'让庄周醒来时仍然记得梦中的蝴蝶。'}};
  const write=requestId=>f.cli(['stories','edit',id,'--request-id',requestId],input);
  const results=await Promise.allSettled(requestIds.map(write));
  assert.deepEqual(results.map(result=>result.status).sort(),['fulfilled','rejected']);
  const winner=results.findIndex(result=>result.status==='fulfilled'),child=results[winner].value.session.id;
  assert.equal(results[1-winner].reason.details.status,409);
  assert.equal((await write(requestIds[winner])).session.id,child);
  assert.equal((await f.details(child)).lifecycle.continuation,true);
  assert.deepEqual(await jobs(f,child),[]);
  assert.equal((await f.cli(['run',child,'--timeout','5'])).reason,'continue_required');
  assert.deepEqual((await f.cli(['stories','list'])).map(story=>story.id),[child]);
  return {phase:(await f.details(child)).lifecycle.phase};
 });
});

test('DAG 19 and 43: a manual caption blocks both automatic rewriting and a structural merge',async t=>{
 for(const structural of [false,true]){
  await t.test(structural?'merge':'caption',async branch=>compareExecutors(branch,{length:structural?14:4},async(f)=>{
   const {id}=f,page=structural?12:2;
   await f.drive(id);
   const original=await saved(f,id);
   const child=await f.edit(id,({plan})=>{plan.pages[page-1].caption=caption;return {plan};});
   const issue=oneIssue(page,structural?'progression':'caption',structural);
   f.control.beforeText=name=>{
    if(name==='review')return {issues:[issue]};
    if(name==='structure')return {edits:[{from:12,to:13,pages:[{caption:'庄周想起梦中的景象。'}]}]};
   };
   const after=await f.drive(child),doc=await saved(f,child);
   assert.equal(after.lifecycle.review,'attention');
   assert.ok(after.lifecycle.reviewAttention.some(item=>item.reason==='hand-edited'&&item.pages.includes(page)));
   assert.equal(doc.plan.pages[page-1].caption,caption);
   assert.deepEqual(doc.dag.order,original.dag.order);
   assert.equal((await currentPromptRecords(f,child)).some(record=>record.step==='dag:sceneRepair'),false);
   if(structural){
    assert.equal(f.control.structures.length,1);
    const change={structureEdits:[{from:12,to:13,scenes:[{caption:'庄周想起梦中的景象。'}]}]};
    const {token}=await f.revisions(child);
    await assert.rejects(f.cli(['stories','edit',child],{token,changes:change}),error=>error.details.status===409);
    const accepted=await f.edit(child,{...change,confirmHandEditLoss:true});
    assert.equal((await saved(f,accepted)).dag.order.length,13);
   }
   return {captions:doc.plan.pages.map(scene=>scene.caption),attention:after.lifecycle.reviewAttention.map(item=>item.reason)};
  }));
 }
});

test('DAG 28 and 40: a hand-edited visual remains manual with the new restyle dependency',async t=>{
 await compareExecutors(t,{},async(f)=>{
  const {id}=f;
  await f.drive(id);
  const edited=await f.edit(id,({plan})=>{plan.pages[1].prompt=visual;return {plan};});
  assert.equal((await f.drive(edited)).lifecycle.phase,'completed');
  const original=await saved(f,edited),key=original.dag.order[1],target=`visual:${key}`;
  const manual=[];
  f.control.beforeText=(name,payload)=>{
   if(name!=='restyle')return;
   manual.push(...payload.frames.map(frame=>frame.scenePrompt));
   return {frames:payload.frames.map(frame=>({number:frame.number,prompt:frame.scenePrompt+' 把窗光改成透明的水彩晕染。',drawn:['庄周']}))};
  };
  const styled=await f.edit(edited,{artStyle:'watercolor'});
  assert.equal((await f.drive(styled)).lifecycle.phase,'completed');
  assert.ok(manual.includes(visual));
  const doc=await saved(f,styled),steps=(await currentPromptRecords(f,styled)).map(record=>record.step);
  assert.equal(steps.filter(step=>step==='dag:restyle').length,1);
  assert.equal(steps.filter(step=>step==='dag:draw').length,4);
  assert.equal(steps.some(step=>['dag:storyboard','dag:reflection'].includes(step)),false);
  assert.equal(doc.dag.products[target].handEdited,true);
  assert.notEqual(doc.dag.products[target].inputs.style,original.dag.products[target].inputs.style);
  assert.ok(doc.dag.frames[key].visual.startsWith(visual));
  return {visual:doc.dag.frames[key].visual,style:doc.dag.products[target].inputs.style,steps};
 });
});

test('DAG 30, 31, 36 and 52: review scope contains only changed windows and keeps a distant release',async t=>{
 await compareExecutors(t,{length:40},async(f)=>{
  const {id}=f;
  f.control.beforeText=name=>name==='review'?{issues:[oneIssue(30,'caption')]}:undefined;
  const blocked=await f.drive(id);
  await f.cli(['stories','override',id],{faultId:blocked.reviewOverride.faultId,ending:'default'});
  assert.equal((await f.drive(id)).lifecycle.phase,'completed');
  const original=await saved(f,id),distant=`frameVerdict:${original.dag.order[29]}`;
  assert.equal(original.dag.products[distant].overridden,true);
  const scopes=[];
  let parent=id;
  for(const indices of [[9],[9,19],Array.from({length:15},(_,index)=>index)]){
   const next=await f.edit(parent,({plan})=>{
    for(const i of indices)plan.pages[i].prompt+=' 远处加一处留白，让人物轮廓更清楚。';
    return {plan};
   });
   assert.equal((await f.drive(next)).lifecycle.phase,'completed');
   const steps=await currentPromptRecords(f,next),reviews=reviewCalls(steps),expected=[...new Set(indices.flatMap(i=>[i,i+1,i+2]).filter(page=>page>0))];
   assert.equal(reviews.length,1);
   assert.ok(reviews[0].record.instructions.includes(`允许清单内画幅（${expected.join('、')}）`));
   assert.equal(steps.some(record=>record.step.endsWith('Repair')),false);
   assert.deepEqual((await saved(f,next)).dag.products[distant],original.dag.products[distant]);
   scopes.push(expected);
   parent=next;
  }
  return scopes;
 });
});

test('DAG 42: confirmed lost frame 2 and edited frame 20 are the only redraws in the next version',async t=>{
 await compareExecutors(t,{length:20},async(f)=>{
  const {id}=f;
  await f.drive(id);
  const old=await saved(f,id),image=old.images[1];
  await rm(path.join(f.dataDirectory,'media',referenceImageKey(id,image)));
  const health=await f.json(`sessions/${id}/image-health`,'POST',{page:1,image});
  assert.equal(health.faults.find(fault=>fault.stage==='redraw').page,1);
  const {token,plan}=await f.revisions(id);
  plan.pages[19].prompt=visual;
  const preview=await f.cli(['api','POST',`reader/sessions/${id}/revisions/preview`],{token,changes:{plan}});
  assert.deepEqual(preview.redrawPages,[2,20]);
  assert.deepEqual(preview.lostImagePages,[2]);
  const child=await f.edit(id,{plan});
  assert.deepEqual(await jobs(f,child),[]);
  assert.equal((await f.drive(child)).lifecycle.phase,'completed');
  const renders=(await currentPromptRecords(f,child)).filter(record=>record.step==='dag:draw');
  assert.deepEqual(renders.map(record=>Number(record.record.input.match(/Scene (\d+):/)[1])),[2,20]);
  assert.equal((await f.details(id)).lifecycle.faults.find(fault=>fault.stage==='redraw').page,1);
  return {count:(await saved(f,child)).images.filter(Boolean).length,draws:renders.length};
 });
});

test('DAG 26 and 34: a genuinely new frame ID reuses an earlier image only if drawing inputs match',async t=>{
 for(const structural of [false,true]){
  await t.test(structural?'merge with a new frame':'replan with new identities',async branch=>compareExecutors(branch,{length:6},async(f)=>{
   const {id}=f;
   await f.drive(id);
   const original=await saved(f,id),target=original.dag.order[2];
   const changes=structural?{structureEdits:[{from:3,to:4,scenes:[{caption:'庄周醒了过来，回想梦中蝴蝶飞过故园。'}]}]}
    :{productionPrompt:'保持画面动作，重新组织叙述。'};
   const next=await f.edit(id,changes),done=await f.drive(next),doc=await saved(f,next),replacement=doc.dag.order[2];
   assert.equal(done.lifecycle.phase,'completed');
   assert.notEqual(replacement,target);
   assert.ok(!original.dag.order.includes(replacement));
   const prior=original.dag.products[`frameImage:${target}`],reused=doc.dag.products[`frameImage:${replacement}`];
   assert.deepEqual(reused.inputs,prior.inputs);
   assert.deepEqual(await bytes(f,next,doc.images[2]),await bytes(f,id,original.images[2]));
   const renders=(await currentPromptRecords(f,next)).filter(record=>record.step==='dag:draw').map(record=>Number(record.record.input.match(/Scene (\d+):/)[1]));
   assert.ok(!renders.includes(3),JSON.stringify(renders));
   return {matched:reused.inputs,rendered:doc.images.length,renders};
  }));
 }
});

test('DAG 8: style and acceptance edits preserve the opening scenes and review against the new requirements',async t=>{
 await compareExecutors(t,{length:25},async(f,host)=>{
  const {id}=f,gate=Promise.withResolvers();
  let offer,late,pending;
  try{
   if(host){
    await f.cli(['stories','pause',id]);
    ({step:offer}=await runHost(f,id,{until:step=>step.call==='storyboard'&&step.input.batch.first===21}));
    late=await f.planned(JSON.stringify(offer.input),offer.schema);
   }else{
    let second=false;
    f.control.beforeText=async(name,input)=>{
     if(name==='storyboard'&&input.batch.first===21){second=true;await gate.promise;}
    };
    f.app.startGeneration();
    pending=f.cli(['run',id,'--timeout','15']);
    await until(()=>second);
    await f.json(`sessions/${id}/production-control`,'POST',{action:'pause'});
    await pending;
   }
   const old=(await saved(f,id)).dag,first=old.order.slice(0,20);
   const next=await f.edit(id,{artStyle:'watercolor',acceptancePrompt:'开篇交代庄周入梦。'});
   if(host)await assert.rejects(f.cli(submitArgs(id,offer),late),/当前|更新|替换/);
   else{
    gate.resolve();
    await until(async()=>(await jobs(f,id)).every(job=>job.state!=='running'));
   }
   const phases=[];
   f.control.beforeText=(name,input)=>{
    if(name==='review')assert.equal(input.acceptancePrompt,'开篇交代庄周入梦。');
    if(['storyboard','review','restyle'].includes(name))phases.push([name,input.batch??null]);
   };
   assert.equal((await f.drive(next)).lifecycle.phase,'completed');
   const doc=await saved(f,next);
   assert.deepEqual(doc.dag.order.slice(0,20),first);
   assert.deepEqual(first.map(key=>doc.dag.products[`scene:${key}`]),first.map(key=>old.products[`scene:${key}`]));
   assert.deepEqual(phases.filter(([name])=>name==='storyboard'),[['storyboard',{first:21,last:25}]]);
   assert.equal(phases.filter(([name])=>name==='restyle').length,1);
   assert.equal(phases.filter(([name])=>name==='review').length,1);
   return {phases,plan:doc.plan};
  }finally{gate.resolve();await pending;}
 });
});

test('DAG 18: a local release remains through an unrelated visual edit and expires when its own visual changes',async t=>{
 await compareExecutors(t,{length:20},async(f)=>{
  const {id}=f;
  f.control.beforeText=name=>name==='review'?{issues:[{...oneIssue(5,'composition'),repairField:'none'}]}:undefined;
  const blocked=await f.drive(id);
  await f.cli(['stories','override',id],{faultId:blocked.reviewOverride.faultId,ending:'default'});
  assert.equal((await f.drive(id)).lifecycle.phase,'completed');
  const baseline=(await saved(f,id)).dag,target=`frameVerdict:${baseline.order[4]}`;
  assert.equal(baseline.products[target].overridden,true);
  f.control.beforeText=undefined;
  const editPage=(parent,page)=>f.edit(parent,({plan})=>{plan.pages[page-1].prompt=visual;return {plan};});
  const outside=await editPage(id,20);
  assert.equal((await f.drive(outside)).lifecycle.phase,'completed');
  assert.deepEqual((await saved(f,outside)).dag.products[target],baseline.products[target]);
  const own=await editPage(outside,5);
  assert.notEqual((await f.details(own)).lifecycle.review,'approved');
  assert.equal((await f.drive(own)).lifecycle.phase,'completed');
  const reviewed=(await saved(f,own)).dag.products[target];
  assert.equal(reviewed.outcome,'pass');
  assert.equal(reviewed.overridden,undefined);
  assert.notEqual(reviewed.inputs['visual@window'],baseline.products[target].inputs['visual@window']);
  const {source:_,['scene@window']:_scene,['visual@window']:_visual,...stable}=reviewed.inputs;
  return {outcome:reviewed.outcome,stable};
 });
});

test('DAG 15: rename and equal settings preserve the in-flight work and its eventual result',async t=>{
 await compareExecutors(t,{productionPrompt:''},async(f,host)=>{
  const gate=Promise.withResolvers(),id=host?f.id:randomUUID();
  let step,original,active;
  try{
   if(host){
    await f.cli(['stories','pause',id]);
    ({step}=await runHost(f,id,{until:item=>item.call==='review'}));
    original=await f.planned(JSON.stringify(step.input),step.schema);
   }else{
    await f.json('sessions','POST',{requestId:id,intake:false,selection:{...storySelection,productionPrompt:''}});
    f.control.beforeText=async name=>{if(name==='review')await gate.promise;};
    f.app.startGeneration();
    await f.demand(id);
    await until(async()=>{
     active=(await jobs(f,id)).find(job=>job.state==='running'&&JSON.parse(job.payload).work?.call==='review');
     return !!active;
    });
   }
   const before=await f.details(id),{token}=await f.revisions(id);
   await f.cli(['stories','rename',id,'--title','原版本的新标题']);
   const change={token,changes:{productionPrompt:'   '}};
   const after=host?(await f.cli(['stories','edit',id],change)).session:
    await f.json(`sessions/${id}/revisions`,'POST',{requestId:randomUUID(),...change});
   assert.equal(after.id,id);
   assert.equal(after.story.title,'原版本的新标题');
   assert.equal(after.lifecycle.control,before.lifecycle.control);
   assert.equal((await f.revisions(id)).token,token);
   if(host){
    assert.equal((await f.cli(['stories','work',id])).steps.find(item=>item.id===step.id).hash,step.hash);
    await f.cli(submitArgs(id,step),original);
    await f.drive(id);
    assert.deepEqual(await jobs(f,id),[]);
   }else{
    const current=(await jobs(f,id)).find(job=>job.id===active.id);
    assert.deepEqual([current.state,current.lease_token,current.attempts],['running',active.lease_token,1]);
    gate.resolve();
    await until(async()=>(await f.details(id)).lifecycle.phase==='completed',15000);
    const settled=(await jobs(f,id)).filter(job=>JSON.parse(job.payload).work?.call==='review');
    assert.deepEqual(settled.map(job=>[job.id,job.state,job.attempts]),[[active.id,'succeeded',1]]);
   }
   const final=await f.details(id);
   const review=reviewCalls(await currentPromptRecords(f,id));
   assert.equal(review.length,1);
   return {title:final.story.title,phase:final.lifecycle.phase,review:final.lifecycle.review,instructions:review[0].record.instructions};
  }finally{gate.resolve();}
 });
});
