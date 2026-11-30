// 官方书库发布与安装共用清单格式；仅接受可验证的普通文件。
import {createHash} from 'node:crypto';
import {lstatSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,realpathSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import path from 'node:path';
import {unzipSync,zipSync} from 'fflate';
import {z} from 'zod';
import {readerBooks} from '../lib/reader-books.ts';
import {classicsEmbedding,classicsInstallDirectory,classicsManifest,classicsSources,classicsVectors,classicsVectorsArchive,installedClassics,readClassicsCorpus,stableClassicsVersion} from './classics-paths.ts';
import {StoryCardEmbeddingStore} from './story-card-embeddings.ts';

const maxBytes=512*1024*1024,maxFiles=4096;
const hash=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
const validPath=(name:string)=>name===classicsVectors||name===classicsManifest;
const sha=z.string().regex(/^[a-f0-9]{64}$/);
const packageSchema=z.object({
 format:z.literal(1),resource:z.literal('vectors'),corpus:sha,version:z.string().regex(/^\d+\.\d+\.\d+$/),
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
 if(!raw)throw Error('找不到预制向量清单。');
 const manifest=packageSchema.parse(JSON.parse(Buffer.from(raw).toString('utf8')));
 if(manifest.version!==version)throw Error(`向量包版本 ${manifest.version} 与所需书库版本 ${version} 不匹配。`);
 const vector=files.get(classicsVectors);
 const metadata=manifest.files[0];
 if(files.size!==2||!vector||manifest.files.length!==1||metadata.path!==classicsVectors||
   metadata.size!==vector.length||metadata.sha256!==hash(vector))throw Error('预制向量文件与清单不一致。');
 const ids=new Set(manifest.books.map(book=>book.id));
 if(ids.size!==readerBooks.length||manifest.books.length!==ids.size||!readerBooks.every(book=>ids.has(book.id)))throw Error('预制向量书目缺失。');
 if(!matchesEmbedding(manifest.model))throw Error('预制向量模型信息无效。');
 return manifest;
}

function verifyCorpus(manifest:Pick<Manifest,'corpus'|'books'>,library:ReturnType<typeof readClassicsCorpus>){
 if(manifest.corpus!==library.corpus||manifest.books.some(book=>{
  const cards=library.cards.get(encodeURIComponent(book.id)+'.json');
  const data=cards&&JSON.parse(cards.toString('utf8'));
  return !data||data.edition!==book.edition||book.cards>data.cards.length;
 }))throw Error('预制向量与当前原典或故事卡不匹配。');
}

function matchesEmbedding(model:{digest:string;dimensions:number;encoding:string}){
 return model.digest===classicsEmbedding.digest&&model.dimensions===classicsEmbedding.dimensions&&model.encoding===classicsEmbedding.encoding;
}

function readArchive(bytes:Uint8Array){
 const zip=Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength);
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

function packageZip(files:FileSet,metadata:Omit<Manifest,'format'|'files'>){
 if([...files.values()].reduce((sum,bytes)=>sum+bytes.length,0)>maxBytes)throw Error('古典书库超过发布大小限制。');
 const manifest={...metadata,format:1,files:[...files].map(([name,bytes])=>({path:name,size:bytes.length,sha256:hash(bytes)}))};
 files.set(classicsManifest,Buffer.from(JSON.stringify(manifest)+'\n'));
 checkedManifest(files,metadata.version);
 return zipSync(Object.fromEntries(files),{level:4,mtime:new Date('2020-01-01T00:00:00Z')});
}

export function inspectClassicsVectors(vectors:string){
 const data=new DatabaseSync(vectors,{readOnly:true});
 let books:Manifest['books'],model:Manifest['model'];
 try{
  const tables=data.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all().map(row=>row.name);
  if(tables.length!==1||tables[0]!=='vectors'||data.prepare('PRAGMA quick_check').get()?.quick_check!=='ok')throw Error('发行向量文件不符合只读资源要求。');
  const identities=data.prepare('SELECT DISTINCT identity FROM vectors').all();
  if(identities.length!==1)throw Error('发行向量必须来自同一模型。');
  const {name,digest,dimensions,encoding}=JSON.parse(String(identities[0].identity));model={name,digest,dimensions,encoding};
  if(!matchesEmbedding(model))throw Error('发行向量模型与当前版本不匹配。');
  for(const row of data.prepare('SELECT dimensions,vector FROM vectors').iterate()){
   if(row.dimensions!==dimensions||!(row.vector instanceof Uint8Array)||row.vector.length!==dimensions*4){
    throw Error('发行向量维数或数据长度不正确。');
   }
   const bytes=new DataView(row.vector.buffer,row.vector.byteOffset,row.vector.byteLength);
   let nonzero=false;
   for(let offset=0;offset<bytes.byteLength;offset+=4){
    const value=bytes.getFloat32(offset,true);
    if(!Number.isFinite(value))throw Error('发行向量包含非有限值。');
    nonzero||=value!==0;
   }
   if(!nonzero)throw Error('发行向量包含全零值。');
  }
  books=data.prepare('SELECT book_id AS id,edition,COUNT(*) AS cards FROM vectors GROUP BY book_id,edition ORDER BY book_id').all()
   .map(({id,edition,cards})=>({id:String(id),edition:String(edition),cards:Number(cards)}));
 }finally{data.close();}
 return {books,model};
}

export function buildClassicsVectorsPackage(vectors:string,source:string,version:string){
 const {books,model}=inspectClassicsVectors(vectors);
 const library=readClassicsCorpus(source);
 const metadata={resource:'vectors' as const,version,books,model,corpus:library.corpus};
 verifyCorpus(metadata,library);
 return packageZip(new Map([[classicsVectors,readFileSync(vectors)]]),metadata);
}

// 发行与安装复用相同的 ZIP 及语料校验。
export function verifyClassicsVectorsArchive(bytes:Uint8Array,source:string,version:string){
 const files=readArchive(bytes),vectors=checkedManifest(files,version);
 verifyCorpus(vectors,readClassicsCorpus(source));
 return {vectors,vectorBytes:files.get(classicsVectors)!};
}

const releaseUrl=(version:string,name:string)=>`https://github.com/yysun/shiqu/releases/download/classics-v${version}/${name}`;
async function releaseFile(url:string,fetcher:typeof fetch,method='GET'){
 const response=await fetcher(url,{method,signal:AbortSignal.timeout(method==='HEAD'?15000:10*60*1000)});
 if(response.status===404)throw Error('此版本的预制向量暂未开放下载。请在资源发布后重试。');
 if(!response.ok)throw Error(`同版预制向量下载暂不可用（HTTP ${response.status}）。请稍后重试。`);
 return response;
}
export async function classicsReleaseInfo(version:string,settingsFile:string,fetcher:typeof fetch=fetch){
 if(!stableClassicsVersion(version))throw Error('当前拾趣没有有效的古典书库下载版本。');
 const response=await releaseFile(releaseUrl(version,classicsVectorsArchive),fetcher,'HEAD');
 return {version,bytes:Number(response.headers.get('content-length'))||null,directory:installedClassics(settingsFile,version,'vectors')??null};
}
async function downloadArchive(version:string,fetcher:typeof fetch,progress:(value:ClassicsProgress)=>void){
 const name=classicsVectorsArchive;
 const checks=await releaseFile(releaseUrl(version,'SHA256SUMS.txt'),fetcher);
 const expected=(await checks.text()).split('\n').map(line=>line.trim().split(/\s+/)).find(([,file])=>file===name)?.[0];
 if(!expected||!sha.safeParse(expected).success)throw Error('同版 Release 缺少古典书库 SHA-256。');
 const response=await releaseFile(releaseUrl(version,name),fetcher);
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

export async function installClassicsVectors(options:{version:string;settingsFile:string;worksDirectory:string;root:string;fetcher?:typeof fetch;progress?:(value:ClassicsProgress)=>void}){
 const {version,settingsFile,root,worksDirectory,fetcher=fetch,progress=()=>{}}=options;
 if(!stableClassicsVersion(version))throw Error('当前拾趣没有有效的古典书库下载版本。');
 const target=classicsInstallDirectory(settingsFile,version,'vectors'),state=path.dirname(target),directory=fileInfo(state);
 if(directory&&!directory.isDirectory())throw Error('古典书库资源目录无法使用。');
 const relative=(parent:string,child:string)=>{const rel=path.relative(parent,child);return !rel||!path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep);};
 const overlaps=(a:string,b:string)=>relative(a,b)||relative(b,a);
 // Windows 的临时目录可能使用 8.3 名称，统一比较文件系统解析后的实际路径。
 const canonical=(file:string):string=>fileInfo(file)?realpathSync.native(file):path.join(canonical(path.dirname(file)),path.basename(file));
 if(overlaps(canonical(state),canonical(root))||overlaps(canonical(state),canonical(worksDirectory)))throw Error('古典书库资源目录与应用或作品数据目录重叠。');
 const destination=path.join(canonical(state),path.basename(target));
 const result=(manifest:Manifest)=>({version:manifest.version,directory:realpathSync.native(destination),books:manifest.books.length});
 const readInstalled=()=>{
  const existing=fileInfo(destination);
  if(!existing)return;
  if(!existing.isDirectory())throw Error('古典书库版本目录已被占用。');
  return checkedManifest(readTree(destination,['']),version);
 };
 progress({phase:'verifying'});
 const books=classicsSources(root,settingsFile,version);
 let library:ReturnType<typeof readClassicsCorpus>;
 try{library=readClassicsCorpus(books);}catch{throw Error('无法读取原典或故事卡。请重新安装拾趣并重启。');}
 const installed=readInstalled();
 if(installed){verifyCorpus(installed,library);return result(installed);}
 const store=new StoryCardEmbeddingStore(worksDirectory,fetcher);
 const {identity}=await store.models(undefined,AbortSignal.timeout(15000)).catch(()=>({identity:undefined}));
 if(!identity||!matchesEmbedding(identity))throw Error('请启动本机 Ollama，在嵌入模型设置中配置 qwen3-embedding:0.6b，再下载预制向量。');
 const archive=await downloadArchive(version,fetcher,progress);
 progress({phase:'verifying'});
 const files=readArchive(archive),manifest=checkedManifest(files,version);
 verifyCorpus(manifest,library);
 mkdirSync(state,{recursive:true,mode:0o700});
 if(!lstatSync(state).isDirectory()||realpathSync.native(state)!==path.dirname(destination))throw Error('古典书库资源目录已变化，请重试。');
 const gate=new DatabaseSync(path.join(state,'install.sqlite'));
 try{
  gate.exec('PRAGMA busy_timeout=5000; BEGIN EXCLUSIVE');
  const currentLibrary=readClassicsCorpus(classicsSources(root,settingsFile,version));
  const concurrent=readInstalled();
  verifyCorpus(concurrent??manifest,currentLibrary);
  if(concurrent)return result(concurrent);
  progress({phase:'installing'});
  const temporary=mkdtempSync(path.join(state,'.install-'));
  try{
   for(const [name,bytes] of files){const file=path.join(temporary,name);mkdirSync(path.dirname(file),{recursive:true});writeFileSync(file,bytes,{flag:'wx'});}
   renameSync(temporary,destination);
  }finally{rmSync(temporary,{recursive:true,force:true});}
  return result(manifest);
 }finally{gate.close();}
}
