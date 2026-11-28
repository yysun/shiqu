// 复用正式 CLI 与受控提供方的原始输出，用独立书库驱动宿主和队列。
import assert from 'node:assert/strict';
import path from 'node:path';
import {mkdir,symlink,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createCanvas} from '@napi-rs/canvas';
import {productionFixture,selection} from './production.mjs';
import {withLocalOriginal} from '../../server/local-generation.ts';
import {executeHeadless} from '../../server/headless-cli.ts';

const repository=process.cwd();
export const source={edition:'534f63d1b695bb00458836d43873a19eb3e72d9ca890945ea4afcf395df5af4d',sectionId:'zhuangzi-02',firstUnit:'zhuangzi-02-070',lastUnit:'zhuangzi-02-070'};
export const storySelection={...selection,length:4,source};

export async function setup(t,{imageWorkers}={}){
 const f=await productionFixture(t);
 f.options.production={autoStart:false,imageWorkers};
 await mkdir(path.join(f.root,'data'),{recursive:true});
 await symlink(path.join(repository,'data/library'),path.join(f.root,'data/library'),'junction');
 await f.restart();
 f.control.hold=false;
 const generator=f.generation.generator;
 f.generation.generator=()=>withLocalOriginal(generator(),f.app.services.localBooks,f.app.services.media);
 const cli=(args,input)=>executeHeadless(repository,args,{cwd:f.root,host:{directory:f.dataDirectory,application:f.app},...(input===undefined?{}:{input})});
 const create=async(overrides={},requestId=randomUUID())=>(await cli(['stories','create','--request-id',requestId],{selection:{...storySelection,...overrides},intake:false})).session.id;
 return {...f,app:f.app,cli,create};
}

export const submitArgs=(id,step,requestId=randomUUID())=>['stories','submit',id,'--work',step.id,'--hash',step.hash,'--model','controlled','--request-id',requestId];
export const jobs=async(f,id)=>(await f.app.services.database.prepare('SELECT * FROM production_jobs WHERE session_id=?').bind(id).all()).results;

export async function runHost(f,id,{until=()=>false,limit=100,portraitForPage=()=>createCanvas(54,96).toBuffer('image/png')}={}){
 const file=path.join(f.root,'test-portrait.png');
 const seen=[];
 for(let count=0;count<limit;count++){
  const {steps,reason}=await f.cli(['stories','work',id]),[step]=steps;
  if(!step||until(step))return {seen,step,reason};
  seen.push(step);
  const args=submitArgs(id,step);
  if(step.call==='draw'){
   await writeFile(file,portraitForPage(step.page));
   await f.cli([...args,'--image',file]);
  }
  else{
   const result=await f.planned(JSON.stringify(step.input),step.schema);
   try{await f.cli(args,result);}
   catch(error){throw Error(`Host reply for ${step.call}: ${error.message}`,{cause:error});}
  }
 }
 assert.fail('Host fixture exceeded its step budget');
}

export async function prepare(t,mode,options={},requestId){
 const f=await setup(t,{imageWorkers:1});
 f.control.portraitBytes=createCanvas(54,96).toBuffer('image/png').toString('base64');
 const host=mode==='host';
 const details=id=>f.cli(['stories','get',id]);
 const revisions=id=>f.cli(['stories','revisions',id]);
 const edit=async(id,change)=>{
  const previous=await revisions(id);
  const {session}=await f.cli(['stories','edit',id],{token:previous.token,changes:typeof change==='function'?change(previous):change});
  return session.id;
 };
 const drive=async id=>{
  const session=await details(id);
  if(session.lifecycle.continuation)await f.cli(['stories','continue',id,...(host?['--paused']:[])]);
  if(host){
   if((await details(id)).lifecycle.control==='active')await f.cli(['stories','pause',id]);
   await runHost(f,id);
  }else{
   f.app.startGeneration();
   await f.cli(['run',id,'--until','completed','--timeout','15']);
  }
  return details(id);
 };
 const id=await f.create(options,requestId);
 return {...f,id,drive,details,revisions,edit};
}


// 两份独立书库共用作品编号，固定调用的变化种子。
export async function compareExecutors(t,options,exercise){
 const id=randomUUID(),outcomes=[];
 for(const mode of ['host','queue'])outcomes.push(await exercise(await prepare(t,mode,options,id),mode==='host'));
 assert.deepEqual(outcomes[0],outcomes[1]);
}
export const currentPromptRecords=async(f,id)=>(await f.cli(['stories','prompts',id])).records.filter(record=>record.originId===id);
