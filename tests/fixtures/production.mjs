// Controlled real provider adapters, SQLite and files; never send source or paid requests.
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,cp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createApplication} from '../../server/app.ts';
import {createReaderProvider} from '../../server/generation.ts';
import {FileMedia} from '../../server/media.ts';
import {geminiEvidenceAnswer} from './gemini-evidence.mjs';
import {encoded,selection,makePlan,makeRequirements,makeReflectionCandidates} from './production-data.mjs';
import {createCanvas} from '@napi-rs/canvas';
export {encoded,selection,makePlan,makeRequirements,makeReflectionCandidates,turn,until} from './production-data.mjs';
function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};}
export async function productionFixture(t,provider='codex',variables={},storage={}){
 // Browser runs may retain their own fresh checkout-local database; ordinary tests remain disposable.
 const parent=storage.parentDirectory||os.tmpdir();await mkdir(parent,{recursive:true});
 const root=await mkdtemp(path.join(parent,'shiqu production ')),dataDirectory=path.join(root,'data');
 await cp('drizzle',path.join(root,'drizzle'),{recursive:true});await mkdir(path.join(root,'docker'));await cp('docker/seed.sql',path.join(root,'docker/seed.sql'));
 const control={textVia:new Set(),dagCalls:[],calls:[],plans:[],outlines:[],batches:[],reflections:[],reflectionRepairs:[],frameReviews:[],reviews:[],structures:[],repairs:[],recommendations:[],hold:true,autoLength:8,active:0,maxActive:0,beforeText:null};
 async function image(prompt,reference,via){
  const page=Number(prompt.match(/Scene (\d+):/)[1])-1,gate=deferred();
  const landscape=prompt.includes('3:2 landscape'),bytes=landscape
   ?control.landscapeForPage?.(page+1)??createCanvas(96,64).toBuffer('image/png').toString('base64')
   :control.portraitForPage?.(page+1)??control.portraitBytes??encoded;
  const call={page,reference,prompt,via,landscape,...gate,done:false,bytes};
  control.calls.push(call);control.active++;control.maxActive=Math.max(control.maxActive,control.active);
  try{control.beforeImage?.(call);if(control.hold)await gate.promise;return call.bytes;}finally{call.done=true;control.active--;}
 }
 async function planned(prompt,schema){
  const payload=JSON.parse(prompt);
  // 制作 DAG 按调用契约拆分的调用；dagCalls 记录调用名称，供场景测试计数。
  const dag=(name,result)=>{control.dagCalls.push(name);return control.beforeText?.(name,payload,schema,result);};
  const defaultVisual=number=>({number,prompt:`第 ${number} 幅：成年的庄周身着布衣，坐在柳树下沉思，中景，晨光柔和。`,drawn:['庄周']});
  if(schema.properties.frames?.items?.properties?.caption&&schema.properties.frames.items.properties.prompt){
   const length=payload.exactPageCount==='auto'?control.autoLength:payload.exactPageCount;
   const {title,summary,sourceReference,adaptationNote,pages}=makePlan(length);
   const result={
    ...(schema.properties.outline?{outline:{title,summary,sourceReference,adaptationNote,beats:pages.map((_,i)=>`第 ${i+1} 幅的关键事件与动作`)}}:{}),
    ...(schema.properties.characters?{characters:[{name:'庄周',aliases:['庄子'],text:'战国时宋国蒙人，清瘦，布衣束发，神情安闲。'}]}:{}),
    frames:pages.slice(payload.batch.first-1,payload.batch.last).map((page,index)=>({
     ...defaultVisual(payload.batch.first+index),caption:page.caption,
    })),
   };
   return await dag('storyboard',result)??result;
  }
  if(schema.properties.summary&&!schema.properties.beats&&!schema.properties.title&&!payload.storyboardPages)return await dag('brief')??{summary:'庄周梦见自己化为蝴蝶，醒来后思索自己与蝴蝶的分别。'};
  if(schema.properties.characters?.type==='array'&&!schema.properties.beats)return await dag('characters')??{characters:[{name:'庄周',aliases:['庄子'],text:'战国时宋国蒙人，清瘦，布衣束发，神情安闲。'}]};
  if(schema.properties.beats&&!schema.properties.characters&&!schema.properties.reflection){const {title,summary,sourceReference,adaptationNote,pages}=makePlan(payload.exactPageCount==='auto'?control.autoLength:payload.exactPageCount);return await dag('outline')??{title,summary,sourceReference,adaptationNote,beats:pages.map((_,i)=>`第 ${i+1} 幅的关键事件与动作`)};}
  if(schema.properties.pages?.items?.properties?.caption&&payload.batch){const pages=makePlan(payload.exactPageCount).pages.slice(payload.batch.first-1,payload.batch.last);return await dag('sceneBatch')??{pages:pages.map(p=>({caption:p.caption}))};}
  if(schema.properties.frames?.items?.properties?.caption){const n=count=>control.dagCalls.filter(c=>c==='sceneRepair').length;return await dag('sceneRepair')??{frames:payload.frames.map(f=>({number:f.number,caption:`第 ${f.number} 幅第 ${n()} 次修订的配文，庄周在梦中化蝶。`}))};}
  if(schema.properties.frames?.items?.properties?.prompt){const name=payload.scenePrompt||payload.frames[0]?.scenePrompt?'restyle':payload.frames[0]?.current?'visualRepair':'visual';return await dag(name)??{frames:payload.frames.map(f=>defaultVisual(f.number))};}
  if(schema.properties.scenePrompts)return await control.beforeText?.('restyle',payload,schema)??{scenePrompts:payload.scenePrompts};
  if(schema.properties.artStyle)return {artStyle:'ink-pencil',reason:'与本篇人物动作及叙事相符。'};
  if(payload.storyboardPages)return await control.beforeText?.('storyboard-summary',payload,schema)??{summary:'庄周梦中化蝶，醒来后想起了梦里的自在。'};
  if(schema.properties.count){control.recommendations.push(payload);return {count:7,reason:'保留完整因果和关键转折。',...(schema.properties.storyTitle?{storyTitle:payload.chosenStory||'所选故事',artRecommendation:{artStyle:'ink-pencil',reason:'与本篇人物动作及叙事相符。'}}:{}),...(schema.properties.requirements?{requirements:makeRequirements(payload.chosenStory||'所选故事')}:{ }),...(schema.properties.storySummary?{storySummary:payload.storyBrief.summary==='尚未准备完整摘要，请依据已核原文生成。'?makePlan(1).summary:payload.storyBrief.summary,storyMatchReason:payload.storyBrief.matchReason,...await control.beforeText?.('recommend',payload,schema)}:{})};}
  if(schema.properties.requirements){control.frameReviews.push(payload);return await control.beforeText?.('frames',payload,schema)??{frameCountReview:{decision:'keep',proposedCount:payload.plan.pages.length,reason:'受控任务已有空间。'},requirements:[]};}
  if(schema.properties.issues){control.reviews.push(payload);const value= {coverage:[{quote:payload.verifiedOriginal.text.slice(0,30),task:'受控原文与分镜核对',pages:[1],assessment:'adequate',reason:'受控回执，不代表真实语义审核。',issuePage:0}],titleReview:{title:payload.plan.title??'庄周梦蝶',reason:'标题准确对应当前故事。'},...(payload.reflectionCandidates?{reflectionChoice:{index:1,reason:'保留原文支持的认识，表达简洁。'}}:{}),...await control.beforeText?.('review',payload,schema)??{issues:[],...(payload.acceptanceCriteria?.length?{acceptanceResults:payload.acceptanceCriteria.map((_,index)=>({criterion:index+1,status:'passed',pages:[1],evidence:'受控分镜已包含要求中的关键行动与结果。'}))}:{})}};
   if(schema.properties.storyIssues&&value.storyIssues===undefined){
    const globalPages=new Set((value.acceptanceResults??[]).filter(result=>result.status==='failed').flatMap(result=>result.pages));
    const whole=issue=>issue.page===0||issue.requiresReplan||globalPages.has(issue.page);
    value.storyIssues=value.issues.filter(whole);
    value.issues=value.issues.filter(issue=>!whole(issue));
   }
   return value;
  }
  if(payload.draft){
   (payload.revision?control.reflectionRepairs:control.reflections).push(payload);
   const override=await control.beforeText?.(payload.revision?'reflection-repair':'reflection',payload,schema);
   return schema.properties.candidates?{title:payload.draft.title,...override??{candidates:makeReflectionCandidates(makePlan(1).reflection)}}:override??{reflection:'梦醒之后，仍可以记住梦中的自在。'};
  }
  if(schema.properties.edits){control.structures.push(payload);return await control.beforeText?.('structure',payload,schema)??{edits:[{from:2,to:1,pages:[makePlan(1).pages[0]]}]};}
  if(payload.requestedPages){control.repairs.push(payload);return await control.beforeText?.('repair',payload,schema)??{pages:payload.requestedPages.map(page=>({page,...payload.plan.pages[page-1],prompt:payload.plan.pages[page-1].prompt+' Revised staging with one clear visible action.'}))};}
  const length=payload.exactPageCount==='auto'?control.autoLength:payload.exactPageCount,plan=makePlan(length);
  if(schema.properties.beats){control.outlines.push(payload);const override=await control.beforeText?.('outline',payload,schema);const {pages,...metadata}=plan;return override??{...metadata,beats:pages.map((_,i)=>`第 ${i+1} 幅的关键事件与动作。`)};}
  control.plans.push(payload);if(payload.batch)control.batches.push(payload);
  const override=await control.beforeText?.(payload.batch?'batch':'plan',payload,schema);
  return override??(payload.batch?{pages:plan.pages.slice(payload.batch.first-1,payload.batch.last)}:plan);
 }
 const transport=async(url,options)=>{
  if(String(url).startsWith('https://api.openai.com/v1/images/')){
   assert.match(String(url),/^https:\/\/api.openai.com\/v1\/images\/(generations|edits)$/);
   const form=options.body instanceof FormData?options.body:null;
   const prompt=form?form.get('prompt'):JSON.parse(options.body).prompt;
   const reference=form?Buffer.from(await form.get('image[]').arrayBuffer()).toString('base64'):null;
   return Response.json({data:[{b64_json:await image(prompt,reference,'openai')}]});
  }
  if(String(url).endsWith('/chat/completions')&&provider==='local'){
   const body=JSON.parse(options.body),value=await planned(body.messages[1].content,body.response_format.json_schema.schema);
   control.compatibleRequests??=[];
   control.compatibleRequests.push({url:String(url),authorization:new Headers(options.headers).get('authorization'),redirect:options.redirect});
   control.textVia.add('local');
   return Response.json({model:body.model,choices:[{finish_reason:'stop',message:{content:JSON.stringify(value)}}]});
  }
  if(provider==='claude-api'){
   assert.equal(url,'https://api.anthropic.com/v1/messages');
   assert.equal(new Headers(options.headers).get('authorization'),'Bearer controlled-claude-api');
   assert.equal(options.redirect,'error');
   const body=JSON.parse(options.body);
   const value=await planned(body.messages[0].content,body.output_config.format.schema);
   control.textVia.add('claude-api');
   return Response.json({model:body.model,stop_reason:'end_turn',usage:{input_tokens:12,output_tokens:34},content:[{type:'text',text:JSON.stringify(value)}]});
  }
  if(provider==='deepseek'&&String(url).startsWith('https://api.deepseek.com/')){
   assert.equal(String(url),'https://api.deepseek.com/responses','No external source/inference request');
   assert.equal(options.headers.Authorization,'Bearer controlled');
   const body=JSON.parse(options.body),payload=JSON.parse(body.input[0].content),value=geminiEvidenceAnswer(await planned(body.input[0].content,body.text.format.schema),payload,body.text.format.schema);
   control.textVia.add('deepseek');
   return Response.json({status:'completed',id:'controlled',model:body.model,usage:{input_tokens:1,output_tokens:1},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(value)}]}]});
  }
  assert.match(String(url),/^https:\/\/generativelanguage.googleapis.com\//,'No external source/inference request');
  const body=JSON.parse(options.body),parts=body.contents[0].parts;
  const schema=body.generationConfig.responseFormat?.text.schema;
  if(!body.generationConfig.responseModalities)control.textVia.add('gemini');
  const output=body.generationConfig.responseModalities?{inlineData:{mimeType:'image/png',data:await image(parts.find(p=>p.text).text,parts.find(p=>p.inlineData)?.inlineData.data,'gemini')}}:{text:JSON.stringify(geminiEvidenceAnswer(await planned(parts[0].text,schema),JSON.parse(parts[0].text),schema))};
  return Response.json({candidates:[{finishReason:'STOP',content:{parts:[output]}}],responseId:'controlled',usageMetadata:{calls:1}});
 };
 const runner={async status(){return {configured:true};},async run(job){if(!job.generateImage){control.textVia.add('codex');control.onTextJob?.(job);}return {text:job.generateImage?'':JSON.stringify(await planned(job.prompt,job.schema)),image:job.generateImage?await image(job.prompt,job.image&&Buffer.from(job.image.bytes).toString('base64'),'codex'):null,model:'controlled',requestId:'controlled',usage:{calls:1}};}};
 let app,serving=false;
 const media=new FileMedia(path.join(dataDirectory,'media')),getFile=media.get.bind(media);
 media.get=key=>serving?app.services.media.get(key):getFile(key);
 // storage.imageProvider exercises the production composition with a separate drawing provider.
 const keys={gemini:{GEMINI_API_KEY:'controlled'},deepseek:{DEEPSEEK_API_KEY:'controlled'},openai:{OPENAI_API_KEY:'controlled'}};
 const generation=createReaderProvider({SHIQU_AI_PROVIDER:provider,...(storage.imageProvider?{SHIQU_IMAGE_PROVIDER:storage.imageProvider}:{}),...keys[provider],...keys[storage.imageProvider]},media,transport,runner);
 // 如需演练历史迁移，在生产应用打开书库之前写入隔离数据。
 const options={root,dataDirectory,transport,variables,...(storage.liveVariables?{providerVariables:storage.liveVariables}:{generation})};
 try{if(storage.initialize)await storage.initialize(dataDirectory,root);app=createApplication(options);serving=true;}
 catch(error){await rm(root,{recursive:true,force:true});throw error;}
 async function stop(){control.hold=false;for(const call of control.calls)call.resolve();await app.close();serving=false;}
 const coordinators=[];
 t?.after(async()=>{app.stopGeneration();for(const coordinator of coordinators)coordinator.stop();control.hold=false;for(const call of control.calls)call.resolve();for(const coordinator of coordinators)await coordinator.close();await stop();if(!storage.retain)await rm(root,{recursive:true,force:true});});
 const overrides=new Map();
 async function request(suffix,method='GET',body,headers={}){
  // Helpers model explicit user commands; raw transport-contract tests can call app.handle directly.
  if(method==='POST'&&suffix.endsWith('/production-control')&&body?.action&&!body.requestId)body={...body,requestId:crypto.randomUUID()};
  if(method==='POST'&&suffix.endsWith('/review-override')&&!body?.requestId){
   const id=suffix.split('/')[1];
   if(!overrides.has(id)){const snapshot=await read(id),fault=snapshot.faults?.find(f=>f.stage==='review'&&f.state==='pending');overrides.set(id,{requestId:crypto.randomUUID(),faultId:fault?.id||'no-current-review'});}
   body={...body,...overrides.get(id)};
  }
  return app.handle(new Request('http://localhost/api/reader/'+suffix,{method,headers:{'Content-Type':'application/json',...headers},body:body===undefined?undefined:JSON.stringify(body)}));
 }
 async function json(suffix,method='GET',body){const response=await request(suffix,method,body);assert.ok(response.ok,`${response.status}: ${suffix}`);return response.json();}
 async function create(length=8,overrides={}){const id=crypto.randomUUID();await json('sessions','POST',{requestId:id,selection:{...selection,length,...overrides}});return id;}
 const demand=async(id,viewerId=crypto.randomUUID(),page=0,retry=false)=>{
  const session=await json(`sessions/${id}/production`,'POST',{viewerId,page,retry:false});
  if(!retry||session.generationControl!=='active'||session.superseded)return session;
  const fault=session.faults?.find(f=>f.retryAllowed);if(!fault)return session;
  return json(`sessions/${id}/recover`,'POST',{requestId:crypto.randomUUID(),faultId:fault.id});
 };
 const read=id=>json(`sessions/${id}`);
 // Model an explicit extraction-button click; requesting viewing demand never starts an idle intake.
 const startDiscovery=async(id,title)=>{const saved=await read(id);return json(`sessions/${id}/setup`,'POST',{requestId:crypto.randomUUID(),generation:saved.intake.generation,action:'search',title:title??(saved.selection.discovery?.mode==='title'?saved.selection.discovery.title:'')});};
 const leave=(id,viewerId)=>json(`sessions/${id}/production`,'DELETE',{viewerId});
 return {root,dataDirectory,options,control,media,generation,planned,request,json,create,demand,startDiscovery,read,leave,stop,coordinators,get app(){return app;},async restart(){await stop();app=createApplication(options);serving=true;}};
}
