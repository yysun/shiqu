// 发行向量只从签入的原典和故事卡生成，临时建库与用户书库隔离。
import {link, mkdir, mkdtemp, rm} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readerBooks} from '../lib/reader-books.ts';
import {selectionSchema} from '../lib/reader-model.ts';
import {LocalBooks} from '../server/local-books.ts';
import {applicationStorySearch} from '../server/local-story-search.ts';
import {StoryCardEmbeddingStore} from '../server/story-card-embeddings.ts';
import {classicsEmbedding} from '../server/classics-paths.ts';

const root=fileURLToPath(new URL('..',import.meta.url));
if(process.argv.length!==3)throw Error('用法：node scripts/build-classics-vectors.mjs <新 SQLite 文件>');
const target=path.resolve(process.argv[2]);
await mkdir(path.dirname(target),{recursive:true});
const temporary=await mkdtemp(path.join(path.dirname(target),'.classics-vectors-'));
try{
 const directory=path.join(root,'data/library');
 const search=applicationStorySearch(root,temporary,()=>books,fetch,directory);
 const books=new LocalBooks(root,search,temporary,directory);
 const store=new StoryCardEmbeddingStore(temporary,fetch,undefined,180000);
 const settings=store.saveSettings({baseUrl:'http://127.0.0.1:11434',enabled:true,model:classicsEmbedding.name});
 const {identity}=await store.models(settings);
 if(identity?.digest!==classicsEmbedding.digest||identity.dimensions!==classicsEmbedding.dimensions)throw Error('发行用嵌入模型的摘要或维数不匹配。');
 for(const {id} of readerBooks){
  const book=await books.book(selectionSchema.parse({bookId:id,theme:'目录'}));
  const cards=await search.indexableCards(book);
  if(!cards.length)throw Error(`《${book.title}》无可核对的故事卡。`);
  const result=await store.build(book,cards,AbortSignal.timeout(40*60*1000),()=>{});
  console.log(`${id}\t${book.edition}\t${result.indexed}`);
 }
 const database=new DatabaseSync(store.file);
 try{
  const rows=database.prepare('SELECT DISTINCT identity FROM vectors').all();
  if(rows.length!==1||JSON.parse(rows[0].identity).digest!==identity.digest)throw Error('制备期间嵌入模型已变化。');
  database.exec('DROP TABLE settings; VACUUM');
 }finally{database.close();}
 await link(store.file,target);
}finally{await rm(temporary,{recursive:true,force:true});}
