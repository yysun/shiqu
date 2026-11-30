// 同版下载、原子安装、双进程回退与旧作品配置彼此隔离。
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cp,mkdir,mkdtemp,readFile,readdir,realpath,rename,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {zipSync} from 'fflate';
import {readerBooks} from '../lib/reader-books.ts';
import {buildClassicsVectorsPackage,inspectClassicsVectors,installClassicsVectors,classicsReleaseInfo,verifyClassicsVectorsArchive} from '../server/classics-package.ts';
import {classicsEmbedding,classicsInstallDirectory,classicsManifest,classicsResources,installedClassics,classicsVectors,classicsVectorsArchive,sourceClassics} from '../server/classics-paths.ts';
import {LocalBooks} from '../server/local-books.ts';
import {createApplication} from '../server/app.ts';
import {executeHeadless} from '../server/headless-cli.ts';
import {copyBookLibrary} from './fixtures/book-library.mjs';
import {startupFixture} from './fixtures/startup.mjs';

async function fixture(t){
 const root=await mkdtemp(path.join(tmpdir(),'shiqu-classics-test-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const version='1.2.3',edition='1'.repeat(64);
 const config=path.join(root,'用户 配置'),settingsFile=path.join(config,'desktop.sqlite');
 const worksDirectory=path.join(root,'works'),app=path.join(root,'runtime'),source=sourceClassics(app),sqlite=path.join(root,classicsVectors);
 for(const dir of [config,worksDirectory,app,...['originals','licenses','story-cards'].map(name=>path.join(source,name))])await mkdir(dir,{recursive:true});
 const books=readerBooks.map((book,i)=>({id:book.id,originalFile:`originals/${i}.txt`}));
 await writeFile(path.join(source,'catalog.json'),JSON.stringify({books}));
 await writeFile(path.join(source,'source-notices.md'),'公开测试原文');
 await writeFile(path.join(source,'licenses','notice.txt'),'license');
 const db=new DatabaseSync(sqlite);
 try{
  db.exec('CREATE TABLE vectors(book_id TEXT,edition TEXT,identity TEXT,dimensions INTEGER,vector BLOB);');
  const put=db.prepare('INSERT INTO vectors VALUES(?,?,?,?,?)'),identity=JSON.stringify({...classicsEmbedding,modifiedAt:'fixture'});
  const vector=Buffer.alloc(classicsEmbedding.dimensions*4);vector.writeFloatLE(1);
  for(const book of books){
   await writeFile(path.join(source,book.originalFile),'甲。');
   await writeFile(path.join(source,'story-cards',encodeURIComponent(book.id)+'.json'),JSON.stringify({edition,cards:[{title:'原文'}]}));
   put.run(book.id,edition,identity,classicsEmbedding.dimensions,vector);
  }
 }finally{db.close();}
 const archive=buildClassicsVectorsPackage(sqlite,source,version);
 await writeFile(path.join(app,'package.json'),JSON.stringify({version:'2.0.0',classicsVersion:version}));
 const works=path.join(worksDirectory,'marker');await writeFile(works,'保留');
 return {root,archive,source,sqlite,works,options:{version,settingsFile,worksDirectory,root:app}};
}

test('预制包验证绑定候选源文件，并拒绝身份和书目正确但内容损坏的向量',async t=>{
 const {source,archive,sqlite,options}=await fixture(t);
 assert.equal(verifyClassicsVectorsArchive(archive,source,options.version).vectors.books.length,26);
 assert.throws(()=>verifyClassicsVectorsArchive(archive,source,'1.2.4'),/版本.*不匹配/);
 await changeCards(source);
 assert.throws(()=>verifyClassicsVectorsArchive(archive,source,options.version),/不匹配/);
 const db=new DatabaseSync(sqlite);
 try{
  const update=db.prepare('UPDATE vectors SET vector=? WHERE book_id=?'),id=readerBooks[0].id;
  update.run(Buffer.alloc(classicsEmbedding.dimensions*4),id);
  assert.throws(()=>inspectClassicsVectors(sqlite),/全零/);
  const invalid=Buffer.alloc(classicsEmbedding.dimensions*4);invalid.writeFloatLE(NaN);
  update.run(invalid,id);
  assert.throws(()=>inspectClassicsVectors(sqlite),/非有限值/);
 }finally{db.close();}
});

function release(archive,digest=classicsEmbedding.digest){
 const sha=createHash('sha256').update(archive).digest('hex');
 return async (url,init)=>{
  if(url.endsWith('/api/tags'))return Response.json({models:[{name:classicsEmbedding.name,digest,modified_at:'fixture'}]});
  if(url.endsWith('/api/show'))return Response.json({capabilities:['embedding'],model_info:{'qwen3.embedding_length':classicsEmbedding.dimensions}});
  if(init?.method==='HEAD')return new Response(null,{headers:{'content-length':String(archive.length)}});
  return new Response(url.endsWith('SHA256SUMS.txt')?`${sha}  ${classicsVectorsArchive}\n`:archive);
 };
}
async function changeCards(source){
 const title=path.join(source,'story-cards',encodeURIComponent(readerBooks[0].id)+'.json');
 await writeFile(title,(await readFile(title,'utf8')).replace('原文','另一个来源'));
}

test('桌面与 CLI 指定同一向量版本和用户目录，检查模型和 ZIP 后安装',async t=>{
 const {archive,works,source,options}=await fixture(t),requests=[],fetcher=release(archive);
 t.mock.method(globalThis,'fetch',async (url,init)=>{
  requests.push([url,init?.method]);
  return fetcher(url,init);
 });
 assert.equal((await classicsReleaseInfo(options.version,options.settingsFile)).bytes,archive.length);
 const {home,env,locations}=await startupFixture(t);
 const result=await executeHeadless(options.root,['books','install-vectors','--data-dir',options.worksDirectory],{home,variables:env});
 assert.equal(result.version,options.version);
 assert.equal(result.books,26);
 assert.equal(installedClassics(locations.settings,options.version,'vectors'),result.directory);
 assert.equal(classicsResources(options.root,locations.settings).books,source);
 const downloadRequests=requests.filter(([url])=>url.startsWith('https://'));
 assert.equal(downloadRequests.length,3);
 assert.ok(downloadRequests.every(([url])=>url.startsWith('https://github.com/yysun/shiqu/releases/download/classics-v1.2.3/')));
 const before=requests.length;
 assert.deepEqual(await installClassicsVectors({...options,settingsFile:locations.settings}),result);
 assert.equal(requests.length,before);
 await assert.rejects(readFile(locations.settings),{code:'ENOENT'});
 assert.equal(await readFile(works,'utf8'),'保留');
});

test('阅读端与 CLI 先读用户同版原典，缺失时继续读取程序目录的旧原典',async t=>{
 const {options,source}=await fixture(t);
 const startup=await startupFixture(t);
 const {home,env,locations}=startup,root=path.join(startup.root,'runtime');
 await mkdir(root);
 for(const name of ['drizzle','docker'])await rename(path.join(startup.root,name),path.join(root,name));
 await writeFile(path.join(root,'package.json'),JSON.stringify({version:options.version}));
 const legacy=await copyBookLibrary(root,['zhuangzi']);
 const legacyCatalog=JSON.parse(await readFile(path.join(legacy,'catalog.json'),'utf8'));
 const legacyBook=legacyCatalog.books.find(book=>book.id==='zhuangzi');
 const catalogFile=path.join(source,'catalog.json'),catalog=JSON.parse(await readFile(catalogFile,'utf8'));
 const installedTitle='用户目录版《庄子》';
 catalog.books=catalog.books.map(book=>book.id==='zhuangzi'?{...legacyBook,title:installedTitle}:book);
 await writeFile(catalogFile,JSON.stringify(catalog));
 const original=path.join(source,legacyBook.originalFile);
 await mkdir(path.dirname(original),{recursive:true});
 await cp(path.join(legacy,legacyBook.originalFile),original,{recursive:true});
 const dataDirectory=locations.library,settingsFile=locations.settings;
 async function expectBook(title){
  const cli=await executeHeadless(root,['books','contents','zhuangzi','--query','庖丁'],{home,variables:env});
  assert.equal(cli.title,title);
  assert.ok(cli.entries.length>0);
  const reader=createApplication({root,dataDirectory,classicsSettings:settingsFile,variables:{SHIQU_AI_PROVIDER:'readonly'}});
  try{
   const response=await reader.handle(new Request('http://localhost/api/reader/books/zhuangzi/contents?q='+encodeURIComponent('庖丁')));
   assert.equal(response.status,200);
   assert.deepEqual(await response.json(),cli);
  }finally{await reader.close();}
 }
 await expectBook(legacyBook.title);
 const installed=classicsInstallDirectory(settingsFile,options.version);
 await mkdir(path.dirname(installed),{recursive:true});
 await cp(source,installed,{recursive:true});
 await writeFile(path.join(installed,classicsManifest),JSON.stringify({resource:'books',version:options.version}));
 await expectBook(installedTitle);
 await writeFile(path.join(root,'package.json'),JSON.stringify({version:'1.2.4',classicsVersion:options.version}));
 await expectBook(installedTitle);
 await rename(path.join(installed,'catalog.json'),path.join(installed,'暂存书目.json'));
 await expectBook(legacyBook.title);
 await rename(installed,path.join(path.dirname(installed),'暂存测试原典'));
 await expectBook(legacyBook.title);
});

test('各版本独立，验证失败和目录冲突保留已有资源，并发安装只生成一个完整目录',async t=>{
 const {root,source,archive,sqlite,options}=await fixture(t),fetcher=release(archive);
 const install=installClassicsVectors;
 const receipts=await Promise.all([install({...options,fetcher}),install({...options,fetcher})]);
 assert.equal(receipts[0].directory,receipts[1].directory);
 const nextVersion='1.2.4',next={...options,version:nextVersion};
 const missing=async (url,init)=>url.startsWith('https:')?new Response(null,{status:404}):fetcher(url,init);
 await assert.rejects(classicsReleaseInfo(nextVersion,options.settingsFile,missing),/暂未开放下载/);
 await assert.rejects(install({...next,fetcher:missing}),/暂未开放下载/);
 const destination=classicsInstallDirectory(options.settingsFile,'2.0.0','vectors');
 await mkdir(destination);await writeFile(path.join(destination,'note.txt'),'保留');
 await assert.rejects(install({...options,version:'2.0.0',fetcher}),/不受支持/);
 assert.deepEqual(await readdir(destination),['note.txt']);
 await assert.rejects(install({...next,fetcher}),/不匹配/);
 await assert.rejects(install({...next,fetcher:async (url,init)=>url.startsWith('https:')?new Response(url.endsWith('.txt')?`${'0'.repeat(64)}  ${classicsVectorsArchive}\n`:'invalid'):fetcher(url,init)}),/SHA-256/);
 for(const entry of [{'../../escape':Uint8Array.of(1)},{[classicsVectors]:[Uint8Array.of(1),{attrs:0xa0000000,os:3}]}]){
  await assert.rejects(install({...next,fetcher:release(zipSync(entry))}),/不安全|不受支持/);
 }
 const interrupted=async (url,init)=>url.endsWith(classicsVectorsArchive)
  ?new Response(new ReadableStream({start(stream){stream.error(Error('下载中断'));}}))
  :fetcher(url,init);
 await assert.rejects(install({...next,fetcher:interrupted}),/下载中断/);
 assert.equal(installedClassics(options.settingsFile,nextVersion,'vectors'),undefined);
 const newer=await install({...next,fetcher:release(buildClassicsVectorsPackage(sqlite,source,nextVersion))});
 assert.notEqual(newer.directory,receipts[0].directory);
 assert.equal(installedClassics(options.settingsFile,nextVersion,'vectors'),newer.directory);
 assert.equal(installedClassics(options.settingsFile,options.version,'vectors'),receipts[0].directory);
 await assert.rejects(readFile(path.join(root,'escape')),{code:'ENOENT'});
});

test('向量安装校验有效书库与模型，重启时按当前实际书库启用或停用',async t=>{
 const {root,source,archive,options}=await fixture(t);
 const selected=()=>classicsResources(options.root,options.settingsFile);
 await assert.rejects(installClassicsVectors({...options,fetcher:async()=>{throw Error('连接被拒绝');}}),/Ollama/);
 await assert.rejects(installClassicsVectors({...options,fetcher:release(archive,'f'.repeat(64))}),/Ollama/);
 await assert.rejects(installClassicsVectors({...options,root:path.join(root,'不存在'),fetcher:()=>assert.fail('缺失原典时无需访问模型或下载')}),/无法读取原典/);
 const userBooks=classicsInstallDirectory(options.settingsFile,options.version);
 await mkdir(path.dirname(userBooks),{recursive:true});
 await cp(source,userBooks,{recursive:true});
 await writeFile(path.join(userBooks,classicsManifest),JSON.stringify({resource:'books',version:options.version}));
 const installed=await installClassicsVectors({...options,fetcher:release(archive)});
 const actualBooks=await realpath(userBooks);
 const expected=path.join(installed.directory,classicsVectors),previous=path.join(path.dirname(userBooks),'暂存');
 assert.deepEqual(selected(),{books:actualBooks,vectors:expected});
 await changeCards(userBooks);
 assert.deepEqual(selected(),{books:actualBooks,vectors:undefined});
 await assert.rejects(installClassicsVectors({...options,fetcher:()=>assert.fail('错版原典时不重复下载')}),/不匹配/);
 await rename(userBooks,previous);
 assert.deepEqual(selected(),{books:source,vectors:expected});
 await rename(previous,userBooks);
 assert.deepEqual(selected(),{books:actualBooks,vectors:undefined});
 await assert.rejects(readFile(path.join(installed.directory,'catalog.json')),{code:'ENOENT'});
});
