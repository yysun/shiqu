// 古典原典以应用版本存放在用户配置目录旁，与作品及旧版设置分开。
import {lstatSync,readFileSync,realpathSync} from 'node:fs';
import path from 'node:path';

export const classicsArchive='shiqu-classics.zip';
export const classicsManifest='shiqu-classics.json';
export const classicsVectors='story-card-vectors.sqlite';
export const sourceClassics=(root:string)=>path.join(root,'data/library');
export const stableClassicsVersion=(value:unknown):value is string=>typeof value==='string'&&/^\d+\.\d+\.\d+$/.test(value);
export const classicsInstallDirectory=(settingsFile:string,version:string)=>path.join(path.dirname(settingsFile),'classics','v'+version);

export function installedClassics(settingsFile:string,version:unknown){
 if(!stableClassicsVersion(version))return;
 const target=classicsInstallDirectory(settingsFile,version);
 try{
  if(lstatSync(path.dirname(target)).isDirectory()&&lstatSync(target).isDirectory()&&lstatSync(path.join(target,classicsManifest)).isFile())return realpathSync(target);
 }catch{/* 第一次下载和启动无需古典书库。 */}
}

export function classicsDirectory(root:string,settingsFile:string){
 let version:unknown;
 try{version=JSON.parse(readFileSync(path.join(root,'package.json'),'utf8')).version;}catch{/* 测试夹具及源码工具仍可直接读原典。 */}
 return installedClassics(settingsFile,version)??sourceClassics(root);
}
