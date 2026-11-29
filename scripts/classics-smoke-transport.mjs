// 仅供候选烟测使用。两个公开下载 URL 读取本次构建的发布文件，应用仍执行正式校验和安装。
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {Readable} from 'node:stream';

const file=process.env.SHIQU_SMOKE_CLASSICS_ARCHIVE,version=process.env.SHIQU_SMOKE_CLASSICS_VERSION;
if(!file||!/^\d+\.\d+\.\d+$/.test(version||''))throw Error('缺少候选原典或发行版本。');
const base=`https://github.com/yysun/shiqu/releases/download/v${version}/`;
const fetch=globalThis.fetch;
globalThis.fetch=async(input,init)=>{
 const url=String(input),method=init?.method??'GET';
 if(url===base+'SHA256SUMS.txt'&&method==='GET'){
  const hash=createHash('sha256');
  for await(const chunk of createReadStream(file))hash.update(chunk);
  return new Response(`${hash.digest('hex')}  shiqu-classics.zip\n`);
 }
 if(url===base+'shiqu-classics.zip'&&(method==='HEAD'||method==='GET')){
  const source=method==='GET'?Readable.toWeb(createReadStream(file,{signal:init?.signal})):null;
  return new Response(source,{headers:{'content-length':String((await stat(file)).size)}});
 }
 return fetch(input,init);
};
