// 原典和预制向量各自构建，只有向量资源需要 Ollama 制备结果。
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildClassicsPackage,buildClassicsVectorsPackage} from '../server/classics-package.ts';
import {classicsAsset,sourceClassics} from '../server/classics-paths.ts';

const [resource,outputDirectory,vectors]=process.argv.slice(2);
if(!outputDirectory||resource!=='books'&&(resource!=='vectors'||!vectors)||resource==='books'&&vectors)throw Error('用法：node scripts/build-classics-package.mjs books <输出目录> 或 vectors <输出目录> <向量 SQLite>');
const root=fileURLToPath(new URL('..',import.meta.url)),directory=path.resolve(outputDirectory);
const {version}=JSON.parse(await readFile(path.join(root,'package.json'),'utf8'));
const archive=resource==='books'?buildClassicsPackage(sourceClassics(root),version):buildClassicsVectorsPackage(path.resolve(vectors),version);
const name=classicsAsset(resource);
await mkdir(directory,{recursive:true});
await writeFile(path.join(directory,name),archive,{flag:'wx'});
console.log(`${name}\t${version}\t${archive.length}`);
