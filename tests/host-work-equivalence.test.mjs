// 在两个隔离书库观察正式保存。只归一化运行身份、原文读取时间和媒体地址。
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {createCanvas} from '@napi-rs/canvas';
import {jobs,runHost,setup,storySelection} from './fixtures/host-driver.mjs';
import {deriveProduction,requestFor,stateOf} from '../lib/production-dag/runner.ts';
import {combine,fingerprint} from '../lib/production-dag/fingerprint.ts';
import {referenceImageKey} from '../lib/reader-image-assets.ts';

function observe(f,id){
 const {production,ownerId,media}=f.app.services,dags=production.dag;
 const commit=dags.commit.bind(dags),steps=[],errors=[],frames=new Map(),tokens=new Map();
 let checkpoint=Promise.resolve();
 const capture=async(call)=>{
  const row=await production.repository.get(id,ownerId),story=await dags.story(row),{dag,doc}=story;
  for(const key of Object.keys(dag.frames))if(!frames.has(key))frames.set(key,`frame-${frames.size+1}`);
  const text=value=>{
   if(tokens.has(value))return tokens.get(value);
   return value.replace(/f-[a-f0-9]{8}-[a-f0-9]{3}/g,key=>frames.get(key)??key);
  };
  const normalize=value=>{
   if(typeof value==='string')return text(value);
   if(Array.isArray(value))return value.map(normalize);
   if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([key,nested])=>[text(key),normalize(nested)]));
   return value;
  };
  const recognize=value=>tokens.set(fingerprint(value),fingerprint(normalize(value)));
  if(doc.original){
   tokens.set(doc.original.retrievedAt,'saved-source-time');
   recognize(doc.original);
  }
  const images=Object.values(dag.frames).map(frame=>frame.image).filter(Boolean);
  for(const url of new Set(images)){
   if(tokens.has(url))continue;
   const image=await media.get(referenceImageKey(id,url));
   assert.ok(image,url);
   const digest=createHash('sha256').update(image.body).digest('hex');
   tokens.set(url,`image:${digest}`);
   recognize(url);
  }
  recognize(dag.order);
  const state=stateOf(story),derived=deriveProduction(story);
  // 组合指纹包含随机画幅标识。由当前已存产物核对原组合再换成对应的稳定标识。
  for(const node of ['scene','visual']){
   const references=[dag.order,...dag.order.map((_,index)=>dag.order.slice(Math.max(0,index-1),index+2))];
   for(const keys of references){
    const raw=keys.map(key=>[key,state.products[`${node}:${key}`]?.hash]);
    const hash=combine(raw);
    if(hash)tokens.set(hash,combine(normalize(raw)));
   }
  }
  const {productSignature,...productionDag}=dag;
  assert.match(productSignature,/^[a-f0-9]{64}$/);
  const references=(await f.app.services.database.prepare(`SELECT r.target,p.input_hash,r.record
   FROM production_product_refs r JOIN production_products p ON p.id=r.product_id WHERE r.session_id=?`).bind(id).all()).results;
  assert.equal(references.length,Object.keys(dag.products).length);
  for(const {target,input_hash,record} of references){
   assert.deepEqual(JSON.parse(record).product,dag.products[target],target);
   assert.equal(input_hash,fingerprint(dag.products[target].inputs),target);
  }
  const [cli,detail,shelf]=await Promise.all([f.cli(['stories','get',id]),f.read(id),f.json('library/shelf')]);
  const project=({lifecycle,generationProgress,ready})=>({
   phase:lifecycle.phase,review:lifecycle.review,version:lifecycle.version,continuation:lifecycle.continuation,
   ready,progress:generationProgress&&Object.fromEntries(Object.entries(generationProgress)
    .filter(([key])=>!['activity','phase','attempt','startedAt','timeoutAt','stageDurations'].includes(key))),
   faults:lifecycle.faults.map(fault=>({kind:fault.kind,scope:fault.scope,state:fault.state,targets:fault.targets})),
  });
  const view=shelf.find(card=>card.id===id);
  assert.ok(view,'当前作品必须出现在书架');
  const next=derived.work.map(item=>{
   if(!item.requestHash)return item;
   const request=requestFor(story,item);
   assert.equal(item.requestHash,fingerprint(request));
   return {...item,requestHash:fingerprint(normalize(request))};
  });
  const repairs=(await f.app.services.database.prepare(`SELECT detail FROM production_attempt_events
   WHERE session_id=? AND event='repair-applied'`).bind(id).all()).results
   .map(({detail})=>JSON.parse(detail));
  const reread=await production.repository.get(id,ownerId);
  assert.deepEqual([reread.document,reread.selection],[row.document,row.selection],'A later save crossed the observation checkpoint');
  steps.push(normalize({call,original:doc.original,dag:productionDag,plan:doc.plan,images:doc.images,
   complete:derived.complete,evaluation:derived.evaluation.all(),next,repairs,
   attention:derived.attention,views:[project(cli),project(detail),project(view)]}));
 };
 // 只在真实保存成功后读取，不替换调度、生成解析或落库。
 dags.commit=(row,item,value,options)=>{
  const observed=commit(row,item,value,options).then(async result=>{
   if(row.id===id&&result.applied){
    try{await capture(item.call);}
    catch(error){errors.push(Error(`Observing ${item.call}: ${error.message}`,{cause:error}));}
   }
   return result;
  });
  // CLI 可以先读到已提交的状态，测试还要等同一检查点的观测完成。
  if(row.id===id)checkpoint=observed;
  return observed;
 };
 return {steps,capture,errors,waitForCheckpoint:()=>checkpoint};
}

const portraitForPage=page=>{
 const canvas=createCanvas(54,96),context=canvas.getContext('2d');
 context.fillStyle=`rgb(${page},70,113)`;context.fillRect(0,0,54,96);
 return canvas.toBuffer('image/png');
};

for(const intakeFlow of [true,false])test(`host and queue persist an equivalent DAG after each ${intakeFlow?'prepared':'locally verified'} step`,async t=>{
 const id=randomUUID(),trace=[];
 for(const mode of ['host','queue']){
  const f=await setup(t,{imageWorkers:1});
  f.control.autoLength=4;
  f.control.portraitForPage=page=>portraitForPage(page).toString('base64');
  let reviews=0;
  f.control.beforeText=(name,payload)=>name==='review'&&reviews++===0?{issues:[{
   page:2,category:'caption',problem:'配文没有交代庄周醒来',instruction:'补写醒来的动作',requiresReplan:false,
  }],acceptanceResults:(payload.acceptanceCriteria??[]).map((_,index)=>({criterion:index+1,status:'passed',pages:[1],evidence:'受控分镜已包含要求中的关键行动与结果。'}))}:undefined;
  const sourceCard={title:'庄周梦蝶',description:'庄周梦见自己化为蝴蝶，醒来后思索自己与蝴蝶的分别。'};
  if(intakeFlow)await f.cli(['stories','create','--request-id',id],{selection:{...storySelection,sourceCard},intake:true});
  else await f.create({length:'auto'},id);
  const observation=observe(f,id);
  const host=mode==='host',pause=()=>f.cli(['stories','pause',id]);
  const run=until=>f.cli(['run',id,'--until',until,'--timeout','15']);
  if(!host)f.app.startGeneration();
  if(intakeFlow){
   if(host){
    await pause();
    assert.match((await runHost(f,id)).reason,/确认制作/);
   }else assert.equal((await run('prepared')).reason,'prepared');
   await observation.waitForCheckpoint();
   const {intake}=await f.cli(['stories','get',id]);
   await f.cli(['stories','confirm',id],{generation:intake.generation,draftToken:intake.draftToken,settings:{length:'auto'}});
  }
  if(host){
   await pause();
   assert.match((await runHost(f,id,{portraitForPage})).reason,/已完成/);
   assert.deepEqual(await jobs(f,id),[]);
  }else assert.equal((await run('completed')).reason,'completed');
  await observation.waitForCheckpoint();
  await observation.capture('completed');
  if(observation.errors.length)throw new AggregateError(observation.errors,`${mode} checkpoint observation failed`);
  trace.push(observation.steps);
 }
 const [host,queue]=trace;
 assert.deepEqual(host.at(-1).repairs,[{used:1}]);
 assert.deepEqual(host.map(step=>step.call),queue.map(step=>step.call));
 for(const needed of [intakeFlow?'prepareSuggestions':'verifySource','storyboard','ending','frameCheck','review','sceneRepair','draw'])assert.ok(host.some(step=>step.call===needed),needed);
 for(const [index,step] of host.entries())assert.deepEqual(step,queue[index],`accepted step ${index+1}: ${step.call}`);
 t.diagnostic(host.map(step=>step.call).join(' → '));
});
