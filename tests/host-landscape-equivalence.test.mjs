// 逐幅释放真实横图队列，与宿主提交后的套图和打印状态对照。
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import path from 'node:path';
import {readFile,writeFile} from 'node:fs/promises';
import {createCanvas} from '@napi-rs/canvas';
import {jobs,prepare,runHost,submitArgs} from './fixtures/host-driver.mjs';
import {saved} from './fixtures/production-dag-story.mjs';
import {until} from './fixtures/production.mjs';
import {referenceImageKey} from '../lib/reader-image-assets.ts';

function image(page,edition,portrait=false){
 const canvas=portrait?createCanvas(54,96):createCanvas(96,64),ctx=canvas.getContext('2d');
 ctx.fillStyle=`rgb(${page*20},${edition*30},100)`;
 ctx.fillRect(0,0,canvas.width,canvas.height);
 return canvas.toBuffer('image/png');
}
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');

test('landscape parity at start, each saved frame, single-frame refresh and export',async t=>{
 const id=randomUUID(),traces=[];
 for(const mode of ['host','queue']){
  const acceptancePrompt='横图不应收到这项验收要求。';
  const f=await prepare(t,mode,{acceptancePrompt},id),host=mode==='host';
  const portraitForPage=page=>image(page,0,true);
  f.control.portraitForPage=page=>portraitForPage(page).toString('base64');
  if(host){
   await f.cli(['stories','pause',id]);
   await runHost(f,id,{portraitForPage});
  }
  const portrait=await f.drive(id);
  assert.equal(portrait.lifecycle.phase,'completed');
  const route=`sessions/${id}/landscape`,status=()=>f.json(route);
  const offer=async()=> (await f.cli(['stories','work',id])).steps;
  const media=async url=>url?hash((await f.media.get(referenceImageKey(id,url))).body):null;
  const portraitHashes=await Promise.all(portrait.story.pages.map(page=>media(page.image)));
  const filename=path.join(f.root,'landscape.png');
  let edition=1;
  f.control.landscapeForPage=page=>image(page,edition).toString('base64');
  f.control.hold=true;
  const trace=[];
  const snapshot=async expected=>{
   const view=await status(),sets=await f.json(route+'/sets');
   assert.equal(view.ready,expected);
   assert.equal(view.total,4);
   assert.deepEqual(view.failed,[]);
   assert.equal(view.matchesSavedPages,true);
   assert.equal(view.hostWaitingPage,host&&expected<4?view.images.findIndex(image=>!image)+1:undefined);
   if(host&&expected<4)assert.equal(view.startToken,undefined);
   const stored=await saved(f,id),print=stored.landscapePrints.at(-1);
   assert.equal(print.id,view.printId);
   assert.deepEqual(print.frameKeys,stored.dag.order);
   assert.deepEqual(await Promise.all(stored.images.map(media)),portraitHashes);
   assert.equal((await f.details(id)).lifecycle.phase,'completed');
   const calls=(await jobs(f,id)).filter(job=>job.kind==='landscape-print'&&job.version===print.id);
   const receipts=[];
   for(const job of calls.filter(job=>job.state==='succeeded')){
    const {input,reusedFrom}=JSON.parse(job.payload),result=JSON.parse(job.result);
    const {reference,...request}=input;
    receipts.push({request,reference:await media(reference),image:await media(result.image),reused:!!reusedFrom});
    if(host)assert.equal(job.attempts,0);
   }
   receipts.sort((a,b)=>a.request.index-b.request.index);
   assert.equal(receipts.length,expected);
   const pending=host?(await offer()).map(step=>step.page)
    :calls.filter(job=>['queued','running'].includes(job.state)).map(job=>JSON.parse(job.payload).input.index+1).sort((a,b)=>a-b);
   const exportResponse=await f.request(`sessions/${id}/export?layout=landscape`);
   assert.equal(exportResponse.status,expected===4||print.replaces?200:409);
   const output=exportResponse.ok?await Promise.all((await exportResponse.json()).images.map(media)):null;
   trace.push({ready:view.ready,matching:view.matchesSavedPages,pending,plan:print.plan,receipts,output,
    sets:await Promise.all(sets.map(async set=>({ready:set.ready,total:set.total,replacement:!!set.replaces,
     printable:set.state==='completed',images:await Promise.all(set.images.map(media))})))});
  };
  const start=async refresh=>{
   const input={startToken:(await status()).startToken,...(refresh?{refresh}:{artStyle:'watercolor'})};
   if(host)await f.cli(['api','POST','reader/'+route],{...input,drawBy:'host'});
   else await f.json(route,'POST',input);
  };
  const publishedPrompts=new Map();
  const publish=async page=>{
   if(host){
    const step=(await offer()).find(step=>step.page===page);
    assert.ok(step);
    publishedPrompts.set(`${edition}:${page}`,step.input);
    assert.equal(hash(await readFile(step.referenceFiles[0])),portraitHashes[page-1]);
    await writeFile(filename,image(page,edition));
    await f.cli([...submitArgs(id,step),'--image',filename]);
   }else{
    const find=()=>f.control.calls.findLast(call=>call.landscape&&call.page===page-1&&!call.done);
    await until(()=>find(),10000);
    const call=find(),printId=(await status()).printId;
    publishedPrompts.set(`${edition}:${page}`,call.prompt);
    assert.equal(hash(Buffer.from(call.reference,'base64')),portraitHashes[page-1]);
    call.resolve();
    await until(async()=>(await jobs(f,id)).some(job=>job.kind==='landscape-print'&&job.version===printId
     &&JSON.parse(job.payload).input.index===page-1&&job.state==='succeeded'&&job.result),10000);
   }
  };
  const contract=(edition,page)=>{
   const prompt=publishedPrompts.get(`${edition}:${page}`),frame=portrait.story.pages[page-1];
   assert.ok(prompt.includes(frame.prompt));
   assert.match(prompt,/庄周/);
   assert.match(prompt,/3:2 landscape/);
   assert.ok(!prompt.includes(frame.caption));
   assert.ok(!prompt.includes(portrait.selection.productionPrompt));
   assert.ok(!prompt.includes(acceptancePrompt));
   return prompt;
  };
  try{
   await start();
   await snapshot(0);
   for(let page=1;page<=4;page++){
    await publish(page);
    await snapshot(page);
   }
   const original=await status(),before=trace.at(-1).output;
   edition=2;
   await start({setId:original.printId,page:2});
   await snapshot(3);
   assert.deepEqual(trace.at(-1).output,before);
   assert.deepEqual(trace.at(-1).pending,[2]);
   await publish(2);
   await snapshot(4);
   const after=trace.at(-1).output;
   assert.notEqual(after[1],before[1]);
   assert.deepEqual(after.filter((_,i)=>i!==1),before.filter((_,i)=>i!==1));
   assert.equal(trace.at(-1).receipts.filter(receipt=>receipt.reused).length,3);
   traces.push({trace,prompts:[...[1,2,3,4].map(page=>contract(1,page)),contract(2,2)]});
  }finally{
   f.control.hold=false;
   for(const call of f.control.calls)call.resolve();
  }
 }
 assert.deepEqual(traces[0],traces[1]);
 t.diagnostic('ready counts 0 → 1 → 2 → 3 → 4 → refresh 3 → 4');
});
