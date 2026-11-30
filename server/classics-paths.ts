// 用户目录中的同版原典优先。预制向量只在当前语料与制备版本一致时接入。
import {createHash} from 'node:crypto';
import {lstatSync,readFileSync,readdirSync,realpathSync} from 'node:fs';
import path from 'node:path';

export type ClassicsResource='books'|'vectors';
export const classicsVectorsArchive='shiqu-classics-vectors.zip';
export const classicsEmbedding={name:'qwen3-embedding:0.6b',digest:'ac6da0dfba84a81fdbfbaf330198c33cd77c4cdfc53e8bc50eb581914a15621d',dimensions:1024,encoding:'story-card-title-summary-v1'};
export const classicsManifest='shiqu-classics.json';
export const classicsVectors='story-card-vectors.sqlite';
export const classicsReleaseReceipt='.github/classics-release.json';
export const sourceClassics=(root:string)=>path.join(root,'data/library');
export const stableClassicsVersion=(value:unknown):value is string=>typeof value==='string'&&/^\d+\.\d+\.\d+$/.test(value);
export const classicsInstallDirectory=(settingsFile:string,version:string,resource:ClassicsResource='books')=>path.join(path.dirname(settingsFile),resource==='vectors'?'classics-vectors':'classics','v'+version);

export function classicsResourceVersion(root:string){
 try{
  const manifest=JSON.parse(readFileSync(path.join(root,'package.json'),'utf8'));
  const version=manifest.classicsVersion??manifest.version;
  if(stableClassicsVersion(version))return version;
 }catch{/* 源码测试夹具不一定含应用元数据。 */}
 return 'unknown';
}

export function installedClassics(settingsFile:string,version:unknown,resource:ClassicsResource='books'){
 if(!stableClassicsVersion(version))return;
 const target=classicsInstallDirectory(settingsFile,version,resource);
 try{
  const content=resource==='books'?'catalog.json':classicsVectors;
  if(lstatSync(path.dirname(target)).isDirectory()&&lstatSync(target).isDirectory()&&
    lstatSync(path.join(target,classicsManifest)).isFile()&&lstatSync(path.join(target,content)).isFile())return realpathSync.native(target);
 }catch{/* 用户尚未安装该资源。 */}
}

export function readClassicsCorpus(directory:string){
 const digest=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
 const catalog=readFileSync(path.join(directory,'catalog.json'));
 const cardsDirectory=path.join(directory,'story-cards');
 const cards=new Map(readdirSync(cardsDirectory,{withFileTypes:true})
  .filter(entry=>entry.isFile()&&entry.name.endsWith('.json'))
  .map(entry=>entry.name).sort()
  .map(name=>[name,readFileSync(path.join(cardsDirectory,name))]));
 if(!cards.size)throw Error('无法核对古典书库的书目和故事卡。');
 const entries=[...cards].map(([name,bytes])=>['story-cards/'+name,digest(bytes)]);
 return {corpus:digest(Buffer.from(JSON.stringify([digest(catalog),entries]))),cards};
}

export function classicsSources(root:string,settingsFile:string,version:string){
 return installedClassics(settingsFile,version)??sourceClassics(root);
}

export function classicsResources(root:string,settingsFile:string){
 const version=classicsResourceVersion(root);
 const books=classicsSources(root,settingsFile,version);
 const vectors=installedClassics(settingsFile,version,'vectors');
 if(vectors)try{
  const manifest=JSON.parse(readFileSync(path.join(vectors,classicsManifest),'utf8'));
  const file=path.join(vectors,classicsVectors);
  if(manifest.resource==='vectors'&&manifest.version===version&&lstatSync(file).isFile()&&manifest.corpus===readClassicsCorpus(books).corpus)return {books,vectors:file};
 }catch{/* 书库切换或损坏时继续提供正常的原文和自建索引。 */}
 return {books,vectors:undefined};
}
