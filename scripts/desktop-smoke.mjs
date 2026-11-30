// 用隔离用户目录验证搬迁运行时，避免启动技能集成写入真实用户目录。
import assert from 'node:assert/strict';
import {cp,lstat,mkdir,mkdtemp,readFile,readdir,realpath,rm} from 'node:fs/promises';
import {spawn,spawnSync} from 'node:child_process';
import {createInterface} from 'node:readline';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {createHash} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {desktopLibraryPaths} from '../server/library-directory.ts';
import {classicsInstallDirectory} from '../server/classics-paths.ts';

assert.equal(process.versions.node.split('.')[0],'24','Run smoke checks using Node 24');
const args=process.argv.slice(2).filter(value=>value!=='--');
const source=path.resolve(args.find(value=>!value.startsWith('--'))||'desktop/resources/runtime');
const archive=args.find(value=>value.startsWith('--classics='))?.slice('--classics='.length);
const vectors=args.find(value=>value.startsWith('--vectors='))?.slice('--vectors='.length);
assert.ok(!vectors||archive,'--vectors requires --classics and a local Ollama/Qwen installation.');
const temporary=await mkdtemp(path.join(os.tmpdir(),'shiqu relocated desktop ')),root=path.join(temporary,'runtime');
const home=path.join(temporary,'用户 目录');
const env={PATH:'/shiqu-no-system-node',HOME:home,USERPROFILE:home,APPDATA:path.join(home,'roaming'),LOCALAPPDATA:path.join(home,'local'),SYSTEMROOT:process.env.SYSTEMROOT||''};
const entry=path.join(root,'dist/server/desktop.js');
let child,binary=process.execPath;
const request=(url,options={})=>fetch(url,{signal:AbortSignal.timeout(5000),...options});
async function port(){const server=createServer();server.listen(0,'127.0.0.1');await once(server,'listening');const value=server.address().port;await new Promise(resolve=>server.close(resolve));return value;}
async function inspect(directory){for(const name of await readdir(directory)){const file=path.join(directory,name),info=await lstat(file);assert.ok(!info.isSymbolicLink(),'Payload must not depend on checkout symlinks');assert.ok(!['.env','.data','shiqu.sqlite','settings.json','desktop.sqlite','desktop.sqlite-journal','desktop.sqlite-wal','desktop.sqlite-shm'].includes(name),'Unexpected private file: '+name);if(info.isDirectory())await inspect(file);else assert.ok(!['node','node.exe','pnpm','pnpm.exe'].includes(name),'Unexpected bundled runtime: '+name);}}
async function start(settings){
 child=spawn(binary,['--no-warnings',entry],{cwd:root,env,stdio:['pipe','pipe','pipe']});
 child.stderr.resume();const lines=createInterface({input:child.stdout});
 const timeout=setTimeout(()=>child.kill('SIGTERM'),15000);
 child.stdin.write(JSON.stringify({action:'start',settings,key:''})+'\n');
 try{
  // 启动协议先发送升级和启动进度；只在就绪或失败后结束等待。
  for await(const line of lines){
   const status=JSON.parse(line);
   if(status.error||status.state==='failed')throw Error(status.error||'Packaged runtime failed to start');
   if(status.running===true)return status;
  }
  throw Error('Packaged runtime exited before readiness');
 }finally{clearTimeout(timeout);}
}
async function stop(){if(child&&child.exitCode===null){const exited=once(child,'exit');child.stdin.end();const timer=setTimeout(()=>child.kill('SIGKILL'),10000);try{await exited;}finally{clearTimeout(timer);}}}

// 用正式桌面的私有子进程协议，验证实际包可安装到含中文及空格的隔离目录。
function classics(operation,fields={}){
 const request={operation,settingsFile:desktopLibraryPaths({home,variables:env}).settings,...fields};
 const runtime=[...(operation==='install'||operation==='info'?['--import',new URL('./classics-smoke-transport.mjs',import.meta.url).href]:[]),entry,'--classics'];
 const result=spawnSync(binary,['--no-warnings',...runtime],{cwd:root,env,input:JSON.stringify(request)+'\n',encoding:'utf8',timeout:90000});
 assert.equal(result.status,0,result.error?.message||result.stderr);
 const replies=result.stdout.trim().split('\n').map(line=>JSON.parse(line));
 assert.ok(replies.at(-1).result,replies.at(-1).error);
 return replies.at(-1).result;
}

try{
 await mkdir(home);
 await inspect(source);await cp(source,root,{recursive:true});
 const payload=JSON.parse(await readFile(path.join(root,'payload.json'),'utf8'));assert.equal(payload.nodeBundled,true,'Desktop must bundle Node');
 const nativeDirectory=path.join(path.dirname(source),'node');
 {
  await cp(nativeDirectory,path.join(temporary,'node'),{recursive:true});
  const manifest=JSON.parse(await readFile(path.join(temporary,'node/manifest.json'),'utf8'));
  assert.equal(manifest.version,'24.22.1');assert.equal(manifest.platform,process.platform);assert.equal(manifest.arch,process.arch);
  assert.equal(manifest.binary,process.platform==='win32'?'node.exe':'node');
  binary=path.join(temporary,'node',manifest.binary);
  assert.equal(createHash('sha256').update(await readFile(binary)).digest('hex'),manifest.sha256);
  assert.equal(createHash('sha256').update(await readFile(path.join(temporary,'node/LICENSE'))).digest('hex'),manifest.licenseSha256);
 }
 await assert.rejects(lstat(path.join(root,'data/library')),{code:'ENOENT'});
 const settings={nodePath:'/shiqu-system-node-must-not-be-used',dataDirectory:path.join(temporary,'library'),port:await port(),internetEnabled:false,cloudflaredPath:'',provider:'gemini',textModel:'gemini-3.8-flash',imageModel:'gemini-nano-banana-2.1',codexPath:'',codexModel:'',codexHome:''};
 const first=await start(settings),origin=new URL(first.url).origin;
 assert.equal(first.url,origin);assert.equal(first.publicUrl,'');
 const headers={};
 const page=await request(origin);assert.equal(page.status,200);assert.ok(page.headers.get('content-type')?.startsWith('text/html'));await page.body?.cancel();
 assert.equal((await request(origin+'/api/reader/sessions')).status,200);
 const catalog=await request(origin+'/api/reader/books/catalog');
 assert.equal(catalog.status,200);
 assert.deepEqual((await catalog.json()).books,[]);
 assert.deepEqual(await (await request(origin+'/api/reader/sessions',{headers})).json(),[],'Fresh libraries must contain no stories');
 assert.equal((await request(origin+'/desktop/settings',{headers})).status,404);
 const provider=await (await request(origin+'/api/reader/status',{headers})).json();assert.equal(provider.configured,false);
 let lanAccessible=false;
 for(const link of first.phoneUrls){
  try{assert.equal(link,new URL(link).origin);const response=await request(link+'/api/reader/sessions',{signal:AbortSignal.timeout(3000)});if(response.ok){lanAccessible=true;break;}}catch{/* Another interface may be a VPN or unavailable to this host. */}
 }
 if(first.phoneUrls.length)assert.ok(lanAccessible,'At least one advertised LAN address must be accessible from the host');
 await stop();await assert.rejects(request(origin+'/api/reader/sessions'));
 let installedBooks=0;
 if(archive){
  const status=classics('status');
  assert.equal(status.directory,null);
  env.SHIQU_SMOKE_CLASSICS_VERSION=status.version;
  env.SHIQU_SMOKE_CLASSICS_ARCHIVE=path.resolve(archive);
  assert.equal(classics('info').bytes,(await lstat(archive)).size);
  const result=classics('install',{worksDirectory:settings.dataDirectory});
  installedBooks=result.books;
  assert.equal(installedBooks,26);
  const expected=classicsInstallDirectory(desktopLibraryPaths({home,variables:env}).settings,status.version);
  assert.equal(result.directory,await realpath(expected));
  assert.equal(classics('status').directory,result.directory);
  if(vectors){
   env.SHIQU_SMOKE_CLASSICS_VECTORS=path.resolve(vectors);
   assert.equal(classics('status',{resource:'vectors'}).directory,null);
   assert.equal(classics('info',{resource:'vectors'}).bytes,(await lstat(vectors)).size);
   const result=classics('install',{resource:'vectors',worksDirectory:settings.dataDirectory});
   const expected=classicsInstallDirectory(desktopLibraryPaths({home,variables:env}).settings,status.version,'vectors');
   assert.equal(result.directory,await realpath(expected));
   assert.equal(classics('status',{resource:'vectors'}).directory,result.directory);
  }
 }
 const second=await start(settings);assert.equal(second.url,origin);assert.equal((await request(origin+'/api/reader/sessions')).status,200);
 assert.deepEqual(await (await request(origin+'/api/reader/sessions')).json(),[]);
 const books=await (await request(origin+'/api/reader/books/catalog')).json();
 assert.equal(books.books.length,installedBooks);
 if(archive){
  const response=await request(origin+'/api/reader/books/zhuangzi/search?mode=story&q='+encodeURIComponent('庖丁为文惠君解牛'));
  assert.equal(response.status,200);
  const {results}=await response.json();
  const selected=results.find(result=>result.title==='庖丁为文惠君解牛');
  assert.ok(selected);
  const original=await request(origin+'/api/reader/books/zhuangzi/source?source='+encodeURIComponent(JSON.stringify(selected.source)));
  assert.equal(original.status,200);
  assert.match((await original.json()).text,/庖丁/);
 }
 await stop();
 console.log(JSON.stringify({edition:payload.edition,node:process.version,relocated:true,nodeBundled:true,systemNodeOnPath:false,bundledBooks:0,installedBooks,emptyLibrary:true,directAccess:true,lanAccessible,restart:true,shutdown:true,paidCalls:0}));
}finally{await stop();await rm(temporary,{recursive:true,force:true});}
