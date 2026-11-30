// 古典原典以独立书库版本存放在用户配置目录旁。
import {lstatSync,readFileSync,realpathSync} from 'node:fs';
import path from 'node:path';

export type ClassicsResource='books'|'vectors';
export const classicsArchive='shiqu-classics.zip';
export const classicsVectorsArchive='shiqu-classics-vectors.zip';
export const classicsAsset=(resource:ClassicsResource)=>resource==='vectors'?classicsVectorsArchive:classicsArchive;
export const classicsEmbedding={name:'qwen3-embedding:0.6b',digest:'ac6da0dfba84a81fdbfbaf330198c33cd77c4cdfc53e8bc50eb581914a15621d',dimensions:1024,encoding:'story-card-title-summary-v1'};
export const classicsManifest='shiqu-classics.json';
export const classicsVectors='story-card-vectors.sqlite';
export const classicsReleaseReceipt='.github/classics-release.json';
export const sourceClassics=(root:string)=>path.join(root,'data/library');
export const stableClassicsVersion=(value:unknown):value is string=>typeof value==='string'&&/^\d+\.\d+\.\d+$/.test(value);
export const classicsInstallDirectory=(settingsFile:string,version:string,resource:ClassicsResource='books')=>path.join(path.dirname(settingsFile),resource==='vectors'?'classics-vectors':'classics','v'+version);

export function classicsResourceVersion(root:string){
 let appVersion='unknown';
 try{
  const manifest=JSON.parse(readFileSync(path.join(root,'package.json'),'utf8'));
  if(Object.hasOwn(manifest,'classicsVersion'))return typeof manifest.classicsVersion==='string'?manifest.classicsVersion:'unknown';
  if(typeof manifest.version==='string')appVersion=manifest.version;
 }catch{/* 源码测试夹具不一定含应用元数据。 */}
 try{
  const receipt=JSON.parse(readFileSync(path.join(root,classicsReleaseReceipt),'utf8'));
  if(stableClassicsVersion(receipt.version))return receipt.version;
 }catch{/* 旧应用和未准备发行书库的源码使用应用版本。 */}
 return appVersion;
}

export function installedClassics(settingsFile:string,version:unknown,resource:ClassicsResource='books'){
 if(!stableClassicsVersion(version))return;
 const target=classicsInstallDirectory(settingsFile,version,resource);
 try{
  if(lstatSync(path.dirname(target)).isDirectory()&&lstatSync(target).isDirectory()&&lstatSync(path.join(target,classicsManifest)).isFile())return realpathSync.native(target);
 }catch{/* 第一次下载和启动无需古典书库。 */}
}

export function classicsResources(root:string,settingsFile:string){
 const version=classicsResourceVersion(root);
 const vectors=installedClassics(settingsFile,version,'vectors');
 return {books:installedClassics(settingsFile,version)??sourceClassics(root),vectors:vectors?path.join(vectors,classicsVectors):undefined};
}
