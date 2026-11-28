// 比较宿主和队列的真实调用、修复额度及付费结果的保存边界。
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {rename,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {createCanvas} from '@napi-rs/canvas';
import {compareExecutors,currentPromptRecords,jobs,prepare,runHost,source,submitArgs} from './fixtures/host-driver.mjs';
import {saved} from './fixtures/production-dag-story.mjs';
import {until} from './fixtures/production.mjs';
import {evaluate} from '../lib/production-dag/engine.ts';
import {stateOf} from '../lib/production-dag/runner.ts';
import {fingerprint} from '../lib/production-dag/fingerprint.ts';
import {referenceImageKey} from '../lib/reader-image-assets.ts';

const captionIssue=page=>({page,category:'caption',requiresReplan:false,problem:'配文没有说庄周已经醒来。',instruction:'补写醒来的动作。'});

test('DAG 25: both paths display the prepared estimate and settle the actual count without redrafting',async t=>{
 await compareExecutors(t,{},async(f,host)=>{
  const {session:{id}}=await f.cli(['stories','create'],{intake:true,selection:{
   bookId:'zhuangzi',theme:'原典故事',source,sourceCard:{title:'庄周梦蝶',description:'庄周梦见自己化蝶，醒来后思索梦境。'},
  }});
  if(host){
   await f.cli(['stories','pause',id]);
   assert.match((await runHost(f,id)).reason,/等待读者确认/);
  }else{
   f.app.startGeneration();
   assert.equal((await f.cli(['run',id,'--until','prepared','--timeout','15'])).reason,'prepared');
  }
  const ready=await f.details(id),estimate=ready.frameRecommendation;
  assert.equal(estimate.count,7);
  assert.equal(ready.lifecycle.phase,'confirmation');
  assert.equal(ready.story?.pages?.length??0,0);
  await f.cli(['stories','confirm',id],{generation:ready.intake.generation,draftToken:ready.intake.draftToken,
   settings:{narrativeDetail:'brief'}});
  const done=await f.drive(id),original=await saved(f,id),recommendations=f.control.recommendations.length;
  assert.equal(done.story.pages.length,8);
  assert.equal(done.selection.narrativeDetail,'brief');
  assert.equal(done.selection.length,'auto');
  assert.equal((await f.drive(id)).lifecycle.phase,'completed');
  assert.equal(f.control.recommendations.length,recommendations);
  assert.deepEqual((await saved(f,id)).dag,original.dag);
  // 正式的「重新准备」只派发建议；宿主入口不会冒领已排队的准备。
  await f.cli(['stories','reprepare',id]);
  if(host)await f.cli(['stories','resume',id]);
  f.app.startGeneration();
  const refreshed=await f.cli(['run',id,'--until','prepared','--timeout','15']);
  assert.ok(['prepared','completed'].includes(refreshed.reason));
  assert.equal(refreshed.session.lifecycle.preparationRefresh,'none');
  const later=await saved(f,id);
  assert.deepEqual([later.plan,later.images],[original.plan,original.images]);
  assert.equal(f.control.recommendations.length,recommendations+1);
  assert.deepEqual((await f.details(id)).selection,done.selection);
  return {estimate:estimate.count,actual:done.story.pages.length,captions:done.story.pages.map(page=>page.caption)};
 });
});

test('DAG 41 and 49: the first batch saves separate inputs while subsequent frames wait for their scene',async t=>{
 await compareExecutors(t,{length:25},async(f,host)=>{
  const {id}=f,gate=Promise.withResolvers(),requests=[];
  f.control.beforeText=async(name,input,schema,result)=>{
   if(name!=='storyboard')return;
   requests.push({input,schema,outline:!!result.outline,characters:!!result.characters});
   if(requests.length===1){
    const before=(await saved(f,id)).dag;
    assert.ok(!before.order?.[6]||!before.frames[before.order[6]]?.visual);
   }
   if(!host&&requests.length===2)await gate.promise;
  };
  let pending;
  try{
   let offer;
   if(host){
    await f.cli(['stories','pause',id]);
    ({step:offer}=await runHost(f,id,{until:step=>step.call==='storyboard'&&step.input.batch.first===21}));
    assert.equal(offer.call,'storyboard');
   }else{
    f.app.startGeneration();
    pending=f.cli(['run',id,'--timeout','15']);
    await until(()=>requests.length===2);
   }
   const first=(await saved(f,id)).dag,firstKey=first.order[6],laterKey=first.order[20];
   assert.equal(first.order.length,25);
   assert.ok(first.frames[firstKey].scene);
   assert.ok(first.frames[firstKey].visual);
   assert.ok(!first.frames[laterKey]?.scene&&!first.frames[laterKey]?.visual);
   assert.deepEqual(f.control.calls,[]);
   for(const key of ['outline:','characters:',`scene:${firstKey}`,`visual:${firstKey}`])assert.ok(first.products[key]?.inputs,key);
   const second=offer?.input??requests[1].input;
   assert.deepEqual(second.batch,{first:21,last:25});
   assert.equal(second.outline.title,first.outline.title);
   assert.ok(JSON.stringify(second).includes('庄周'));
   gate.resolve();
   const done=host?await f.drive(id):(await pending,await f.details(id));
   assert.equal(done.lifecycle.phase,'completed');
   const final=(await saved(f,id)).dag;
   assert.deepEqual(requests.map(({input,outline,characters})=>[input.batch,outline,characters]),[
    [{first:1,last:20},true,true],[{first:21,last:25},false,false],
   ]);
   const [drawn]=final.frames[laterKey].drawn;
   assert.equal(final.characters.find(person=>person.id===drawn)?.name,'庄周');
   const inputs=key=>final.products[key].inputs;
   const scene=inputs(`scene:${laterKey}`),visual=inputs(`visual:${laterKey}`);
   assert.deepEqual(Object.keys(scene).sort(),['outline','productionReq','source']);
   assert.deepEqual(Object.keys(visual).sort(),['outline','productionReq','style']);
   const {source:sceneSource,...sceneInputs}=scene;
   const {source:castSource,...castInputs}=final.products['characters:'].inputs;
   const finalDoc=await saved(f,id);
   assert.equal(sceneSource,fingerprint(finalDoc.original));
   assert.equal(castSource,sceneSource);
   return {sceneInputs,visual,castInputs,captions:done.story.pages.map(page=>page.caption),second};
  }finally{gate.resolve();await pending;}
 });
});

test('DAG 56: frame check, ending repair and review compare their actual input contracts',async t=>{
 const productionPrompt='醒来以后保留庄周的疑问。',acceptancePrompt='开篇交代庄周入梦。',reflection='庄周醒来仍保留了梦里的疑问。';
 await compareExecutors(t,{length:'auto',productionPrompt,acceptancePrompt},async(f)=>{
  const {id}=f;
  let reviewed=0;
  f.control.beforeText=(name,payload)=>{
   if(name==='reflection-repair')return {reflection};
   if(name==='review'&&++reviewed===1){
    assert.equal(payload.plan.pages.length,8);
    return {issues:[],storyIssues:[{...captionIssue(0),category:'reflection'}],acceptanceResults:[{criterion:1,status:'passed',pages:[1],evidence:'开篇交代入梦。'}]};
   }
  };
  assert.equal((await f.drive(id)).lifecycle.phase,'completed');
  const steps=(await currentPromptRecords(f,id)).filter(item=>['dag:frameCheck','dag:endingRepair','dag:review'].includes(item.step));
  assert.deepEqual(steps.map(item=>item.step),['dag:frameCheck','dag:review','dag:endingRepair','dag:review']);
  const requests=steps.map(({step,record})=>({step,input:JSON.parse(record.input),schema:record.schema}));
  const [count,review,repair,rechecked]=requests.map(request=>request.input);
  assert.equal(count.countPolicy,'adaptive');
  assert.equal(count.productionPrompt,productionPrompt);
  assert.ok(count.plan.pages.every(page=>Object.keys(page).join()==='caption'));
  assert.equal(review.acceptancePrompt,acceptancePrompt);
  assert.ok(review.plan.pages.every(page=>page.caption&&page.prompt));
  assert.ok(repair.draft.pages.every(page=>Object.keys(page).join()==='caption'));
  assert.equal(repair.revision.issues[0].page,0);
  assert.ok(!Object.hasOwn(repair,'productionPrompt')&&!Object.hasOwn(repair,'acceptancePrompt'));
  assert.equal(rechecked.plan.reflection,reflection);
  return {requests,reflection:(await saved(f,id)).plan.reflection};
 });
});

test('DAG 37: exhaust twenty repairs, probe the queue grant and reset the budget on a saved revision',async t=>{
 await compareExecutors(t,{length:6},async(f,host)=>{
  const {id}=f;
  f.control.beforeText=name=>name==='review'?{issues:[captionIssue(5)]}:undefined;
  const blocked=await f.drive(id),exhausted=(await saved(f,id)).dag;
  assert.ok(blocked.lifecycle.reviewAttention.some(item=>item.reason==='limit'));
  assert.equal(f.control.dagCalls.filter(call=>call==='sceneRepair').length,20);
  assert.equal(exhausted.repairs.used,20);
  assert.equal(exhausted.repairs.limit,20);
  const faultId=blocked.lifecycle.faults.find(fault=>fault.stage==='review')?.id??blocked.reviewOverride.faultId;
  if(!host)await f.cli(['stories','pause',id]);
  await assert.rejects(f.cli(['stories','retry',id],{faultId}),error=>error.details.status===409);
  await f.cli(['stories','resume',id]);
  const requestId=randomUUID();
  const grant=await f.cli(['stories','retry',id,'--request-id',requestId],{faultId});
  assert.equal(grant.requestId,requestId);
  assert.equal((await saved(f,id)).dag.repairs.limit,40);
  await f.cli(['stories','retry',id,'--request-id',requestId],{faultId});
  assert.equal((await saved(f,id)).dag.repairs.limit,40);
  await f.cli(['stories','pause',id]);
  const next=await f.edit(id,{reviewNotes:'保留已完成配文，复核第五幅醒来的动作。'});
  const reset=(await saved(f,next)).dag.repairs;
  assert.equal(reset?.used??0,0);
  assert.equal(reset?.limit??20,20);
  assert.equal((await f.details(next)).lifecycle.continuation,true);
  f.control.beforeText=undefined;
  assert.equal((await f.drive(next)).lifecycle.phase,'completed');
  return {used:exhausted.repairs.used,limit:exhausted.repairs.limit,reset};
 });
});

test('DAG 58: explicit first title and ending release failed and missing conclusions for their own inputs',async t=>{
 await compareExecutors(t,{length:'auto'},async(f)=>{
  const {id}=f;
  let proposed=0;
  f.control.beforeText=(name,input)=>{
   if(name==='frames')return {
    frameCountReview:{decision:'redistribute',proposedCount:input.plan.pages.length,reason:'第五幅需要交代醒来的动作。'},
    requirements:[{page:5,quote:input.verifiedOriginal.text.slice(0,10),task:'交代醒来',captionEvidence:'配文只交代梦境。',visualEvidence:'本次不提供画面描述',loss:'没有交代醒来',instruction:'第五幅交代醒来。'}],
   };
   if(name==='structure'){proposed++;return {edits:[]};}
  };
  const blocked=await f.drive(id),offer=blocked.reviewOverride;
  assert.ok(offer?.faultId&&offer.needsEnding);
  assert.equal(proposed,1);
  assert.ok(blocked.lifecycle.reviewAttention.some(item=>item.pages?.includes(5)||item.reason==='unchanged'));
  const ending={title:'庄周记梦',reflection:'他醒来以后，仍然愿意让疑问留在心里。'};
  const before=await saved(f,id),count='frameCheck:',whole='narrativeVerdict:';
  assert.equal(before.dag.products[count].outcome,'fail');
  assert.equal(before.dag.products[whole],undefined);
  await f.cli(['stories','override',id],{faultId:offer.faultId,ending});
  const after=await saved(f,id);
  assert.deepEqual(after.dag.ending.confirmed,{title:ending.title,ending:ending.reflection});
  const releases=[count,whole,...after.dag.order.map(key=>`frameVerdict:${key}`)];
  assert.equal(releases.length,10);
  const story={id,doc:after,dag:after.dag,selection:blocked.selection,confirmed:true,faults:[]};
  const evaluation=evaluate(stateOf(story));
  const bindings=releases.map(target=>{
   const [node,key]=target.split(':'),record=after.dag.products[target],instance=evaluation.instance(node,key);
   assert.equal(record.overridden,true);
   assert.equal(instance.status,'valid');
   assert.deepEqual(record.inputs,instance.hard);
   return [node,Object.keys(record.inputs).sort()];
  });
  assert.deepEqual(after.dag.products[count].inputs,before.dag.products[count].inputs);
  assert.notDeepEqual(after.dag.products[count].inputs,after.dag.products[whole].inputs);
  assert.equal((await f.drive(id)).lifecycle.phase,'completed');
  return {ending:after.dag.ending.confirmed,bindings};
 });
});

test('DAG 10: a saved model result can be published again without a second drawing',async t=>{
 await compareExecutors(t,{},async(f,host)=>{
  const {id}=f,database=f.app.services.database,transaction=database.transaction.bind(database);
  let saving=false,failed=false,submissions=0;
  database.transaction=body=>transaction(tx=>body({...tx,run(query,...values){
   if(saving&&!failed&&query.startsWith('UPDATE stories SET document=?,production_complete=?')){
    failed=true;
    throw Error('controlled write failure after drawing');
   }
   return tx.run(query,...values);
  }}));
  try{
   if(host){
    await f.cli(['stories','pause',id]);
    const {step}=await runHost(f,id,{until:work=>work.call==='draw'});
    const file=path.join(f.root,'portrait.png'),image=createCanvas(54,96).toBuffer('image/png');
    await writeFile(file,image);
    submissions++;
    const args=[...submitArgs(id,step),'--image',file];
    saving=true;
    await assert.rejects(f.cli(args));
    assert.equal(failed,true);
    assert.equal((await saved(f,id)).images.filter(Boolean).length,0);
    await f.cli(args);
    await f.cli(args);
    assert.equal(submissions,1);
   }else{
    f.control.beforeImage=call=>{if(call.page===0)saving=true;};
    const pending=await f.drive(id);
    assert.equal(failed,true);
    assert.notEqual(pending.lifecycle.phase,'completed');
    const first=(await jobs(f,id)).find(row=>row.kind==='dag-draw'&&JSON.parse(row.payload).paid);
    assert.ok(first,'队列先记录付费回执');
    const {id:faultId}=pending.lifecycle.faults.find(fault=>fault.state==='pending');
    await f.cli(['stories','retry',id],{faultId});
   }
   const after=await f.drive(id),doc=await saved(f,id);
   assert.equal(after.lifecycle.phase,'completed');
   const steps=await currentPromptRecords(f,id);
   assert.equal(steps.filter(item=>item.step==='dag:draw'&&item.record.input.includes('Scene 1:')).length,1);
   if(!host)assert.equal(f.control.calls.filter(call=>call.page===0).length,1);
   return {pages:doc.images.length,first:Buffer.from((await f.media.get(referenceImageKey(id,doc.images[0]))).body).toString('base64')};
  }finally{database.transaction=transaction;}
 });
});

test('DAG 10: temporarily unavailable, missing and restored image have distinct outcomes',async t=>{
 await compareExecutors(t,{},async(f,host)=>{
  const {id}=f,media=f.app.services.media,read=media.get.bind(media);
  await f.drive(id);
  const doc=await saved(f,id),image=doc.images[1],key=referenceImageKey(id,image);
  const route=`sessions/${id}/image-health`,filename=path.join(f.dataDirectory,'media',key),backup=filename+'.backup';
  const before=(await currentPromptRecords(f,id)).length,draws=f.control.calls.length;
  media.get=async asset=>{
   if(asset===key)throw Error('controlled transient reference read');
   return read(asset);
  };
  try{
   const probe=await f.request(route,'POST',{page:1,image});
   assert.equal(probe.status,503);
   assert.match((await probe.json()).error,/暂时无法读取/);
   assert.equal((await f.details(id)).lifecycle.faults.length,0);
  }finally{media.get=read;}
  await rename(filename,backup);
  const lost=await f.json(route,'POST',{page:1,image}),fault=lost.faults.find(item=>item.stage==='redraw');
  assert.equal(fault.page,1);
  assert.equal(lost.lifecycle.phase,'production');
  await rename(backup,filename);
  if(host)await f.cli(['stories','resume',id]);
  await f.cli(['stories','retry',id],{faultId:fault.id});
  const done=await f.details(id);
  assert.equal(done.lifecycle.phase,'completed');
  assert.equal(done.lifecycle.faults.length,0);
  assert.equal(f.control.calls.length,draws);
  assert.equal((await currentPromptRecords(f,id)).length,before);
  assert.equal((await saved(f,id)).images[1],image);
  return {restored:done.lifecycle.phase,draws:0};
 });
});

test('phase 0: invalid storyboard output never writes its text or drawing products on either path',async t=>{
 await compareExecutors(t,{},async(f,host)=>{
  const {id}=f;
  let before;
  if(host){
   await f.cli(['stories','pause',id]);
   const {step}=await runHost(f,id,{until:work=>work.call==='storyboard'});
   before=await saved(f,id);
   const valid=await f.planned(JSON.stringify(step.input),step.schema);
   const requestId=randomUUID(),args=submitArgs(id,step,requestId);
   await assert.rejects(f.cli(args,{...valid,frames:[]}),error=>error.details.status===400);
   const receipt=await f.app.services.database.prepare('SELECT request_id FROM reader_commands WHERE request_id=?').bind(requestId).first();
   assert.equal(receipt,null);
   assert.equal((await f.details(id)).lifecycle.faults.length,0);
  }else{
   f.control.beforeText=async(name,_,_schema,result)=>{
    if(name!=='storyboard')return;
    before=await saved(f,id);
    return {...result,frames:[]};
   };
   const aborted=await f.drive(id);
   const fault=aborted.lifecycle.faults.find(item=>item.state==='pending');
   assert.ok(fault);
   const failures=(await jobs(f,id)).filter(job=>job.state==='failed'&&JSON.parse(job.payload).work?.call==='storyboard');
   assert.equal(failures.length,1);
   assert.equal(failures[0].result,null);
   await f.cli(['stories','pause',id]);
  }
  const after=await saved(f,id);
  assert.deepEqual(after.dag.products,before.dag.products);
  assert.deepEqual(after.plan,before.plan);
  assert.deepEqual(after.images,before.images);
  assert.deepEqual(f.control.calls,[]);
  return {products:Object.keys(after.dag.products),storyboard:after.plan,images:after.images};
 });
});

for(const action of ['resume','replace'])test(`phase 0: a queue drawing already sent settles once on its original version during ${action}`,async t=>{
 const {createApplication}=await import('../server/app.ts');
 const f=await prepare(t,'queue'),{id}=f,writer=createApplication(f.options);
 t.after(()=>writer.close());
 const media=f.media,put=media.put.bind(media),requestId=randomUUID();
 const throughWriter=(suffix,body)=>writer.handle(new Request(`http://localhost/api/reader/sessions/${id}/${suffix}`,{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId,...body}),
 }));
 let staged;
 media.put=async(key,bytes,options)=>{
  await put(key,bytes,options);
  if(!staged&&key.includes('/artifacts/0-')){
   staged=key;
   const response=action==='resume'?await throughWriter('production-control',{action}):await throughWriter('revisions',{
    token:(await f.revisions(id)).token,changes:{reviewNotes:'请复核旁白中的因果。'},
   });
   assert.ok(response.ok,await response.text());
  }
 };
 f.control.hold=true;
 f.app.startGeneration();
 const pending=f.cli(['run',id,'--timeout','15']);
 try{
  await until(()=>f.control.calls.some(call=>call.page===0));
  const first=f.control.calls[0];
  await f.json(`sessions/${id}/production-control`,'POST',{action:'pause'});
  assert.equal((await pending).reason,'paused');
  first.resolve();
  await until(async()=>(await jobs(f,id)).some(job=>job.kind==='dag-draw'&&JSON.parse(job.payload).page===0&&job.state==='succeeded'));
  const doc=await saved(f,id),row=(await jobs(f,id)).find(job=>job.kind==='dag-draw'&&JSON.parse(job.payload).page===0);
  assert.equal(referenceImageKey(id,doc.images[0]),staged);
  assert.equal(row.attempts,1);
  assert.equal(f.control.calls.filter(call=>call.page===0).length,1);
  if(action==='resume'){
   assert.equal((await f.details(id)).lifecycle.control,'active');
  }else{
   assert.equal((await f.cli(['stories','current',id])).id,requestId);
   assert.equal((await saved(f,requestId)).images[0],'');
   assert.deepEqual(await currentPromptRecords(f,requestId),[]);
  }
 }finally{
  media.put=put;
  f.control.hold=false;
  for(const call of f.control.calls)call.resolve();
  await pending;
 }
});
