// 官方书库发布与安装共用清单格式；仅接受可验证的普通文件。
import {createHash,randomUUID} from 'node:crypto';
import {lstatSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,realpathSync,renameSync,rmdirSync,rmSync,writeFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import path from 'node:path';
import {unzipSync,zipSync} from 'fflate';
import {z} from 'zod';
import {readerBooks} from '../lib/reader-books.ts';
import {classicsArchive,classicsLocation,classicsManifest,classicsVectors,installedClassics} from './classics-paths.ts';

const maxBytes=512*1024*1024,maxFiles=4096;
const hash=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
const allowedRoots=new Set(['originals','licenses','story-cards']);
const rootFiles=new Set(['catalog.json','source-notices.md',classicsVectors,classicsManifest]);
const partPattern=/^[^\\/:*?"<>|]+$/;
function validPath(name:string){
 const parts=name.split('/');
 return name.length<=512&&(parts.length===1?rootFiles.has(name):allowedRoots.has(parts[0]))
  &&parts.every(part=>partPattern.test(part)&&Array.from(part).every(char=>char.charCodeAt(0)>=32)&&!/[ .]$/.test(part)&&!/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(part));
}
const sha=z.string().regex(/^[a-f0-9]{64}$/);
const packageSchema=z.object({
 format:z.literal(1),version:z.string().regex(/^\d+\.\d+\.\d+$/),
 model:z.object({name:z.string().min(1),digest:sha,dimensions:z.number().int().positive(),encoding:z.string().min(1)}).strict(),
 books:z.array(z.object({id:z.string(),edition:sha,cards:z.number().int().positive()}).strict()),
 files:z.array(z.object({path:z.string().refine(validPath),size:z.number().int().nonnegative().max(maxBytes),sha256:sha}).strict()).min(1).max(maxFiles),
}).strict();
type Manifest=z.infer<typeof packageSchema>;
type FileSet=Map<string,Uint8Array>;
export type ClassicsProgress={phase:'downloading'|'verifying'|'installing';bytes?:number;total?:number};

function unique(names:Iterable<string>){
 const seen=new Set<string>();
 for(const name of names){
  const key=name.normalize('NFC').toLowerCase();
  if(!validPath(name)||seen.has(key))throw Error('书库包包含不安全或重复的文件名。');
  seen.add(key);
 }
}

function fileInfo(filename:string){
 try{return lstatSync(filename);}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
}

function readTree(root:string,required:string[]){
 const entries=new Map<string,Uint8Array>();let total=0;
 function visit(name:string){
  const absolute=path.join(root,name),info=lstatSync(absolute);
  if(info.isDirectory()){
   for(const child of readdirSync(absolute).sort())visit(name?name+'/'+child:child);
   return;
  }
  if(!info.isFile()||info.nlink!==1||!validPath(name)||entries.size>=maxFiles||(total+=info.size)>maxBytes)throw Error('原典目录包含不受支持的文件。');
  entries.set(name,readFileSync(absolute));
 }
 for(const name of required)visit(name);
 unique(entries.keys());return entries;
}

function checkedManifest(files:FileSet,version:string){
 const raw=files.get(classicsManifest);
 if(!raw)throw Error('找不到古典书库清单。');
 const manifest=packageSchema.parse(JSON.parse(Buffer.from(raw).toString('utf8')));
 if(manifest.version!==version)throw Error(`书库包版本 ${manifest.version} 与当前拾趣 ${version} 不匹配。`);
 unique(manifest.files.map(file=>file.path));
 if(manifest.files.length!==files.size-1||manifest.files.some(file=>file.path===classicsManifest||!files.has(file.path)))throw Error('古典书库文件与清单不一致。');
 for(const {path:name,size,sha256} of manifest.files){
  const bytes=files.get(name)!;
  if(size!==bytes.length||hash(bytes)!==sha256)throw Error('古典书库文件 SHA-256 校验失败。');
 }
 const catalog=z.object({books:z.array(z.object({id:z.string(),originalFile:z.string()}))}).parse(JSON.parse(Buffer.from(files.get('catalog.json')??[]).toString('utf8')));
 const ids=new Set(manifest.books.map(book=>book.id));
 if(ids.size!==readerBooks.length||manifest.books.length!==ids.size||catalog.books.length!==ids.size||!readerBooks.every(book=>ids.has(book.id))||!files.has(classicsVectors)||!files.has('source-notices.md'))throw Error('古典书库书目或向量缺失。');
 if(new Set(catalog.books.map(book=>book.id)).size!==ids.size||catalog.books.some(book=>!ids.has(book.id)||!book.originalFile.startsWith('originals/')||!validPath(book.originalFile)||!files.has(book.originalFile)&&![...files.keys()].some(name=>name.startsWith(book.originalFile+'/'))))throw Error('古典书库缺少原文。');
 for(const book of manifest.books){
  const cards=files.get('story-cards/'+encodeURIComponent(book.id)+'.json');
  if(!cards||JSON.parse(Buffer.from(cards).toString('utf8')).edition!==book.edition)throw Error('故事卡版本与资源包不一致。');
 }
 return manifest;
}

function readArchive(zip:Buffer){
 // fflate 负责解压；先检查中央目录的类型、长度及路径，避免展开非普通文件。
 if(zip.length<22||zip.length>maxBytes)throw Error('古典书库 ZIP 大小不受支持。');
 let end=zip.length-22;
 while(end>=0&&zip.length-end<=65557&&(zip.readUInt32LE(end)!==0x06054b50||end+22+zip.readUInt16LE(end+20)!==zip.length))end--;
 if(end<0||zip.length-end>65557||zip.readUInt32LE(end+4)!==0)throw Error('古典书库 ZIP 格式不受支持。');
 const count=zip.readUInt16LE(end+10),names=[];let offset=zip.readUInt32LE(end+16),expanded=0;
 if(!count||count>maxFiles||count!==zip.readUInt16LE(end+8)||offset+zip.readUInt32LE(end+12)!==end)throw Error('古典书库 ZIP 目录无效。');
 for(let i=0;i<count;i++){
  if(offset+46>end||zip.readUInt32LE(offset)!==0x02014b50)throw Error('古典书库 ZIP 目录无效。');
  const flags=zip.readUInt16LE(offset+8),method=zip.readUInt16LE(offset+10),size=zip.readUInt32LE(offset+20),raw=zip.readUInt32LE(offset+24);
  const length=zip.readUInt16LE(offset+28),next=offset+46+length+zip.readUInt16LE(offset+30)+zip.readUInt16LE(offset+32);
  const attrs=zip.readUInt32LE(offset+38),kind=attrs>>>28,local=zip.readUInt32LE(offset+42);
  if(next>end||flags&1||![0,8].includes(method)||kind!==0&&kind!==8||attrs&0x10||local+30>end||(expanded+=raw)>maxBytes)throw Error('古典书库 ZIP 含有不受支持的条目。');
  const localName=zip.readUInt16LE(local+26),start=local+30+localName+zip.readUInt16LE(local+28);
  const name=zip.subarray(offset+46,offset+46+length);
  if(zip.readUInt32LE(local)!==0x04034b50||size+start>end||!name.equals(zip.subarray(local+30,local+30+localName)))throw Error('古典书库 ZIP 条目与目录不符。');
  names.push(name.toString('utf8'));offset=next;
 }
 if(offset!==end)throw Error('古典书库 ZIP 目录长度不符。');
 unique(names);
 const files=new Map(Object.entries(unzipSync(zip)));
 if(files.size!==count||names.some(name=>!files.has(name)))throw Error('未能完整解开古典书库 ZIP。');
 return files;
}

export function buildClassicsPackage(source:string,vectors:string,version:string){
 const files=readTree(source,['catalog.json','source-notices.md','licenses','originals','story-cards']);
 const data=new DatabaseSync(vectors,{readOnly:true});
 let books:Manifest['books'],model:Manifest['model'];
 try{
  const tables=data.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all().map(row=>row.name);
  if(tables.length!==1||tables[0]!=='vectors'||data.prepare('PRAGMA quick_check').get()?.quick_check!=='ok')throw Error('发行向量文件不符合只读资源要求。');
  const identities=data.prepare('SELECT DISTINCT identity FROM vectors').all();
  if(identities.length!==1)throw Error('发行向量必须来自同一模型。');
  const {name,digest,dimensions,encoding}=JSON.parse(String(identities[0].identity));model={name,digest,dimensions,encoding};
  books=data.prepare('SELECT book_id AS id,edition,COUNT(*) AS cards FROM vectors GROUP BY book_id,edition ORDER BY book_id').all() as Manifest['books'];
 }finally{data.close();}
 files.set(classicsVectors,readFileSync(vectors));
 if([...files.values()].reduce((sum,bytes)=>sum+bytes.length,0)>maxBytes)throw Error('古典书库超过发布大小限制。');
 const manifest={format:1,version,model,books,files:[...files].map(([name,bytes])=>({path:name,size:bytes.length,sha256:hash(bytes)}))};
 files.set(classicsManifest,Buffer.from(JSON.stringify(manifest)+'\n'));
 checkedManifest(files,version);
 return zipSync(Object.fromEntries(files),{level:4,mtime:new Date('2020-01-01T00:00:00Z')});
}

const releaseUrl=(version:string,name:string)=>`https://github.com/yysun/shiqu/releases/download/v${version}/${name}`;
async function releaseFile(url:string,fetcher:typeof fetch,method='GET'){
 const response=await fetcher(url,{method,signal:AbortSignal.timeout(10*60*1000)});
 if(!response.ok)throw Error(`同版古典书库下载暂不可用（HTTP ${response.status}）。可以重试或安装本地 ZIP。`);
 return response;
}
export async function classicsReleaseInfo(version:string,settingsFile:string,fetcher:typeof fetch=fetch){
 const response=await releaseFile(releaseUrl(version,classicsArchive),fetcher,'HEAD');
 return {version,bytes:Number(response.headers.get('content-length'))||null,directory:installedClassics(settingsFile)??null};
}
async function downloadArchive(version:string,fetcher:typeof fetch,progress:(value:ClassicsProgress)=>void){
 const checks=await releaseFile(releaseUrl(version,'SHA256SUMS.txt'),fetcher);
 const expected=(await checks.text()).split('\n').map(line=>line.trim().split(/\s+/)).find(([,file])=>file===classicsArchive)?.[0];
 if(!expected||!sha.safeParse(expected).success)throw Error('同版 Release 缺少古典书库 SHA-256。');
 const response=await releaseFile(releaseUrl(version,classicsArchive),fetcher);
 const total=Number(response.headers.get('content-length'))||undefined;
 if(!response.body||total&&total>maxBytes)throw Error('古典书库下载大小不受支持。');
 const chunks:Uint8Array[]=[];let bytes=0,last=0;
 for await(const chunk of response.body as unknown as AsyncIterable<Uint8Array>){
  bytes+=chunk.length;if(bytes>maxBytes)throw Error('古典书库下载超过大小限制。');
  chunks.push(chunk);
  if(Date.now()-last>200){progress({phase:'downloading',bytes,total});last=Date.now();}
 }
 const zip=Buffer.concat(chunks,bytes);
 if(hash(zip)!==expected)throw Error('古典书库 ZIP SHA-256 校验失败。');
 return zip;
}

function activate(location:string,directory:string){
 const temporary=location+'.'+randomUUID();
 try{writeFileSync(temporary,JSON.stringify({directory})+'\n',{flag:'wx',mode:0o600});renameSync(temporary,location);}
 finally{rmSync(temporary,{force:true});}
}

export async function installClassics(options:{version:string;settingsFile:string;target:string;zip?:string;existing?:boolean;worksDirectory?:string;root:string;fetcher?:typeof fetch;progress?:(value:ClassicsProgress)=>void}){
 const {version,settingsFile,zip,existing,root,worksDirectory,fetcher=fetch,progress=()=>{}}=options;
 const target=path.resolve(options.target);
 const relative=(parent:string,child:string)=>{const rel=path.relative(parent,child);return !rel||!path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep);};
 const overlaps=(a:string,b:string)=>relative(a,b)||relative(b,a);
 const canonical=(file:string):string=>fileInfo(file)?realpathSync(file):path.join(canonical(path.dirname(file)),path.basename(file));
 const destination=canonical(target);
 if(fileInfo(target)?.isSymbolicLink()||overlaps(destination,canonical(root))||worksDirectory&&overlaps(destination,canonical(worksDirectory)))throw Error('请选择与应用及作品数据分开的古典书库目录。');
 if(zip&&(!fileInfo(zip)?.isFile()||lstatSync(zip).size>maxBytes))throw Error('请选择可读取的古典书库 ZIP。');
 const archive=existing?undefined:zip?readFileSync(zip):await downloadArchive(version,fetcher,progress);
 progress({phase:'verifying'});
 const files=archive?readArchive(archive):readTree(destination,['']);
 const manifest=checkedManifest(files,version);
 const location=classicsLocation(settingsFile),state=path.dirname(location);
 mkdirSync(state,{recursive:true,mode:0o700});
 const gate=new DatabaseSync(path.join(state,'classics-install.sqlite'));
 try{
  gate.exec('PRAGMA busy_timeout=5000; BEGIN EXCLUSIVE');
  if(!existing){
   progress({phase:'installing'});
   const current=fileInfo(destination);
   if(current&&!current.isDirectory())throw Error('古典书库目标不是目录。');
   if(current&&readdirSync(destination).length){
    const saved=readTree(destination,['']);checkedManifest(saved,version);
    if(hash(saved.get(classicsManifest)!)!==hash(files.get(classicsManifest)!))throw Error('该目录已包含其他书库版本，请选择新目录。');
   }else{
    if(current&&installedClassics(settingsFile)===destination)throw Error('当前书库目录缺少内容，请选择新目录。');
    const parent=path.dirname(destination);mkdirSync(parent,{recursive:true});
    const temporary=mkdtempSync(path.join(parent,'.classics-'));
    try{
     for(const [name,bytes] of files){const file=path.join(temporary,name);mkdirSync(path.dirname(file),{recursive:true});writeFileSync(file,bytes,{flag:'wx'});}
     if(current)rmdirSync(destination);
     try{renameSync(temporary,destination);}catch(error){if(current&&!fileInfo(destination))mkdirSync(destination);throw error;}
    }finally{rmSync(temporary,{recursive:true,force:true});}
   }
  }
  activate(location,destination);
  return {version:manifest.version,directory:destination,books:manifest.books.length};
 }finally{gate.close();}
}
