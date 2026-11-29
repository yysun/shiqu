// 从仓库只读原典和已制备的公开向量构建同版 GitHub 发布资产。
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildClassicsPackage} from '../server/classics-package.ts';
import {classicsArchive,sourceClassics} from '../server/classics-paths.ts';

if(process.argv.length!==4)throw Error('用法：node scripts/build-classics-package.mjs <发行向量 SQLite> <输出目录>');
const root=fileURLToPath(new URL('..',import.meta.url));
const {version}=JSON.parse(await readFile(path.join(root,'package.json'),'utf8'));
const directory=path.resolve(process.argv[3]);
const archive=buildClassicsPackage(sourceClassics(root),path.resolve(process.argv[2]),version);
await mkdir(directory,{recursive:true});
await writeFile(path.join(directory,classicsArchive),archive,{flag:'wx'});
console.log(`${classicsArchive}\t${version}\t${archive.length}`);
