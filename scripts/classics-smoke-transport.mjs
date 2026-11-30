// 仅供候选烟测使用。向量下载读取本次校验的发行文件，应用仍执行正式校验和安装。
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {Readable} from 'node:stream';

const file=process.env.SHIQU_SMOKE_CLASSICS_VECTORS,version=process.env.SHIQU_SMOKE_CLASSICS_VERSION;
if(!file||!/^\d+\.\d+\.\d+$/.test(version||''))throw Error('缺少候选向量或发行版本。');
const base=`https://github.com/yysun/shiqu/releases/download/classics-v${version}/`;
const name='shiqu-classics-vectors.zip';
const fetch=globalThis.fetch;
globalThis.fetch=async(input,init)=>{
 const url=String(input),method=init?.method??'GET';
 if(url===base+'SHA256SUMS.txt'&&method==='GET'){
  const hash=createHash('sha256');
  for await(const chunk of createReadStream(file))hash.update(chunk);
  return new Response(`${hash.digest('hex')}  ${name}\n`);
 }
 const asset=url===base+name?file:undefined;
 if(asset&&(method==='HEAD'||method==='GET')){
  const source=method==='GET'?Readable.toWeb(createReadStream(asset,{signal:init?.signal})):null;
  return new Response(source,{headers:{'content-length':String((await stat(asset)).size)}});
 }
 return fetch(input,init);
};
