// 古典原典以应用版本存放在用户配置目录旁，与作品及旧版设置分开。
import {lstatSync,readFileSync,realpathSync} from 'node:fs';
import path from 'node:path';

export type ClassicsResource='books'|'vectors';
export const classicsArchive='shiqu-classics.zip';
export const classicsVectorsArchive='shiqu-classics-vectors.zip';
export const classicsAsset=(resource:ClassicsResource)=>resource==='vectors'?classicsVectorsArchive:classicsArchive;
export const classicsEmbedding={name:'qwen3-embedding:0.6b',digest:'ac6da0dfba84a81fdbfbaf330198c33cd77c4cdfc53e8bc50eb581914a15621d',dimensions:1024,encoding:'story-card-title-summary-v1'};
export const classicsManifest='shiqu-classics.json';
export const classicsVectors='story-card-vectors.sqlite';
export const sourceClassics=(root:string)=>path.join(root,'data/library');
export const stableClassicsVersion=(value:unknown):value is string=>typeof value==='string'&&/^\d+\.\d+\.\d+$/.test(value);
export const classicsInstallDirectory=(settingsFile:string,version:string,resource:ClassicsResource='books')=>path.join(path.dirname(settingsFile),resource==='vectors'?'classics-vectors':'classics','v'+version);

export function installedClassics(settingsFile:string,version:unknown,resource:ClassicsResource='books'){
 if(!stableClassicsVersion(version))return;
 const target=classicsInstallDirectory(settingsFile,version,resource);
 try{
  if(lstatSync(path.dirname(target)).isDirectory()&&lstatSync(target).isDirectory()&&lstatSync(path.join(target,classicsManifest)).isFile())return realpathSync.native(target);
 }catch{/* 第一次下载和启动无需古典书库。 */}
}

export function classicsResources(root:string,settingsFile:string){
 let version:unknown;
 try{version=JSON.parse(readFileSync(path.join(root,'package.json'),'utf8')).version;}catch{/* 测试夹具及源码工具仍可直接读原典。 */}
 const vectors=installedClassics(settingsFile,version,'vectors');
 return {books:installedClassics(settingsFile,version)??sourceClassics(root),vectors:vectors?path.join(vectors,classicsVectors):undefined};
}
