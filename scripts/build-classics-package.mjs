// 原典和预制向量各自构建，只有向量资源需要 Ollama 制备结果。
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildClassicsPackage,buildClassicsVectorsPackage} from '../server/classics-package.ts';
import {classicsAsset,sourceClassics} from '../server/classics-paths.ts';
import {readerBooks} from '../lib/reader-books.ts';
import {selectionSchema} from '../lib/reader-model.ts';
import {LocalBooks} from '../server/local-books.ts';
import {applicationStorySearch} from '../server/local-story-search.ts';
import {storyCardVectorHash} from '../server/story-card-embeddings.ts';

const [resource,outputDirectory,vectors]=process.argv.slice(2);
if(!outputDirectory||resource!=='books'&&(resource!=='vectors'||!vectors)||resource==='books'&&vectors)throw Error('用法：node scripts/build-classics-package.mjs books <输出目录> 或 vectors <输出目录> <向量 SQLite>');
const root=fileURLToPath(new URL('..',import.meta.url)),directory=path.resolve(outputDirectory);
const {version}=JSON.parse(await readFile(path.join(root,'package.json'),'utf8'));
if(resource==='vectors'){
 const temporary=await mkdtemp(path.join(tmpdir(),'shiqu-verify-vector-corpus-'));
 try{
  const local=sourceClassics(root),search=applicationStorySearch(root,temporary,()=>books,fetch,local);
  const books=new LocalBooks(root,search,temporary,local);
  const db=new DatabaseSync(path.resolve(vectors),{readOnly:true});
  try{
   const rows=db.prepare('SELECT card_key,card_hash FROM vectors WHERE book_id=? AND edition=?');
   for(const {id} of readerBooks){
    const book=await books.book(selectionSchema.parse({bookId:id,theme:'目录'}));
    const cards=await search.indexableCards(book);
    const actual=new Map(rows.all(id,book.edition).map(row=>[row.card_key,row.card_hash]));
    if(cards.length!==actual.size||cards.some(card=>actual.get(card.id)!==storyCardVectorHash(book.edition,card)))throw Error('向量未覆盖同版故事卡：'+id);
   }
  }finally{db.close();}
 }finally{await rm(temporary,{recursive:true,force:true});}
}
const archive=resource==='books'?buildClassicsPackage(sourceClassics(root),version):buildClassicsVectorsPackage(path.resolve(vectors),sourceClassics(root),version);
const name=classicsAsset(resource);
await mkdir(directory,{recursive:true});
await writeFile(path.join(directory,name),archive,{flag:'wx'});
console.log(`${name}\t${version}\t${archive.length}`);
