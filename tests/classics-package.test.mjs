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
import {buildClassicsPackage,installClassics,classicsReleaseInfo} from '../server/classics-package.ts';
import {installedClassics,classicsVectors} from '../server/classics-paths.ts';
import {LocalBooks} from '../server/local-books.ts';

async function fixture(t){
 const root=await mkdtemp(path.join(tmpdir(),'shiqu-classics-test-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const source=path.join(root,'source'),version='1.2.3',edition='1'.repeat(64);
 const config=path.join(root,'config'),settingsFile=path.join(config,'desktop.sqlite');
 const worksDirectory=path.join(root,'works'),app=path.join(root,'runtime');
 for(const dir of [config,worksDirectory,app,...['originals','licenses','story-cards'].map(name=>path.join(source,name))])await mkdir(dir,{recursive:true});
 const books=readerBooks.map((book,i)=>({id:book.id,originalFile:`originals/${i}.txt`}));
 await writeFile(path.join(source,'catalog.json'),JSON.stringify({books}));
 await writeFile(path.join(source,'source-notices.md'),'公开测试原文');
 await writeFile(path.join(source,'licenses','notice.txt'),'license');
 const db=new DatabaseSync(path.join(source,classicsVectors));
 try{
  db.exec('CREATE TABLE vectors(book_id TEXT,edition TEXT,identity TEXT);');
  const put=db.prepare('INSERT INTO vectors VALUES(?,?,?)'),identity=JSON.stringify({name:'model',digest:'a'.repeat(64),dimensions:8,encoding:'story-card-title-summary-v1'});
  for(const book of books){
   await writeFile(path.join(source,book.originalFile),'甲。');
   await writeFile(path.join(source,'story-cards',encodeURIComponent(book.id)+'.json'),JSON.stringify({edition}));
   put.run(book.id,edition,identity);
  }
 }finally{db.close();}
 const zip=path.join(root,'classics.zip');
 const archive=buildClassicsPackage(source,path.join(source,classicsVectors),version);
 await writeFile(zip,archive);
 const works=path.join(worksDirectory,'marker');await writeFile(works,'保留');
 return {root,archive,zip,works,options:{version,settingsFile,worksDirectory,root:app,target:path.join(root,'原典 目录')}};
}

test('同版下载并安装，读取资源与位置而不创建或改变作品设置',async t=>{
 const {archive,works,options,zip}=await fixture(t),requests=[];
 const digest=createHash('sha256').update(archive).digest('hex');
 const fetcher=async(url,init)=>{
  requests.push([url,init.method]);
  if(init.method==='HEAD')return new Response(null,{headers:{'content-length':String(archive.length)}});
  return new Response(url.endsWith('SHA256SUMS.txt')?`${digest}  shiqu-classics.zip\n`:archive);
 };
 assert.deepEqual(new LocalBooks(options.root,undefined,undefined,path.join(options.root,'data/library')).availableBooks(),[]);
 assert.equal((await classicsReleaseInfo(options.version,options.settingsFile,fetcher)).bytes,archive.length);
 const result=await installClassics({...options,fetcher});
 assert.ok(requests.every(([url])=>url.startsWith('https://github.com/yysun/shiqu/releases/download/v1.2.3/')));
 assert.equal(result.books,26);
 assert.equal(installedClassics(options.settingsFile),result.directory);
 assert.equal(new LocalBooks(options.root,undefined,undefined,result.directory).availableBooks().length,26);
 assert.deepEqual(await installClassics({...options,zip}),result);
 assert.deepEqual(await installClassics({...options,existing:true}),result);
 await assert.rejects(readFile(options.settingsFile),{code:'ENOENT'});
 assert.equal(await readFile(works,'utf8'),'保留');
});

test('验证失败和目标冲突保留原位置，并发重放只确认完整的资源',async t=>{
 const {root,zip,options}=await fixture(t);
 const receipts=await Promise.all([installClassics({...options,zip}),installClassics({...options,zip})]);
 assert.equal(receipts[0].directory,receipts[1].directory);
 const destination=path.join(root,'unrelated');await mkdir(destination);await writeFile(path.join(destination,'note.txt'),'保留');
 await assert.rejects(installClassics({...options,target:destination,zip}));
 assert.deepEqual(await readdir(destination),['note.txt']);
 await assert.rejects(installClassics({...options,version:'9.0.0',zip}),/不匹配/);
 await assert.rejects(installClassics({...options,fetcher:async url=>new Response(url.endsWith('.txt')?`${'0'.repeat(64)}  shiqu-classics.zip\n`:'invalid')}),/SHA-256/);
 for(const [filename,entry] of [['unsafe.zip',{'originals/../../escape':Uint8Array.of(1)}],['symlink.zip',{'originals/target':[Uint8Array.of(1),{attrs:0xa0000000,os:3}]}]]){
  const bad=path.join(root,filename);await writeFile(bad,zipSync(entry));
  await assert.rejects(installClassics({...options,zip:bad}),/不安全|不受支持/);
 }
 assert.equal(installedClassics(options.settingsFile),receipts[0].directory);
 await assert.rejects(readFile(path.join(root,'escape')),{code:'ENOENT'});
});
