// 同一干净候选的独立关卡串行执行。只在显式重试时沿用上次通过且日志完好的阶段。
import {execFileSync,spawn} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {closeSync,mkdirSync,openSync,readFileSync,renameSync,writeFileSync,writeSync} from 'node:fs';
import path from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {git} from './release-check.mjs';
import {cleanCommit} from './main-ci-coverage.mjs';
import {selectAssuranceTests,assuranceCommand} from './test-assurance.mjs';
import {loadMetadata} from './test-metadata.mjs';

export function regressionStages(models,metadata=loadMetadata()){
 const assurance=selectAssuranceTests(undefined,metadata);
 const modelFiles=models?selectAssuranceTests(['models'],metadata):[];
 const shared=assurance.filter(file=>modelFiles.includes(file));
 if(!assurance.length||(models&&!modelFiles.length))throw Error('Missing required regression tests.');
 return [
  {name:'release',script:'release:check'},
  {name:'full',script:'test:full'},
  {name:'shared',files:shared},
  {name:'assurance',files:assurance.filter(file=>!shared.includes(file))},
  {name:'native',script:'desktop:test'},
  {name:'models',files:modelFiles.filter(file=>!shared.includes(file))},
 ].filter(stage=>stage.script||stage.files.length);
}

function identity(){
 const version=command=>execFileSync(command,['--version'],{encoding:'utf8',shell:command==='pnpm'&&process.platform==='win32'}).trim();
 return {commit:git(['rev-parse','HEAD']),node:process.versions.node,platform:process.platform,arch:process.arch,
  pnpm:version('pnpm'),cargo:version('cargo'),rustc:version('rustc'),rustfmt:version('rustfmt')};
}

const directory=id=>path.join('.data','regression',id);
const logFile=(id,name)=>path.join(directory(id),name+'.log');
const digest=file=>createHash('sha256').update(readFileSync(file)).digest('hex');

function reusable(previous,stage){
 const entry=previous?.results.find(result=>result.name===stage.name);
 if(entry?.exitCode!==0)return null;
 try{return digest(logFile(entry.source,stage.name))===entry.digest?entry:null;}catch{return null;}
}

async function execute(stage,id){
 const {command,args,env}=stage.script?{command:'pnpm',args:['run',stage.script],env:process.env}:assuranceCommand(stage.files,id+'-'+stage.name);
 const file=logFile(id,stage.name),fd=openSync(file,'wx',0o600),start=Date.now();
 console.log(`Running ${stage.name} (${stage.script??stage.files.length+' files'})`);
 const child=spawn(command,args,{env,shell:Boolean(stage.script)&&process.platform==='win32',stdio:['inherit','pipe','pipe']});
 for(const [stream,out] of [[child.stdout,process.stdout],[child.stderr,process.stderr]]){
  stream.on('data',chunk=>{writeSync(fd,chunk);out.write(chunk);});
 }
 child.on('error',error=>console.error(error.message));
 const exitCode=await new Promise(resolve=>child.once('close',code=>resolve(code??1)));
 closeSync(fd);
 return {name:stage.name,source:id,exitCode,startedAt:new Date(start).toISOString(),durationMs:Date.now()-start,digest:digest(file)};
}

async function regression(args){
 if(args.some(arg=>!['--models','--retry'].includes(arg)))throw Error('Usage: pnpm test:regression [--models] [--retry]');
 const context=identity();
 if(!cleanCommit(context.commit))throw Error('Run release regression from a clean candidate checkout.');
 const checkpoint=path.join(git(['rev-parse','--absolute-git-dir']),'shiqu-regression.json');
 let previous;
 if(args.includes('--retry')){
  try{previous=JSON.parse(readFileSync(checkpoint,'utf8'));}catch{throw Error('No readable prior run. Start a fresh regression.');}
  if(!isDeepStrictEqual(previous.context,context))throw Error('Candidate or tools changed. Start a fresh regression.');
  if(previous.exitCode===0)throw Error('The previous regression already passed.');
 }
 const models=args.includes('--models')||Boolean(previous?.models);
 const stages=regressionStages(models);
 if(previous&&!isDeepStrictEqual(stages,previous.stages))throw Error('Test scope changed. Start a fresh regression.');
 const id=new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID().slice(0,8);
 // 先保留所有有效结果。即使重试再次中断，也不会丢失后续已通过阶段。
 const results=stages.map(stage=>reusable(previous,stage)).filter(Boolean);
 const report={id,context,models,stages,previous:previous?.id,results,exitCode:null};
 mkdirSync(directory(id),{recursive:true});
 console.log(`Regression ${id} for ${context.commit}. Evidence in ${directory(id)}`);
 function save(){
  const json=JSON.stringify(report,null,2)+'\n';
  writeFileSync(path.join(directory(id),'run.json'),json);
  writeFileSync(checkpoint+'.'+id,json,{mode:0o600});
  renameSync(checkpoint+'.'+id,checkpoint);
 }
 save();
 for(const stage of stages){
  const prior=results.find(result=>result.name===stage.name);
  if(prior){console.log(`Reusing ${stage.name} from ${prior.source}`);continue;}
  const result=await execute(stage,id);
  if(!cleanCommit(context.commit))throw Error('Checkout changed during regression. Current stage was discarded.');
  report.results.push(result);
  save();
 }
 if(!isDeepStrictEqual(identity(),context))throw Error('Candidate or tools changed during regression. Start a fresh run.');
 report.exitCode=report.results.some(result=>result.exitCode!==0)?1:0;
 save();
 console.log(`Regression ${report.exitCode?'FAILED':'PASS'}: ${report.results.map(r=>r.name+'='+r.exitCode).join(' ')}`);
 if(report.exitCode)console.log('Retry failed stages with pnpm test:regression --retry');
 process.exitCode=report.exitCode;
}

if(import.meta.main)await regression(process.argv.slice(2));
