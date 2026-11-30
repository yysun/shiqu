// 本机制备和离线校验共用发行书库契约，全部数据来自签入的语料和独立的向量文件。
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildClassicsVectorsPackage,inspectClassicsVectors,verifyClassicsVectorsArchive} from '../server/classics-package.ts';
import {classicsReleaseReceipt,classicsResourceVersion,classicsVectors,classicsVectorsArchive,sourceClassics,stableClassicsVersion} from '../server/classics-paths.ts';
import {readerBooks} from '../lib/reader-books.ts';
import {selectionSchema} from '../lib/reader-model.ts';
import {localSourceKey} from '../lib/reader-source-key.ts';
import {LocalBooks} from '../server/local-books.ts';
import {applicationStorySearch} from '../server/local-story-search.ts';
import {storyCardVectorHash} from '../server/story-card-embeddings.ts';

const root=fileURLToPath(new URL('..',import.meta.url));
const source=sourceClassics(root);
const receiptName=path.basename(classicsReleaseReceipt);
const version=classicsResourceVersion(root);
const [command,output,input,...extra]=process.argv.slice(2);
if(!output||extra.length||!['vectors','prepare','verify'].includes(command)||['vectors','prepare'].includes(command)&&!input){
 throw Error('用法：node scripts/build-classics-package.mjs vectors|prepare|verify <目录> [向量 SQLite 或校验用制备记录]');
}
if(!stableClassicsVersion(version))throw Error('预制向量需要有效的独立书库版本。');
const directory=path.resolve(output);
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const inputs=['data/library','package.json','server/classics-paths.ts'];
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');

async function verifyCoverage(vectors,temporary){
 const search=applicationStorySearch(root,temporary,()=>books,fetch,source);
 const books=new LocalBooks(root,search,temporary,source);
 const db=new DatabaseSync(vectors,{readOnly:true});
 try{
  const rows=db.prepare('SELECT card_key,card_hash,source_key FROM vectors WHERE book_id=? AND edition=?');
  for(const {id} of readerBooks){
   const book=await books.book(selectionSchema.parse({bookId:id,theme:'目录'}));
   const cards=await search.indexableCards(book);
   const actual=new Map(rows.all(id,book.edition).map(row=>[row.card_key,row]));
   if(!cards.length||cards.length!==actual.size||cards.some(card=>{
    const row=actual.get(card.id);
    return !row||row.card_hash!==storyCardVectorHash(book.edition,card)||row.source_key!==localSourceKey({...card.source,edition:book.edition});
   }))throw Error('向量数据未有效覆盖同版故事卡：'+id);
  }
 }finally{db.close();}
}

const temporary=await mkdtemp(path.join(tmpdir(),'shiqu-verify-vector-corpus-'));
try{
 if(command==='verify'){
  const receipt=JSON.parse(await readFile(input??path.join(root,classicsReleaseReceipt),'utf8'));
  if(typeof receipt.sourceCommit!=='string'||!/^[a-f0-9]{40}$/.test(receipt.sourceCommit)||receipt.version!==version)throw Error('制备记录的源码提交或书库版本无效。');
  try{
   git('merge-base','--is-ancestor',receipt.sourceCommit,'HEAD');
   git('diff','--quiet',receipt.sourceCommit,'HEAD','--','data/library');
   const sourceManifest=JSON.parse(git('show',receipt.sourceCommit+':package.json'));
   assert.equal(sourceManifest.classicsVersion??sourceManifest.version,version);
  }catch{throw Error('制备源码须在候选历史中，语料须一致，书库版本须匹配制备提交。');}
  const zip=await readFile(path.join(directory,classicsVectorsArchive)),digest=sha256(zip);
  assert.equal(receipt.sha256,digest,'向量 ZIP 的 SHA-256 必须匹配候选签入的制备记录。');
  const {vectors,vectorBytes}=verifyClassicsVectorsArchive(zip,source,version);
  assert.deepEqual(receipt,{sourceCommit:receipt.sourceCommit,version,corpus:vectors.corpus,model:vectors.model,sha256:digest},'制备记录与包内清单不一致。');
  const sqlite=path.join(temporary,classicsVectors);
  await writeFile(sqlite,vectorBytes,{flag:'wx'});
  const inspected=inspectClassicsVectors(sqlite);
  assert.deepEqual(inspected.books,vectors.books,'实际向量书目与包内清单不一致。');
  assert.deepEqual(inspected.model,vectors.model,'实际向量模型与包内清单不一致。');
  await verifyCoverage(sqlite,temporary);
  console.log(`已校验 ${version} 的预制向量包，语料 ${vectors.corpus}。`);
 }else if(command==='prepare'){
  if(git('status','--porcelain','--untracked-files=all','--',...inputs))throw Error('请先提交拟制备的语料、应用版本和嵌入模型配置。');
  const sourceCommit=git('rev-parse','HEAD'),sqlite=path.resolve(input);
  await verifyCoverage(sqlite,temporary);
  const zip=buildClassicsVectorsPackage(sqlite,source,version);
  const {vectors}=verifyClassicsVectorsArchive(zip,source,version);
  const receipt={sourceCommit,version,corpus:vectors.corpus,model:vectors.model,sha256:sha256(zip)};
  await mkdir(path.dirname(directory),{recursive:true});
  await mkdir(directory);
  try{
   await writeFile(path.join(directory,classicsVectorsArchive),zip,{flag:'wx'});
   await writeFile(path.join(directory,'SHA256SUMS.txt'),`${receipt.sha256}  ${classicsVectorsArchive}\n`,{flag:'wx'});
   await writeFile(path.join(directory,receiptName),JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
  }catch(error){await rm(directory,{recursive:true,force:true});throw error;}
  console.log(`已制备 ${version} 的预制向量包及 ${receiptName}，源码 ${sourceCommit}。`);
 }else{
  await verifyCoverage(path.resolve(input),temporary);
  const name=classicsVectorsArchive;
  const archive=buildClassicsVectorsPackage(path.resolve(input),source,version);
  await mkdir(directory,{recursive:true});
  await writeFile(path.join(directory,name),archive,{flag:'wx'});
  console.log(`${name}\t${version}\t${archive.length}`);
 }
}finally{await rm(temporary,{recursive:true,force:true});}
