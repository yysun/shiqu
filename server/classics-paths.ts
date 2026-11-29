// 古典原典与作品库分开定位，旧版设置的 JSON 结构保持不变。
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {desktopLibraryPaths} from './library-directory.ts';

export const classicsArchive='shiqu-classics.zip';
export const classicsManifest='shiqu-classics.json';
export const classicsVectors='story-card-vectors.sqlite';
export const sourceClassics=(root:string)=>path.join(root,'data/library');
export const classicsLocation=(settingsFile=desktopLibraryPaths().settings)=>path.join(path.dirname(settingsFile),'classics-location.json');

export function installedClassics(settingsFile?:string){
 try{
  const directory=JSON.parse(readFileSync(classicsLocation(settingsFile),'utf8')).directory;
  if(typeof directory==='string'&&path.isAbsolute(directory)&&!/[\0\r\n]/.test(directory))return directory;
 }catch{/* 首次安装尚无位置记录。 */}
}

export function classicsDirectory(root:string,settingsFile?:string){
 return installedClassics(settingsFile)??sourceClassics(root);
}
