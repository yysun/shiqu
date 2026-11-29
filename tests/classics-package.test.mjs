// 同版下载、原子安装、双进程回退与旧作品配置彼此隔离。
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {zipSync} from 'fflate';
import {readerBooks} from '../lib/reader-books.ts';
import {buildClassicsPackage,buildClassicsVectorsPackage,installClassics,classicsReleaseInfo} from '../server/classics-package.ts';
import {classicsAsset,classicsEmbedding,classicsInstallDirectory,installedClassics,classicsVectors} from '../server/classics-paths.ts';
import {LocalBooks} from '../server/local-books.ts';

async function fixture(t){
 const root=await mkdtemp(path.join(tmpdir(),'shiqu-classics-test-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const source=path.join(root,'source'),version='1.2.3',edition='1'.repeat(64);
 const config=path.join(root,'用户 配置'),settingsFile=path.join(config,'desktop.sqlite');
 const worksDirectory=path.join(root,'works'),app=path.join(root,'runtime');
 for(const dir of [config,worksDirectory,app,...['originals','licenses','story-cards'].map(name=>path.join(source,name))])await mkdir(dir,{recursive:true});
 const books=readerBooks.map((book,i)=>({id:book.id,originalFile:`originals/${i}.txt`}));
 await writeFile(path.join(source,'catalog.json'),JSON.stringify({books}));
 await writeFile(path.join(source,'source-notices.md'),'公开测试原文');
 await writeFile(path.join(source,'licenses','notice.txt'),'license');
 const db=new DatabaseSync(path.join(source,classicsVectors));
 try{
  db.exec('CREATE TABLE vectors(book_id TEXT,edition TEXT,identity TEXT);');
  const put=db.prepare('INSERT INTO vectors VALUES(?,?,?)'),identity=JSON.stringify({...classicsEmbedding,modifiedAt:'fixture'});
  for(const book of books){
   await writeFile(path.join(source,book.originalFile),'甲。');
   await writeFile(path.join(source,'story-cards',encodeURIComponent(book.id)+'.json'),JSON.stringify({edition,cards:[{title:'原文'}]}));
   put.run(book.id,edition,identity);
  }
 }finally{db.close();}
 const archive=buildClassicsPackage(source,version);
 const works=path.join(worksDirectory,'marker');await writeFile(works,'保留');
 return {root,archive,source,works,options:{version,settingsFile,worksDirectory,root:app}};
}

function release(archive,resource='books'){
 const digest=createHash('sha256').update(archive).digest('hex');
 return url=>new Response(url.endsWith('SHA256SUMS.txt')?`${digest}  ${classicsAsset(resource)}\n`:archive);
}

test('同版下载并安装，读取资源与位置而不创建或改变作品设置',async t=>{
 const {archive,works,options}=await fixture(t),requests=[];
 const fetcher=async(url,init)=>{
  requests.push([url,init.method]);
  if(init.method==='HEAD')return new Response(null,{headers:{'content-length':String(archive.length)}});
  return release(archive)(url);
 };
 assert.deepEqual(new LocalBooks(options.root,undefined,undefined,path.join(options.root,'data/library')).availableBooks(),[]);
 assert.equal((await classicsReleaseInfo(options.version,options.settingsFile,fetcher)).bytes,archive.length);
 const result=await installClassics({...options,fetcher});
 assert.ok(requests.every(([url])=>url.startsWith('https://github.com/yysun/shiqu/releases/download/v1.2.3/')));
 assert.equal(result.books,26);
 assert.equal(installedClassics(options.settingsFile,options.version),result.directory);
 assert.equal(new LocalBooks(options.root,undefined,undefined,result.directory).availableBooks().length,26);
 assert.deepEqual(await installClassics({...options,fetcher:()=>assert.fail('同版已安装，不需要重新下载')}),result);
 await assert.rejects(readFile(options.settingsFile),{code:'ENOENT'});
 assert.equal(await readFile(works,'utf8'),'保留');
});

test('各版本独立，验证失败和目录冲突保留已有资源，并发安装只生成一个完整目录',async t=>{
 const {root,source,archive,options}=await fixture(t),fetcher=release(archive);
 const receipts=await Promise.all([installClassics({...options,fetcher}),installClassics({...options,fetcher})]);
 assert.equal(receipts[0].directory,receipts[1].directory);
 const nextVersion='1.2.4',next={...options,version:nextVersion};
 const destination=classicsInstallDirectory(options.settingsFile,'2.0.0');
 await mkdir(destination);await writeFile(path.join(destination,'note.txt'),'保留');
 await assert.rejects(installClassics({...options,version:'2.0.0',fetcher}),/不受支持/);
 assert.deepEqual(await readdir(destination),['note.txt']);
 await assert.rejects(installClassics({...next,fetcher}),/不匹配/);
 await assert.rejects(installClassics({...next,fetcher:async url=>new Response(url.endsWith('.txt')?`${'0'.repeat(64)}  shiqu-classics.zip\n`:'invalid')}),/SHA-256/);
 for(const entry of [{'originals/../../escape':Uint8Array.of(1)},{'originals/target':[Uint8Array.of(1),{attrs:0xa0000000,os:3}]}]){
  await assert.rejects(installClassics({...next,fetcher:release(zipSync(entry))}),/不安全|不受支持/);
 }
 const interrupted=async url=>url.endsWith('.txt')?fetcher(url):new Response(new ReadableStream({start(stream){stream.error(Error('下载中断'));}}));
 await assert.rejects(installClassics({...next,fetcher:interrupted}),/下载中断/);
 assert.equal(installedClassics(options.settingsFile,nextVersion),undefined);
 const newer=await installClassics({...next,fetcher:release(buildClassicsPackage(source,nextVersion))});
 assert.notEqual(newer.directory,receipts[0].directory);
 assert.equal(installedClassics(options.settingsFile,nextVersion),newer.directory);
 assert.equal(installedClassics(options.settingsFile,options.version),receipts[0].directory);
 await assert.rejects(readFile(path.join(root,'escape')),{code:'ENOENT'});
});

test('单独安装向量先要求原典与正确的本机 Qwen，原典下载不访问模型',async t=>{
 const {source,archive,options}=await fixture(t),books=await installClassics({...options,fetcher:release(archive)});
 const vectors={...options,resource:'vectors'};
 await assert.rejects(readFile(path.join(books.directory,classicsVectors)),{code:'ENOENT'});
 assert.equal(installedClassics(options.settingsFile,options.version,'vectors'),undefined);
 await assert.rejects(installClassics({...vectors,fetcher:async()=>{throw Error('连接被拒绝');}}),/Ollama/);
 const vectorArchive=buildClassicsVectorsPackage(path.join(source,classicsVectors),source,options.version);
 const fetcher=async url=>{
  if(url.endsWith('/api/tags'))return Response.json({models:[{name:classicsEmbedding.name,digest:classicsEmbedding.digest,modified_at:'fixture'}]});
  if(url.endsWith('/api/show'))return Response.json({capabilities:['embedding'],model_info:{'qwen3.embedding_length':classicsEmbedding.dimensions}});
  return release(vectorArchive,'vectors')(url);
 };
 const title=path.join(source,'story-cards',encodeURIComponent(readerBooks[0].id)+'.json'),old=await readFile(title,'utf8');
 await writeFile(title,old.replace('原文','另一个来源'));
 const unrelated=buildClassicsVectorsPackage(path.join(source,classicsVectors),source,options.version);
 await assert.rejects(installClassics({...vectors,fetcher:async url=>String(url).startsWith('http:')?fetcher(url):release(unrelated,'vectors')(url)}),/不匹配/);
 assert.equal(installedClassics(options.settingsFile,options.version,'vectors'),undefined);
 assert.equal(installedClassics(options.settingsFile,options.version),books.directory);
 const installed=await installClassics({...vectors,fetcher});
 assert.notEqual(installed.directory,books.directory);
 assert.equal(installedClassics(options.settingsFile,options.version,'vectors'),installed.directory);
 assert.equal(installedClassics(options.settingsFile,options.version),books.directory);
 await assert.rejects(readFile(path.join(installed.directory,'catalog.json')),{code:'ENOENT'});
});
