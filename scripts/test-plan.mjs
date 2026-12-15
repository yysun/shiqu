// 已知测试输入按文件选测，生产变更按责任域取并集；未知影响保留回退范围，手动组只列出不自动执行。
// createRelatedPlan 为开发内循环运行快成本用例；标准与重型影响留给完整影响检查。
// 只有无条件冒烟每次都跑；其余测试按责任域、直接登记或覆盖关系选入。已知的源码与脚本都映射到责任域，未知文件才回退基础检查。
import {loadMetadata,groups,supported} from './test-metadata.mjs';
const fallbackGroups=['safety','startup','tooling'];
export function fullScope(reason='explicit full qualification'){
 return {code:true,books:true,native:true,full:true,groups:[...groups],reasons:[reason]};
}
export function fallbackScope(reason){
 return {code:true,books:false,native:true,full:false,groups:[...fallbackGroups],reasons:[reason]};
}
const rules=[
 [/^(?:client|public)\//,['reader']],
 [/^desktop\//,['desktop']],
 [/^src-tauri\//,['desktop'],true],
 [/^(?:db|drizzle)\//,['storage','books','startup'],true],
 [/^data\/library\//,['books','discovery']],
 [/^skills\//,['tooling','startup']],
 [/^server\/(?:system-settings|cli-options|cli-setup|config|browser-provider-settings)\.ts$/,['startup','providers','desktop'],true],
 [/^lib\/(?:system-settings|provider-settings)\.ts$/,['startup','providers','desktop'],true],
 [/^server\/(?:cli|cli-service|start|index|headless-cli)\.ts$/,['startup','production','tooling']],
 [/^server\/(?:desktop|desktop-access|desktop-owner|desktop-remote|desktop-tunnel|phone-access)\.ts$/,['desktop']],
 [/^server\/(?:development|development-access|cli-skill)\.ts$/,['tooling','startup']],
 [/^server\/(?:database|database-migrations|library-schema)\.ts$/,['storage','books','startup'],true],
 [/^server\/(?:book-import-fetch|book-import-parse|imported-books)\.ts$/,['books','safety','storage']],
 [/^server\/imported-book-cards\.ts$/,['books','discovery','providers']],
 [/^server\/(?:desktop-backups|library-backup|library-directory|library-maintenance|library-upgrade|import-legacy|diagnostics)\.ts$/,['storage','startup'],true],
 [/^server\/(?:app|http|media)\.ts$/,['storage','production','reader','media']],
 [/^server\/(?:local-books|local-book-[\w-]+|local-source-[\w-]+|story-reading-inputs)\.ts$/,['books','discovery']],
 [/^server\/(?:local-story-search|local-story-events|local-story-segmentation|story-card-embeddings|story-index-paths)\.ts$/,['books','discovery']],
 [/^server\/classics-(?:package|paths)\.ts$/,['books','discovery','desktop','startup','safety'],true],
 [/^server\/(?:agent-cli|agent-skill)\.ts$/,['tooling','startup']],
 [/^server\/provider-settings-access\.ts$/,['startup','providers','desktop'],true],
 [/^server\/(?:local-story-discovery|story-discovery-[\w-]+|story-theme-matching|story-token-budget)\.ts$/,['discovery']],
 [/^server\/local-generation\.ts$/,['books','providers','discovery','preparation','review','production','media']],
 [/^server\/(?:generation|provider-runtime|paid-dispatch)\.ts$/,['providers','discovery','preparation','review','production','media']],
 [/^server\/(?:codex-runner|claude-runner|openai-provider|http-text-provider)\.ts$/,['providers']],
 [/^server\/(?:production-queue|production-attempts|production-products|production-product-reuse|reader-commands|reader-production|reader-reselection|reader-revisions|reader-input-migration|story-summary-migration|prompt-record-migration)\.ts$/,['production','storage']],
 [/^server\/reader-(?:intake|web-source)\.ts$/,['preparation','discovery']],
 [/^server\/(?:reader-image-health|story-export|book-image-reference)\.ts$/,['media','review']],
 [/^server\/reader-copy\.ts$/,['reader','production']],
 [/^server\/landscape-print\.ts$/,['production','reader','storage','media']],
 [/^lib\/(?:reader-model|reader-api|reader-generation-contract|reader-local-contract|reader-source-types|services|server)\.ts$/,['discovery','preparation','review','production','reader','storage','providers','media'],true],
 [/^lib\/(?:reader-provider|reader-gemini[\w-]*|reader-responses-diagnostics|reader-reasoning|codex-settings)\.ts$/,['providers']],
 [/^lib\/reader-openai-schema\.ts$/,['providers']],
 [/^lib\/local-model-settings\.ts$/,['providers','startup','desktop','discovery'],true],
 [/^lib\/(?:reader-limits|reader-engine)\.ts$/,['providers','preparation','review','production','discovery']],
 [/^lib\/(?:reader-source[\w-]*|reader-verified-passages|reader-books|reader-contents|reader-legacy-catalog|reader-discovery-call|reader-suggestion-request|reader-suggestions|reader-theme-match|reader-discovery-themes)\.ts$|^lib\/reader-discovery-v1\.json$/,['books','discovery']],
 [/^lib\/(?:reader-intake|reader-story-brief|reader-requirements|reader-editorial|reader-art-recommendation)\.ts$/,['preparation']],
 [/^lib\/(?:reader-acceptance|reader-frame-recommendation|reader-review[\w-]*|reader-storyboard|reader-structure)\.ts$/,['review']],
 // 制作 DAG 的配置与纯函数引擎服务调度、修订与审片。
 [/^server\/provider-snapshot\.ts$/,['providers','production']],
 [/^server\/host-work\.ts$/,['production','storage','media','providers']],
 [/^server\/dag-executor\.ts$/,['production','providers']],
 [/^server\/dag-(?:production|revisions|image-faults|revision-faults|fault-migration)\.ts$/,['production','storage']],
 [/^server\/(?:dag-migration\.ts|migrations\/production-(?:v[24]|v4-repair|review-history)\.ts)$/,['production','storage','startup'],true],
 [/^lib\/reader-preparation\.ts$/,['preparation','production']],
 [/^lib\/production-dag\/[\w-]+\.ts$/,['production','review']],
 [/^lib\/(?:reader-prompt-store|reader-repository|reader-recovery|reader-production|reader-reselection|reader-revision[\w-]*|reader-versions|production-[\w-]+|generation-progress)\.ts$/,['production','storage']],
 [/^lib\/(?:reader-image[\w-]*|reader-png|reader-pdf|reader-zip[\w-]*|story-export-runtime|story-publication|story-watermark|story-webp-metadata)\.ts$|^lib\/public-story-zip\.mjs$/,['media']],
 [/^lib\/(?:reader-production-client|shelf-generation)\.ts$/,['reader','production','discovery','preparation']],
 [/^lib\/(?:desktop-view|reader-shelf)\.ts$/,['reader']],
 [/^lib\/(?:reader-home|reader-navigation|reader-production-client|reader-request|reader-snapshots|reader-styles|reader-prompt-format|reader-prompt-records|reader-random-id|shelf-[\w-]+|content|utils)\.ts$/,['reader']],
 // 已知独立工具按责任域运行。
 [/^scripts\/export-story\.mjs$/,['media','tooling']],
 [/^scripts\/classics-smoke-transport\.mjs$/,['books','desktop','tooling']],
 [/^scripts\/(?:desktop-node|desktop-resources|desktop-smoke)\.mjs$/,['desktop'],true],
 [/^scripts\/eval-story-discovery\.mjs$/,['discovery']],
 [/^scripts\/(?:prepare-reading-blocks|experiment-soushen-search|build-chapter-story-cards)\.mjs$/,['books','discovery']],
 [/^scripts\/(?:compare-storyboard-reasoning|storyboard-evaluation)\.mjs$/,['review','tooling']],
 [/^scripts\/(?:codex-env|codex-login)\.mjs$/,['providers','tooling']],
 [/^scripts\/(?:dev|development-server)\.mjs$/,['tooling','startup']],
 [/^scripts\/(?:desktop-candidate|install-git-hooks|pre-push|main-ci-coverage|release-check|test-regression|setup)\.mjs$/,['tooling']],
 [/^scripts\/(?:run-tests|test-books|test-providers|test-story-e2e)\.mjs$/,['safety','tooling']],
 [/^scripts\/library-maintenance\.mjs$/,['storage','startup','tooling'],true],
 [/^scripts\/(?:build|build-npm|npm-smoke|publish-npm)\.mjs$/,['tooling','startup']],
 [/^scripts\/build-classics-(?:vectors|package)\.mjs$/,['books','tooling']],
 [/^scripts\/desktop-runtime-packages\.mjs$/,['desktop','tooling'],true],
];
function documentation(file){
 if(/^(?:data|tests|scripts|server|lib|skills|db|drizzle)\//.test(file))return false;
 return /\.md$|^\.docs\/|^(?:LICENSE|NOTICE)$/.test(file);
}
// 只有已声明消费者的提示词、样式、夹具和测试调度输入才允许走文件级选择。
const directInput=/^(?:lib\/reader-(?:legacy-)?prompts\.ts|(?:client|desktop)\/.+\.css|tests\/fixtures\/.+|tests\/manifest\.json|scripts\/(?:ci-scope|node-version|test-(?:assurance|graph|metadata|plan|pr|source|tiers))\.mjs)$/;
export function changeScope(files,metadata=loadMetadata()){
 if(!files.length)return fallbackScope('empty comparison');
 const selected=new Set(),directTests=new Set(),reasons=[];let code=false,native=false;
 const selectTest=entry=>{
  if(entry.manualOnly){directTests.add(entry.file);return;}
  if(entry.level==='native'){native=true;entry.groups.forEach(group=>selected.add(group));}
  else directTests.add(entry.file);
 };
 for(const file of files){
  if(typeof file!=='string'||file.includes('\\')||file.startsWith('/')||file.split('/').includes('..')){
   fallbackGroups.forEach(group=>selected.add(group));code=true;native=true;reasons.push('invalid path');continue;
  }
  if(documentation(file))continue;
  code=true;
  const test=metadata.tests.find(entry=>entry.file===file);
  // 配置测试虽按需执行，修改其所在的 Rust 源文件仍需编译并运行自动原生测试。
  if(test?.level==='native')native=true;
  if(test){selectTest(test);if(test.suite==='books')selected.add('books');reasons.push(file);continue;}
  const consumers=metadata.tests.filter(entry=>entry.covers.includes(file));
  if(directInput.test(file)&&consumers.length){consumers.forEach(selectTest);if(consumers.some(entry=>entry.suite==='books'))selected.add('books');reasons.push(file);continue;}
  const [,affected,requiresNative]=rules.find(([pattern])=>pattern.test(file))||[null,fallbackGroups,true];
  affected.forEach(group=>selected.add(group));native||=Boolean(requiresNative);
  // covers 精确纳入消费者测试；消费者的多域标签不再扩散成整组回归。
  for(const consumer of consumers)selectTest(consumer);
  reasons.push(file);
 }
 return {code,books:selected.has('books'),native,full:false,groups:[...selected].sort(),reasons,...(directTests.size?{directTests:[...directTests].sort()}:{})};
}
export function validScope(scope){
 if(!scope||!['code','books','native','full'].every(key=>typeof scope[key]==='boolean')||!Array.isArray(scope.groups)||new Set(scope.groups).size!==scope.groups.length||!scope.groups.every(g=>groups.includes(g)))return false;
 const direct=scope.directTests===undefined?[]:scope.directTests;
 return Array.isArray(direct)&&new Set(direct).size===direct.length&&direct.every(file=>typeof file==='string')&&(!scope.full||(scope.code&&scope.native&&groups.every(g=>scope.groups.includes(g))))&&(scope.code||(!scope.groups.length&&!direct.length&&!scope.native&&!scope.books))&&(!scope.code||scope.groups.length>0||direct.length>0)&&scope.books===scope.groups.includes('books');
}
// 开发内循环：改动的测试文件直接运行；源码消费者只选 fast 成本用例。
export function createRelatedPlan(files,consumers,metadata=loadMetadata(),{platform=process.platform}={}){
 const changedTests=new Set(files.filter(file=>metadata.tests.some(entry=>entry.file===file)));
 const chosen=new Set([...consumers,...changedTests]);
 const entries=metadata.tests.filter(entry=>chosen.has(entry.file));
 const runnable=entries.filter(entry=>!entry.manualOnly&&entry.level!=='native'&&entry.level!=='browser-e2e'&&supported(entry,platform)&&(changedTests.has(entry.file)||entry.cost==='fast'));
 const deferredBrowser=entries.filter(entry=>entry.level==='browser-e2e').map(entry=>entry.file);
 const deferredByCost=entries.filter(entry=>!entry.manualOnly&&entry.level!=='native'&&entry.level!=='browser-e2e'&&supported(entry,platform)&&!changedTests.has(entry.file)&&entry.cost!=='fast').map(entry=>entry.file);
 const manualOnly=entries.filter(entry=>entry.manualOnly&&supported(entry,platform)).map(entry=>entry.file);
 const books=entries.some(entry=>changedTests.has(entry.file)&&entry.suite==='books');
 const native=entries.some(entry=>entry.level==='native'&&!entry.manualOnly)||files.some(file=>file.startsWith('src-tauri/'));
 const hints=[];
 if(deferredBrowser.length)hints.push(`浏览器用例请运行 pnpm test:e2e --files ${deferredBrowser.join(' ')}`);
 const manualGroups=new Set(manualOnly.flatMap(file=>metadata.tests.find(entry=>entry.file===file)?.groups||[]));
 if(manualGroups.has('safety'))hints.push('安全保障测试仅按需运行：pnpm test:safety');
 if(manualGroups.has('startup'))hints.push('启动保障测试仅按需运行：pnpm test:startup');
 if(manualOnly.some(file=>metadata.tests.find(entry=>entry.file===file)?.modelRelated))hints.push('模型与生成流程测试仅按需运行：pnpm test:models');
 if(manualOnly.some(file=>metadata.tests.find(entry=>entry.file===file)?.requiresLoopback))hints.push('本机 loopback 测试仅按需运行：pnpm test:loopback');
 if(manualOnly.some(file=>metadata.tests.find(entry=>entry.file===file)?.suite==='books'))hints.push('书籍原文核查仅按需运行：pnpm test:books');
 if(deferredByCost.length)hints.push(`${deferredByCost.length} 个标准或重型消费者已延后；交付前运行 pnpm test:changed`);
 if(manualOnly.some(file=>metadata.tests.find(entry=>entry.file===file)?.level==='native'))hints.push('启动配置原生用例仅按需运行：pnpm test:assurance');
 if(native&&!manualOnly.some(file=>metadata.tests.find(entry=>entry.file===file)?.level==='native'))hints.push('原生代码请运行 pnpm desktop:test');
 if(!runnable.length)hints.push('没有直接相关的测试：0 个文件被运行，间接受影响的测试未检查，这不代表通过。');
 hints.push(runnable.length?'只包含直接相关测试；交付前运行一次 pnpm test:changed':'请运行 pnpm test:changed 检查完整影响面');
 return {version:1,platform,related:true,files,native,books,tests:runnable.map(entry=>({file:entry.file,level:entry.level,mode:changedTests.has(entry.file)&&entry.cost!=='fast'?'full':'fast'})),deferredBrowser,deferredByCost,manualOnly,excluded:entries.filter(entry=>entry.level!=='native'&&!supported(entry,platform)).map(entry=>entry.file),hints};
}
export function createPlan(scope,metadata=loadMetadata(),{platform=process.platform,includeBrowser=false}={}){
 if(!validScope(scope)||scope.directTests?.some(file=>!metadata.tests.some(entry=>entry.file===file)))scope=fallbackScope('missing/invalid scope');
 const direct=new Set(scope.directTests);
 const core=scope.groups.some(group=>['discovery','preparation','review','production'].includes(group));
 const affected=entry=>direct.has(entry.file)||entry.groups.some(group=>scope.groups.includes(group))||core&&entry.gates.includes('extended');
 const selected=metadata.tests.filter(entry=>scope.directTests?.includes(entry.file)||scope.full||entry.pr==='always'||affected(entry));
 const available=selected.filter(entry=>entry.level!=='native'&&supported(entry,platform));
 const manualOnly=selected.filter(entry=>entry.manualOnly&&supported(entry,platform)).map(entry=>entry.file);
 // 影响范围与执行门禁分开，只有显式资格检查纳入 Playwright。
 const tests=available.filter(entry=>!entry.manualOnly&&(includeBrowser||entry.level!=='browser-e2e')).map(entry=>({file:entry.file,level:entry.level,mode:scope.full||affected(entry)?'full':'fast'}));
 const deferredBrowser=includeBrowser?[]:available.filter(entry=>!entry.manualOnly&&entry.level==='browser-e2e').map(entry=>entry.file);
 return {version:1,platform,scope,native:scope.native,tests,deferredBrowser,manualOnly,excluded:selected.filter(entry=>!supported(entry,platform)).map(entry=>entry.file)};
}
