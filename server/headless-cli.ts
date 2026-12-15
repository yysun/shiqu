// CLI 解析命令并调用正式生产入口；由持有书库的进程执行操作。
// 保存命令不推演制作，显式 run 保留独立的调度范围。
import {restoreAndUpgradeLibrary} from './library-upgrade.ts';
import {readerStoryboardBatchSize} from '../lib/reader-limits.ts';
import path from 'node:path';
import os from 'node:os';
import {parseArgs} from 'node:util';
import {readFile,writeFile,stat,lstat} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {createApplication} from './app.ts';
import {copySavedStory} from './reader-copy.ts';
import {ownDesktopData} from './desktop-owner.ts';
import {desktopLibraryPaths,savedDesktopLibraryDirectory} from './library-directory.ts';
import {SystemSettingsStore} from './system-settings.ts';
import {canUseWindowsCliFallback,effectiveProviderVariables,windowsCliProviderFallback} from './cli-setup.ts';
import {defaultSystemSettings,settingsVariables,withoutProviderVariables} from '../lib/system-settings.ts';
import {snapshotCredentials,type ModelSnapshot} from './provider-snapshot.ts';
import {installDiagnostics} from './diagnostics.ts';
import {diagnosticReport} from './diagnostics.ts';
import {createLibraryBackup,verifyBackupForMaintenance,containsPath} from './library-backup.ts';
import {bundledSkill,installSkill,checkSkill,updateSkill} from './cli-skill.ts';
import type {StartupSkillRuntime} from './cli-skill.ts';
import {agentSkillPreference} from './agent-skill.ts';
import {stopCodexProcesses} from './codex-runner.ts';
import {stopClaudeProcesses} from './claude-runner.ts';
import {readerBooks} from '../lib/reader-books.ts';
import {classicsResourceVersion,compatibleClassicsVectors} from './classics-paths.ts';
import {installClassicsVectors} from './classics-package.ts';
import {artStyleSettings,artStyles,artStyleGroups} from '../lib/reader-styles.ts';
import {discoveryThemePresets as themes} from '../lib/reader-discovery-themes.ts';
import {emptyPublication} from '../lib/story-publication.ts';
import {selectionSchema,ReaderError} from '../lib/reader-model.ts';
import type {ReaderProvider} from '../lib/reader-provider.ts';
import type {CliStoryScope} from '../lib/reader-production.ts';
import {LocalBooks} from './local-books.ts';
import {applicationStorySearch,installStoryIndex} from './local-story-search.ts';
import {revisionCoverMaxBytes} from './reader-revisions.ts';
import {hostImageLimit,type HostPrompt} from './host-work.ts';
import {FileMedia} from './media.ts';
import {preparationRefreshFault} from '../lib/production-lifecycle.ts';

const commandNames=new Set(['skill','help','init','status','catalog','books','themes','styles','stories','run','preview','export','backup','restore','verify-backup','diagnostics','config','api']);
const commands=[
 ['skill show|install|check|update|auto-install','Normal app launch prepares the user skill; skill auto-install [on|off] reads/saves the startup preference without changing auto-update. Install with explicit --scope project|global; check auto-discovers copies and caches npm latest for 24h. --refresh retries; check --auto-update on|off saves consent. update copies only this CLI bundle, never local edits or downgrades. The desktop CLI also refreshes its runtime record.','skill check --auto-update on'],
 ['init','Optional: create the library directory and database at --data-dir (shiqu.sqlite plus media). Does not change the saved default; library commands also initialize automatically.','init --data-dir /private/library'],
 ['status','Library integrity/counts and runtime metadata; no cloud readiness request.','status'],
 ['catalog','Books, themes and styles. books contents BOOK --query words reads local sources.','books contents zhuangzi'],
 ['books install-vectors','Install matching precomputed vectors. Requires local Ollama and qwen3-embedding:0.6b. Restart a running service and enable semantic search in settings.','books install-vectors'],
 ['books imported','List user-imported books and their status.','books imported'],
 ['books import','Import local files or URLs into a draft. Rights acceptance is required; adjust structure, then confirm.','books import ./novel.txt --title "书名" --accept-rights'],
 ['books structure','Read or save a draft chapter structure using JSON {chapters:[...]}.','books structure DRAFT_ID --input structure.json'],
 ['books confirm','Confirm a reviewed import draft and add it to the local library.','books confirm DRAFT_ID'],
 ['books cards','Estimate story-card work or run/resume it; --retry-failed retries failed chapters and Ctrl-C pauses safely.','books cards BOOK_ID --estimate'],
 ['books index','Build the configured local embedding index for an imported book.','books index BOOK_ID'],
 ['books reimport','Create a replacement draft for structure review, then replace using --draft-id and reviewed --input; unchanged unique chapter cards are preserved.','books reimport BOOK_ID ./revised.txt --accept-rights'],
 ['books remove','Delete an imported book, its story cards, embeddings and generation cache. Requires --yes.','books remove BOOK_ID --yes'],
 ['books index-import','Install one book’s offline search index in the selected library directory.','books index-import 搜神记 FILE --data-dir /private/library'],
 ['books search','Search bundled story cards or installed indexes offline. Specify the book for bundled cards. Returns ranked original excerpts and source references without inference.','books search 种梨 聊斋志异 --limit 5 --brief'],
 ['stories list|get|current','Inspect saved stories and current-family versions.','stories get STORY_ID'],
 ['stories create','Save intake intent. Supply a book selection or {original,settings?} to start paused from a web or original manuscript without importing a book. Set discovery.themeInput to preset to use the selected theme’s full definition.','stories create --input selection.json --request-id UUID'],
 ['stories setup|search|choose|confirm','Persist intake actions with explicit --generation or input.generation. For draft, recommend and confirm, pass the previously read intake.draftToken in the input. Mark intentionally blank requirement fields with requirementsEdited. Inference requires run.','stories choose ID --batch 0 --index 0 --generation N'],
 ['run / stories run','Run only one current story to candidates, prepared, reviewed or completed; never resumes a pause/fault implicitly. Text uses live settings and drawing uses the version’s saved image provider and model.','run ID --until reviewed --timeout 900'],
 ['stories copy','Copy saved text and review from another library without inference. --draft explicitly preserves unreviewed text as a paused copy without images; default requires passed review.','stories copy ID --from-data-dir SOURCE --request-id UUID'],
 ['stories copy-images','Attach source images to an existing paused text copy without inference or prompts. Safe to repeat; retains text and review.','stories copy-images TARGET_ID --from-data-dir SOURCE --input source.json'],
 ['stories edit','Save a revision using the current token. Supply a revised plan plus changes.removedFrames to shorten a storyboard. changes.storySummary sets the displayed synopsis. Use changes.structureEdits with 1-based inclusive ranges and replacement scenes to merge or split frames; preview shows which redraw notes will be discarded. On a paused audit, changes.reviewNotes guides another review. changes.redrawPages uses 1-based pages and accepts optional changes.redrawNotes. If the revision needs more work, it is saved waiting (已保存，等待继续). Continue it to fill missing or invalid results. Earlier versions retain their own faults. --cover FILE saves that image byte for byte as the first frame of a style-only change on a completed, review-passed story. Use changes.redrawPages:[1] to replace only the first image, or list all frames to redraw the rest using the supplied image. After saving, continue and run if work is pending.','stories edit ID --input revision.json --request-id UUID'],
 ['stories work','Experimental: advance no-inference steps and list prompts and reference files for a paused or stopped story.','stories work ID'],
 ['stories submit','Experimental: submit a result for the exact saved prompt; accepts JSON or an image.','stories submit ID --work ID --hash HASH --model MODEL --request-id UUID --input result.json'],
 ['stories continue','Authorize a saved revision that is waiting (已保存，等待继续). This clears the wait and the pause. Add --paused to keep a host revision paused. Run the new version to perform queue inference. A run attempted while waiting returns continue_required.','stories continue NEW_ID --request-id UUID'],
 ['stories pause|resume|stop|retry|override','Control production, recover a fault, or draw anyway with stories override. Use reviewOverride.faultId and supply ending when reviewOverride.needsEnding is true.','stories retry ID --input recovery.json --request-id UUID'],
 ['stories reprepare','Queue refreshed recommendations for the current confirmed story, preserving accepted settings and saved images. Inference requires run.','stories reprepare ID --request-id UUID'],
 ['stories rename|delete|restore|favorite|reference','Shared library actions; reference input is {page,starred,token?}.','stories rename ID --title 新标题'],
 ['stories revisions|prompts|review-history|source','Read saved production checkpoints and history.','stories review-history ID'],
 ['stories reselect|replace|cancel-reselection','Replace a choice within the same family. Set new discovery conditions or stage verified local originals with stories setup. Commit the candidate from the latest draft generation with stories replace.','stories replace ID DRAFT_ID --input replacement.json'],
 ['preview','Preview the latest saved revision as offline HTML with embedded images.','preview ID --output /private/preview.html'],
 ['export','Export the latest saved revision as json|md|zip|pdf|png. ZIP defaults public; internal prompts require --include-prompts.','export ID --format zip --output /private/story.zip'],
 ['backup|verify-backup|restore|diagnostics','Private verified library maintenance; restore requires an explicit new --data-dir.','backup /private/new-backup'],
 ['config get|set|reset','Shared saved settings; secret replacement only in JSON input, never argv or output.','config set --input settings.json'],
 ['api METHOD reader/ROUTE','Allowlisted reader persistence/inspection. Direct inference is rejected; run advances production.','api GET reader/sessions'],
].map(([name,description,example])=>({name,description,example}));
/** 书库服务停止时中止 CLI 命令的原因；全量运行据此在服务重启后续跑。 */
export const serviceStopReason='service-stop';
export class CliCommandError extends Error{
 readonly code:string;readonly exitCode:number;readonly details?:unknown;
 constructor(code:string,message:string,exitCode=2,details?:unknown){super(message);this.code=code;this.exitCode=exitCode;this.details=details;}
}
function need(ok:unknown,code:string,message:string):asserts ok{if(!ok)throw new CliCommandError(code,message);}
const uuid=(s:string)=>/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(s);
const inputs={
 manuscript:{original:{kind:'original',title:'雨夜的纸灯',text:'完整底稿正文',author:'原作者'},settings:{artStyle:'ink-pencil'}},
 webManuscript:{original:{kind:'web',title:'原文标题',text:'完整网页正文',url:'https://example.org/story',license:'可转载授权'}},
 hostLandscape:{command:'api POST reader/sessions/ID/landscape --input refresh.json',input:{startToken:'from api GET reader/sessions/ID/landscape',drawBy:'host',refresh:{setId:'from api GET reader/sessions/ID/landscape/sets',page:5}},next:'Use stories work to read the prompt and stories submit --image to submit the replacement.'},
 themeSearch:{bookId:'liaozhai',theme:'复仇始末',discovery:{mode:'auto',themeInput:'preset',vectorFirst:true}},
 copy:{copyImages:false,draft:false,artStyle:'clay',note:'CLI never prompts. Default requires passed review. --draft or draft:true preserves unreviewed text and audit checkpoints as a paused independent copy, without images. Use stories copy-images only for reviewed copies in the same style.'},
 copyImages:{sourceId:'source story UUID',note:'stories copy-images TARGET_ID --from-data-dir SOURCE_LIBRARY --input source.json; TARGET_ID is the existing text copy, not a new creation request.'},
 setup:{note:'stories setup ID accepts an action; requestId defaults to a new UUID; generation is required from stories get ID. Keep both fixed for replay.',examples:[{action:'conditions',conditions:{bookId:'zhuangzi',theme:'善意的处境',discovery:{mode:'auto',themeInput:'preset'},productionPrompt:''}},{action:'more'},{action:'draft',requirementsEdited:{acceptancePrompt:true},settings:{artStyle:'ink-pencil',productionPrompt:'',acceptancePrompt:'',narrativeDetail:'balanced',length:'auto'}}]},
 confirm:{draftToken:'intake.draftToken from stories get ID',settings:{productionPrompt:'保留关键行动',acceptancePrompt:'人物回应落实到画面',artStylePrompt:'以冷灰墨色和少量石青表现暮色。'}},
 storyboard:{batch:readerStoryboardBatchSize,note:'A fixed 10-frame story with a passing first audit uses four text calls before drawing, or three after a prepared synopsis.'},
 stylePrompt:{command:'stories edit ID --input style.json',input:{token:'from stories revisions ID',changes:{artStylePrompt:'以冷灰墨色和少量石青表现暮色。'}},note:'Replace the selected preset prompt for this story, up to 3000 characters. Set null to restore the preset. Changing the preset without supplying a prompt also restores the new preset default.'},
 reviewNotes:{command:'stories edit ID --input review.json',input:{token:'from stories revisions ID',changes:{reviewNotes:'请复核第 4 幅是否已交代人物选择及其后果。'}},note:'Pause the story during review before editing. reviewNotes can be up to 1200 characters or an empty string to clear earlier notes. Continue the new revision before running it to recheck the saved storyboard.'},
 storyboardEdit:{command:'stories edit ID --input storyboard.json',input:{token:'from stories revisions ID',changes:{plan:'complete revised plan object',removedFrames:[3,5],storySummary:'按修改后分镜核对的梗概。',confirmHandEditLoss:true}},note:'removedFrames references the original 1-based frames. Keep the other frames in order and retain at least one. Preview lostHandEdits before setting confirmHandEditLoss to true. Clear a hand-edited field with an empty string to regenerate it on continue. Continue the new revision, then run it to audit the new storyboard. storySummary is optional, and can also be submitted alone to update the synopsis while keeping the review.'},
 retry:{faultId:'current fault UUID from stories get'},override:{faultId:'current reviewOverride.faultId from stories get',ending:'default'},favorite:{saved:true},reference:{page:0,starred:true},replace:{batch:0,index:0,generation:1},
 reselectSource:{
  command:'stories setup DRAFT_ID --input source-selection.json',
  input:{action:'conditions',generation:0,conditions:{bookId:'zhuangzi',theme:'原典故事',source:{edition:'from books search or contents',sectionId:'verified section ID',firstUnit:'verified first unit ID',lastUnit:'verified last unit ID'},sourceCard:{title:'故事标题',description:'根据所选原文核对的简介'},productionPrompt:'保留关键因果'}},
  next:'Open with stories reselect CURRENT_ID once a story is chosen, before or after production confirmation. After setup, submit intake.selected.batch, intake.selected.index, and the updated intake.generation with stories replace CURRENT_ID DRAFT_ID. Resume first if the current story is paused, then run DRAFT_ID --until prepared.',
 },
 redraw:{command:'stories edit ID --input redraw.json --request-id UUID',input:{token:'from stories revisions ID',changes:{redrawPages:[1,2],redrawNotes:{2:'调暗背景光线，保留主体的位置。'}}},note:'Completed stories only. Optional redrawNotes apply to selected 1-based pages in this revision and its retries. Selecting every page uses the new first image as the reference for the remaining pages. Continue the revision and run it with the configured image provider.'},
 structuralRevision:{command:'api POST reader/sessions/ID/revisions/preview --input structure.json',input:{token:'from stories revisions ID',changes:{structureEdits:[{from:3,to:4,scenes:[{caption:'二人把前因后果合在一次交谈中说清。'}]}]}},note:'Preview lostHandEdits and the original frame numbers whose redraw notes would be discarded. To accept the listed losses, submit the same token and changes with confirmHandEditLoss:true via stories edit.'},
 firstImage:{command:'stories edit ID --input first-image.json --cover first.png --request-id UUID',input:{token:'from stories revisions ID',changes:{redrawPages:[1]}},note:'Replace only the first frame on a complete, approved story. List all 1-based frames to use the replacement as the drawing reference for the rest. Continue the revision if it has pending work.'},
 styleCover:{command:'stories edit ID --input style.json --cover cover.png --request-id UUID',input:{token:'from stories revisions ID',changes:{artStyle:'watercolor'}},note:'A completed, approved story retains its scene content and review. The text model converts the scene prompts to the new style before drawing. The supplied first frame is stored as-is and serves as the reference for the remaining pages, even when the book has a starred reference.'},
 publication:{get:'api GET reader/publication-defaults',set:'api POST reader/publication-defaults --input publication.json',input:{publication:{...emptyPublication,author:'你的署名',watermarkFontSize:24},expected:'Use the exact publication object (or null) returned by GET.'}},
 config:{command:'config set --input settings.json',input:{settings:{provider:'local',providerConfigured:true,localModel:'your-accepted-model-id',localModelBaseUrl:'http://127.0.0.1:11434/v1',imageProvider:null},expectedRevision:'from config get'},imageProvider:'Optional drawing provider (gemini|openai|codex). null follows a drawing-capable text provider and leaves text-only providers without drawing.',claudeApi:'Use provider:"claude-api" and claudeApiModel with a Claude Console key.',deepSeek:'Use provider:"deepseek" with a DeepSeek API key and optional deepSeekTextModel (default: deepseek-flash).',compatible:'Use provider:"local" for OpenAI-compatible text with a loopback Ollama address or a custom HTTPS Base URL. A compatible API key is optional and scoped to the saved URL.',key:'For API providers only: key:{provider:"openai"|"gemini"|"claude-api"|"deepseek"|"local",value:"secret"|null}, or a list for separate text/image providers; never pass a key in argv.'},
};
type Application=ReturnType<typeof createApplication>;
// 只有获得派发权限的故事可交接。接入期间由命令持有应用，发布后由桌面负责关闭。
export type ActiveCliRun={application:Application;removeDiagnostics:()=>void;adopted:boolean;pending?:Promise<void>};
type Context={host?:{directory:string;application?:Application;offerRun?:(run?:ActiveCliRun)=>void;prepareCliGeneration?:()=>boolean;pauseForBackup?:()=>()=>void};serviceClient?:boolean;progress?:(line:string)=>void;cwd?:string;home?:string;generation?:ReaderProvider;localBooks?:LocalBooks;variables?:Record<string,string|undefined>;input?:unknown;signal?:AbortSignal;skill?:{transport?:typeof fetch;now?:()=>number};skillRuntime?:StartupSkillRuntime};
function parse(args:string[]){return parseArgs({args,allowPositionals:true,strict:true,options:Object.fromEntries([
 ...['data-dir','from-data-dir','input','output','format','until','timeout','title','author','era','source-note','license','encoding','request-id','query','batch','index','scope','generation','auto-update','limit','cover','draft-id','work','hash','model','image'].map(k=>[k,{type:'string'}]),
 ...['json','brief','help','allow-unsigned','include-prompts','no-intake','refresh','automatic','copy-images','no-copy-images','draft','accept-rights','estimate','retry-failed','yes','paused'].map(k=>[k,{type:'boolean'}]),
 ]) as Record<string,{type:'string'|'boolean'}>});}
async function readInput(filename?:string,cwd=process.cwd()){
 if(!filename)return {};
 let text='';if(filename==='-'){for await(const chunk of process.stdin){text+=chunk;if(Buffer.byteLength(text)>1048576)throw new CliCommandError('INPUT_TOO_LARGE','JSON input exceeds 1 MiB.');}}
 else{if((await stat(path.resolve(cwd,filename))).size>1048576)throw new CliCommandError('INPUT_TOO_LARGE','JSON input exceeds 1 MiB.');text=await readFile(path.resolve(cwd,filename),'utf8');}
 try{return JSON.parse(text);}catch{throw new CliCommandError('INVALID_JSON','Input must contain valid JSON.');}
}
const apiAllow=(method:string,route:string)=>{
 const base=route.split('?')[0];
 if(method==='GET')return /^(?:sessions(?:\/[a-f0-9-]{36}(?:\/(?:current|revisions|prompts|review-history|source|host-work|landscape(?:\/sets)?))?)?|deletions|publication-defaults|books\/imported(?:\/my-[a-f0-9]{16}(?:\/(?:structure|cards(?:\/estimate)?))?)?|books\/[^/]+\/contents)$/.test(base);
 if(method==='POST')return /^(?:sessions|publication-defaults|books\/imports|books\/imported\/my-[a-f0-9]{16}\/(?:confirm|cards\/cancel|replace)|books\/my-[a-f0-9]{16}\/embedding-index|sessions\/[a-f0-9-]{36}\/(?:setup|revisions(?:\/preview)?|title|publication|production-control|recover|review-override|reselection|progress|landscape|host-work(?:\/refresh)?)|sessions\/[a-f0-9-]{36}\/reselection\/[a-f0-9-]{36}|library\/[^/]+\/(?:restore|favorite|reference))$/.test(base);
 if(method==='PUT')return /^books\/imported\/my-[a-f0-9]{16}\/structure$/.test(base);
 return method==='DELETE'&&/^(?:library\/[^/]+|books\/imports\/my-[a-f0-9]{16}|books\/imported\/my-[a-f0-9]{16}|sessions\/[a-f0-9-]{36}\/reselection\/[a-f0-9-]{36})$/.test(base);
};
async function api(app:ReturnType<typeof createApplication>,method:string,route:string,input?:unknown,signal?:AbortSignal){
 const response=await app.handle(new Request('http://shiqu.local/api/reader/'+route,{method,...(input instanceof FormData?{body:input}:{headers:{'Content-Type':'application/json'},...(input===undefined?{}:{body:JSON.stringify(input)})}),...(signal?{signal}:{})}));
 const data=await response.json();if(!response.ok)throw new CliCommandError(response.status===409?'CONFLICT':response.status===404?'NOT_FOUND':response.status===503?'PROVIDER_UNAVAILABLE':'INVALID_REQUEST',data.error||'The production action failed.',response.status>=500?4:2,{status:response.status});return data;
}
async function streamApi(app:ReturnType<typeof createApplication>,route:string,input:unknown,signal:AbortSignal,onEvent:(value:any)=>void=()=>{}){
 const response=await app.handle(new Request('http://shiqu.local/api/reader/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),signal}));
 if(!response.ok){const data=await response.json().catch(()=>({}));throw new CliCommandError(response.status===409?'CONFLICT':response.status===404?'NOT_FOUND':response.status===503?'PROVIDER_UNAVAILABLE':'INVALID_REQUEST',data.error||'The production action failed.',response.status>=500?4:2,{status:response.status});}
 const reader=response.body?.getReader();if(!reader)throw new CliCommandError('EMPTY_STREAM','The local task returned no progress stream.');
 // 同进程读取响应；请求中止时主动结束读取，后台任务仍由应用等候清理。
 const cancel=()=>{void reader.cancel().catch(()=>{});};
 signal.addEventListener('abort',cancel,{once:true});if(signal.aborted)cancel();
 const decoder=new TextDecoder(),last:any={};let pending='';
 const accept=(line:string)=>{if(!line.trim())return;const event=JSON.parse(line);onEvent(event);Object.assign(last,event);if(event.type==='error')throw new CliCommandError('TASK_FAILED',event.error||'The local task failed.',4);if(event.type==='complete')last.progress=event.progress;};
 try{
  while(true){
   const {done,value}=await reader.read();
   signal.throwIfAborted();
   pending+=decoder.decode(value,{stream:!done});
   const lines=pending.split('\n');
   pending=lines.pop()||'';
   for(const line of lines)accept(line);
   if(done){accept(pending);break;}
  }
 }finally{signal.removeEventListener('abort',cancel);reader.releaseLock();}
 return last.progress||last;
}
async function uploadImportFile(app:ReturnType<typeof createApplication>,draftId:string,filename:string,encoding?:string){
 const absolute=path.resolve(filename),info=await stat(absolute);need(info.isFile()&&info.size>0&&info.size<=12*1024*1024,'INVALID_IMPORT_FILE','Each import file must be a non-empty regular file no larger than 12 MB.');
 const bytes=await readFile(absolute),extension=path.extname(filename).toLowerCase(),contentType=extension==='.epub'?'application/epub+zip':extension==='.html'||extension==='.htm'?'text/html':'text/plain';
 const response=await app.handle(new Request(`http://shiqu.local/api/reader/books/imports/${encodeURIComponent(draftId)}/files`,{method:'POST',headers:{'Content-Type':contentType,'X-File-Name':encodeURIComponent(path.basename(filename)),...(encoding&&['.txt','.html','.htm'].includes(extension)?{'X-Text-Encoding':encoding}:{})},body:new Uint8Array(bytes)}));
 const data=await response.json().catch(()=>({}));if(!response.ok)throw new CliCommandError(response.status===413?'IMPORT_LIMIT':response.status===409?'CONFLICT':'INVALID_IMPORT_FILE',data.error||'Could not import the source file.',response.status>=500?4:2,{status:response.status});return data;
}
async function importSources(app:ReturnType<typeof createApplication>,sources:string[],metadata:any,encoding:string|undefined,cwd:string){
 need(sources.length>0&&sources.length<=100,'IMPORT_SOURCE_COUNT','Provide between 1 and 100 files or URLs.');
 const urls=sources.map(source=>/^https?:\/\//i.test(source));need(urls.every(Boolean)||urls.every(value=>!value),'MIXED_IMPORT_INPUTS','Import either URLs or local files in one command.');
 const created=await api(app,'POST','books/imports',{...metadata,...(urls[0]?{urls:sources,...(encoding?{encoding}:{})}:{})});let preview=created.preview;
 try{if(!urls[0])for(const filename of sources)preview=await uploadImportFile(app,created.draft.id,path.resolve(cwd,filename),encoding);}
 catch(error){await api(app,'DELETE',`books/imports/${encodeURIComponent(created.draft.id)}`).catch(()=>{});throw error;}
 return {draft:created.draft,preview};
}
function outputOutside(root:string,filename:string){for(const served of ['public','dist/client'])need(!containsPath(path.join(root,served),filename),'PRIVATE_OUTPUT_REQUIRED','Output must be outside application static directories.');}
export function canDispatchCliCommand(args:string[],input:unknown){
 const {values,positionals:[command,action]}=parse(args);
 return !values.help&&(!values.input||input!==undefined)&&(
  ['init','status','catalog','stories','run','api','backup'].includes(command)
  ||command==='books'&&!['search','index-install'].includes(action));
}
function usesCliGeneration(command:string|undefined,action:string|undefined){
 return command==='run'||command==='stories'&&action==='run'||command==='books'&&action==='cards';
}
export async function executeHeadless(root:string,args:string[],context:Context={}){
 const {values:v,positionals:p}=parse(args);const command=p[0]||'help',action=p[1],id=p[2],value=(name:string)=>typeof v[name]==='string'?v[name] as string:undefined;
 need(commandNames.has(command),'UNKNOWN_COMMAND','Use help --json for available commands.');
 need(!v.paused||command==='stories'&&action==='continue','INVALID_INPUT','--paused applies only to stories continue.');
 const appVersion=JSON.parse(await readFile(path.join(root,'package.json'),'utf8')).version||'unknown';
 if(command==='help'||v.help)return {schemaVersion:1,appVersion,default:'No subcommand starts the existing browser service.',commands,inputs,options:{'--data-dir':'Private library, otherwise saved desktop/CLI location.','--input':'JSON file or - for stdin; books reimport accepts reviewed {chapters:[...]} structure.','--query':'Query for books contents.','--limit':'Maximum results for books search (1–42, default 10).','--output':'New output path; never overwrites.','--request-id':'Stable UUID for mutation replay; retain original generation/token/faultId and input.','--generation':'Required intake generation from stories get ID for setup/search/choose/confirm.','--until':'candidates|prepared|reviewed|completed (default completed).','--timeout':'Explicit run timeout in seconds, default 900, max 86400.','--allow-unsigned':'Explicitly permit an unsigned export.','--draft':'Copy an unreviewed saved storyboard as a paused independent text draft; no images.','--draft-id':'Identify a books reimport draft after structure review.','--accept-rights':'Confirm you have the right to store and use imported source material.','--retry-failed':'Retry failed imported-book card chapters.','--estimate':'Estimate imported-book story-card work.','--yes':'Confirm irreversible imported-book deletion.','--encoding':'Explicit text encoding for imported TXT files or HTML pages.','--brief':'Show book, indexed story title and source location for books search.','--json':'Return one JSON receipt on stdout (default).'},selectionExample:{bookId:'zhuangzi',theme:'原典故事',artStyle:'ink-pencil',narrativeDetail:'balanced'},editExample:{token:'from stories revisions ID',changes:{productionPrompt:'保留关键人物回应'}},runResults:['completed','candidates','prepared','choice','already_prepared','already_selected','reviewed','continue_required','paused','blocked','superseded'],execution:'Only explicit run and books cards/index perform configured generation or embedding work. All other commands save or inspect local state.'};
 if(command==='books'&&action==='index-install')throw new CliCommandError('LEGACY_VECTOR_PACK_DISABLED','Official vector packs are no longer supported. Use My → Embedding model to build a local story-card index.');
 if(command==='themes'||command==='styles'){
  return command==='themes'?themes:artStyles.map(({prompt,...style})=>style);
 }
 if(command==='skill'){
  if(action==='show')return {appVersion,text:await bundledSkill(root)};
  if(action==='auto-install'){need(!value('scope')&&!value('auto-update')&&!v.refresh&&!v.automatic&&p.length<=3&&(id===undefined||['on','off'].includes(id)),'INVALID_INPUT','Use skill auto-install [on|off] for this user.');return agentSkillPreference(id===undefined?undefined:id==='on',{home:context.home,variables:context.variables||process.env});}
  const scope=value('scope');need(scope===undefined||['project','global'].includes(scope),'SKILL_SCOPE_REQUIRED','Use --scope project|global.');
  need(['install','check','update'].includes(action),'UNKNOWN_COMMAND','Use skill show|install|check|update|auto-install.');
  need(action==='check'||value('auto-update')===undefined&&!v.refresh,'INVALID_INPUT','--auto-update and --refresh apply only to skill check.');
  need(!v.automatic||action==='update','INVALID_INPUT','--automatic applies only to skill update.');
  const preference=value('auto-update');need(preference===undefined||['on','off'].includes(preference),'INVALID_INPUT','Use --auto-update on|off.');
  const skillContext={cwd:context.cwd,home:context.home,variables:context.variables||process.env,...context.skill};
  if(action==='check')return checkSkill(root,scope,{autoUpdate:preference===undefined?undefined:preference==='on',refresh:!!v.refresh},skillContext);
  need(scope,'SKILL_SCOPE_REQUIRED','Install/update requires --scope project|global.');
  if(action==='update')return updateSkill(root,scope,skillContext,!!v.automatic,context.skillRuntime);
  return {appVersion,scope,...await installSkill(root,scope==='global'?context.home||os.homedir():context.cwd)};
 }
 const cwd=context.cwd||process.cwd(),resolve=(filename:string)=>path.resolve(cwd,filename);
 const input=context.input!==undefined?context.input:await readInput(value('input'),cwd);need(input&&typeof input==='object'&&!Array.isArray(input),'INVALID_INPUT','JSON input must be an object.');
 const supplied=(input as any).requestId||value('request-id'),requestId=supplied||randomUUID();need(uuid(requestId),'INVALID_REQUEST_ID','requestId must be a UUID.');
 const variables=context.variables||process.env,locations=desktopLibraryPaths({variables,home:context.home});
 if(command==='config'){
  const store=new SystemSettingsStore(locations.settings,locations.library);
  try{
   if(action==='set'){
    const patch=(input as any).settings||{};
    store.save({...patch,...(patch.provider&&patch.providerConfigured===undefined?{providerConfigured:true}:{})},(input as any).key,(input as any).expectedRevision);
   }
   else if(action==='reset')store.resetProviders();else need(action==='get','UNKNOWN_COMMAND','Use config get|set|reset.');
   return store.snapshot();
  }finally{store.close();}
 }
 if(command==='verify-backup'){need(action,'BACKUP_PATH_REQUIRED','Specify a backup directory.');const verified=verifyBackupForMaintenance(path.resolve(action));return {verified:true,files:verified.files.length,createdAt:verified.createdAt};}
 const directory=context.host?.directory||resolve(value('data-dir')||variables.SHIQU_DATA_DIR||savedDesktopLibraryDirectory({variables,home:context.home})||locations.library);
 if(command==='books'&&action==='install-vectors'){
  need(p.length===2,'INVALID_INPUT','Use books install-vectors.');
  try{return await installClassicsVectors({root,version:classicsResourceVersion(root),settingsFile:locations.settings,worksDirectory:directory});}
  catch(error){throw new CliCommandError('CLASSICS_INSTALL_FAILED',error instanceof Error?error.message:'无法安装预制向量。',4);}
 }
 if(command==='catalog'&&!context.host&&!existsSync(path.join(directory,'shiqu.sqlite'))){
  return {books:readerBooks,themes,styles:artStyles.map(({prompt,...style})=>style),styleGroups:artStyleGroups};
 }
 // 检索只访问独立索引和随应用发布的原文，不初始化或锁定正式书库。
 if(command==='books'&&action==='index-import'){
  if(context.serviceClient&&existsSync(path.join(directory,'shiqu.sqlite'))){
   const {callCliService}=await import('./cli-service.ts');
   return callCliService(root,directory,args,cwd,variables,value('input')!==undefined?input:undefined);
  }
  need(id&&p[3]&&p.length===4,'INVALID_INPUT','Use books index-import BOOK FILE.');
  need(!/^my-[a-f0-9]{16}$/.test(id),'IMPORTED_BOOK_INDEX_DISABLED','Imported books use generated local story cards; use books cards, then books index.');
  outputOutside(root,directory);
  const books=context.localBooks||new LocalBooks(root),book=await books.book(selectionSchema.parse({bookId:id,theme:'原典故事'}));
  need(book,'BOOK_NOT_FOUND','This book is unavailable in the local collection.');
  try{return await installStoryIndex(directory,book,path.resolve(context.cwd||process.cwd(),p[3]));}
  catch(error){if(error instanceof ReaderError)throw new CliCommandError('INVALID_STORY_INDEX',error.message);throw error;}
 }
 if(command==='books'&&action==='search'){
  need(p.length<=4&&value('query')===undefined,'INVALID_INPUT','Use books search QUERY [BOOK]. Quote a query containing spaces.');
  const query=id?.trim(),limit=Number(value('limit')??10);
  need(query&&query.length<=200,'QUERY_REQUIRED','Specify a query of 1 to 200 characters.');
  need(Number.isInteger(limit)&&limit>=1&&limit<=42,'INVALID_LIMIT','Use --limit between 1 and 42.');
  const books=context.localBooks||new LocalBooks(root),vectors=compatibleClassicsVectors(root,locations.settings);
  const search=applicationStorySearch(root,directory,()=>books,fetch,vectors);
  const manual=p[3]?null:await search.indexedBooks();
  const indexed=manual;
  need(p[3]||manual||await search.hasBundledCards(),'SEARCH_INDEX_UNAVAILABLE','No readable story index.');
  const bookId=p[3]||(indexed?.length===1?indexed[0]:undefined);
  need(bookId&&bookId.length<=100,'BOOK_ID_REQUIRED','Specify a book for this index.');
  const book=await books.book(selectionSchema.parse({bookId,theme:'原典故事'}));
  need(book,'BOOK_NOT_FOUND','This book is unavailable in the local collection.');
  const ranges=await search.lookupHits(book,query,context.signal||new AbortController().signal);
  need(ranges,'SEARCH_INDEX_UNAVAILABLE','No readable story index for this book edition.');
  const results=[];
  const lines=[];
  for(const [index,{source,title}] of ranges.entries()){
   try{
    const original=books.resolve(book,source),chars=Array.from(original.text);
    results.push({rank:index+1,source,sourceLabel:original.title,sourceUrl:original.url,excerpt:chars.slice(0,320).join(''),truncated:chars.length>320});
    if(v.brief&&!v.json)lines.push(`${index+1}. ${title.replace(/\s+/gu,' ')||'无标题'} · ${original.title}`);
    if(results.length===limit)break;
   }catch(error){if(!(error instanceof ReaderError))throw error;}
  }
  if(v.brief&&!v.json){
   return {text:[`《${book.title}》 · ${query} · ${results.length} 条结果`,...lines].join('\n')+'\n'};
  }
  return {bookId:book.id,bookTitle:book.title,edition:book.edition,query,results};
 }
 if(command==='restore'){need(action&&value('data-dir'),'RESTORE_TARGET_REQUIRED','restore BACKUP requires explicit --data-dir NEW_DIRECTORY.');outputOutside(root,directory);const manifest=restoreAndUpgradeLibrary(path.resolve(action),directory,root);return {restored:true,path:directory,files:manifest.files.length,started:false};}
 if(command==='diagnostics'){
  const output=value('output')||action;need(output,'OUTPUT_REQUIRED','Specify --output NEW_FILE.');outputOutside(root,path.resolve(output));need(!containsPath(directory,path.resolve(output)),'PRIVATE_OUTPUT_REQUIRED','Diagnostic output must be outside the library.');
  await writeFile(path.resolve(output),JSON.stringify(diagnosticReport(directory,appVersion),null,2)+'\n',{flag:'wx',mode:0o600});return {path:path.resolve(output)};
 }
 // 导出在同一只读快照中取数，可与正在使用书库的桌面或制作服务并行。
 if(command==='preview'||command==='export'){
  need(action&&uuid(action),'STORY_ID_REQUIRED','Specify a story UUID.');
  const output=value('output');need(output,'OUTPUT_REQUIRED','Specify --output NEW_FILE.');
  outputOutside(root,path.resolve(output));need(!containsPath(directory,path.resolve(output)),'PRIVATE_OUTPUT_REQUIRED','Export outside the private library.');
  need(existsSync(path.join(directory,'shiqu.sqlite')),'LIBRARY_NOT_FOUND','No saved library to export.');
  const app=createApplication({root,dataDirectory:directory,variables:{SHIQU_AI_PROVIDER:'readonly'},commandOnly:true,exportOnly:true});
  try{
   const session=await api(app,'GET',`sessions/${action}/export`);
   const {exportLocalStory}=await import('./story-export.ts');
   return await exportLocalStory(root,app,session,{output,format:value('format')||'zip',preview:command==='preview',includePrompts:!!v['include-prompts'],allowUnsigned:!!v['allow-unsigned']});
  }finally{await app.close();}
 }
 // Normal commands share desktop/server automatic initialization; backup must never create an empty source.
 if(command==='backup')need(existsSync(path.join(directory,'shiqu.sqlite')),'LIBRARY_NOT_FOUND','Cannot back up a library without an existing database.');
 if(context.serviceClient){
  const {callCliService}=await import('./cli-service.ts');
  let environmentFallback=usesCliGeneration(command,action)?windowsCliProviderFallback(variables,locations.library):undefined;
  if(environmentFallback&&existsSync(locations.settings)){
   let store:SystemSettingsStore|undefined;
   try{
    store=new SystemSettingsStore(locations.settings,locations.library,{existingOnly:true});
    if(!canUseWindowsCliFallback(store.providerConfiguration()))environmentFallback=undefined;
   }catch{environmentFallback=undefined;}
   finally{store?.close();}
  }
  const result=await callCliService(root,directory,args,cwd,variables,value('input')!==undefined?input:undefined,undefined,environmentFallback);
  return command==='init'?{...(result as object),path:directory}:result;
 }
 const release=context.host?()=>{}:await ownDesktopData(directory);
 let removeDiagnostics=()=>{},app:Application|undefined;
 try{if(!context.host?.application)removeDiagnostics=installDiagnostics(directory);}catch(error){release();throw error;}
 const running=command==='run'||command==='stories'&&action==='run',cardTask=command==='books'&&action==='cards'&&!v.estimate,indexTask=command==='books'&&action==='index',taskSignal=cardTask||indexTask,target=command==='run'?action:id;
 const until=value('until')||'completed',timeout=Number(value('timeout')||900);let timer:ReturnType<typeof setTimeout>|undefined;
 const abort=new AbortController(),shared=context.host?.application;
 const offerRun=running&&!shared?context.host?.offerRun:undefined;
 let activeRun:ActiveCliRun|undefined;
 let timedOut=false,runScope:CliStoryScope|undefined;
 let runOutcome:'restore'|'release'|'hold'='restore',resumesAfterRestart=false,dispatchGranted=false;
 const progress=context.progress||((line:string)=>{process.stderr.write(line);});
 const checkTaskCancellation=(error:unknown)=>{
  if(!abort.signal.aborted)throw error;
  if(context.signal?.reason===serviceStopReason)throw new CliCommandError('INTERRUPTED','The library service stopped; saved book work is retained.',130);
 };
 // 用户中断或超时保留等待；服务停止中断的全量运行释放等待，重启后由调度器按原授权续跑。
 const interrupt=()=>{
  // 先撤回接入资格。请求和离开故事都可能异步收尾，已中断的应用不能再交给桌面。
  if(activeRun)offerRun?.();
  if(runScope){
   runScope.setPermission('none');
   // 只有已通过校验、获准派发的全量运行释放等待；校验前被停服中断时保留原等待。
   const stopping=context.signal?.reason===serviceStopReason;
   resumesAfterRestart=dispatchGranted&&!timedOut&&until==='completed'&&stopping;
   runOutcome=stopping&&!dispatchGranted?'restore':resumesAfterRestart?'release':'hold';
  }
  if(!shared&&!activeRun?.adopted&&!activeRun?.pending){
   if(offerRun)app?.interruptWork();else app?.stopGeneration();
   void Promise.all([stopCodexProcesses(),stopClaudeProcesses()]);
  }
  abort.abort();
 };
 try{
  if(command==='backup'){
   need(action,'BACKUP_PATH_REQUIRED','Specify a new backup directory.');
   const target=resolve(action);outputOutside(root,target);
   const resume=context.host?.pauseForBackup?.();
   try{
    const manifest=createLibraryBackup(directory,target,appVersion,root);
    return {path:target,files:manifest.files.length,verified:true};
   }finally{resume?.();}
  }
  let effective:Record<string,string|undefined>={...withoutProviderVariables(variables),SHIQU_AI_PROVIDER:'readonly'};
  const resolveGeneration=!shared&&usesCliGeneration(command,action)&&!context.generation;
  const hasSavedSettings=resolveGeneration&&existsSync(locations.settings);
  if(resolveGeneration){
   const environmentFallback=windowsCliProviderFallback(variables,locations.library);
   if(hasSavedSettings){
    const store=new SystemSettingsStore(locations.settings,locations.library,{existingOnly:true});
    try{effective=effectiveProviderVariables(store,variables,{cliDefault:true,environmentFallback});}finally{store.close();}
   }else if(environmentFallback)effective={...effective,...environmentFallback};
   else if(process.platform!=='win32')effective={...effective,...settingsVariables({...defaultSystemSettings(locations.library),provider:'codex'},'')};
  }
  if(running){need(target&&uuid(target),'STORY_ID_REQUIRED','run requires a story UUID.');need(['candidates','prepared','reviewed','completed'].includes(until),'INVALID_UNTIL','Use candidates|prepared|reviewed|completed.');need(Number.isFinite(timeout)&&timeout>0&&timeout<=86400,'INVALID_TIMEOUT','Timeout must be between 0 and 86400 seconds.');}
  const transport:typeof fetch=(url,options)=>fetch(url,{...options,signal:options?.signal?AbortSignal.any([options.signal,abort.signal]):abort.signal});
  const savedSnapshotVariables=hasSavedSettings?(snapshot:ModelSnapshot)=>{
   const store=new SystemSettingsStore(locations.settings,locations.library,{existingOnly:true});
   try{return snapshotCredentials(snapshot,effective,store);}finally{store.close();}
  }:undefined;
  // 可接入的应用自带停服信号，不能把它的网络请求永久绑定在这条命令的中断信号上。
  const application=shared||createApplication({
   root,dataDirectory:directory,classicsSettings:locations.settings,variables:effective,snapshotVariables:savedSnapshotVariables,
   transport:offerRun?undefined:transport,providerVariables:offerRun?()=>effective:undefined,generation:context.generation,commandOnly:!running,
   production:{autoStart:false,targetSessionId:running?target:undefined,portraitOnly:running,stopBeforeImages:running&&until!=='completed'},
  });
  app=context.host?{...application,handle:request=>application.handle(request,true)}:application;
  if(running||taskSignal){
   if(!context.host){process.once('SIGINT',interrupt);process.once('SIGTERM',interrupt);}
   context.signal?.addEventListener('abort',interrupt,{once:true});
   if(context.signal?.aborted)interrupt();
  }
  if(context.localBooks)app.services.localBooks=context.localBooks;
  if(command==='init')return {initialized:true,path:directory,started:false};
  if(command==='status')return diagnosticReport(directory,appVersion);
  if(command==='books'&&(!action||action==='imported')){
   const imported=(await api(app,'GET','books/imported')).books;
   const books=[...readerBooks,...imported];
   if(action==='imported')return {books:imported};
   if(action===undefined)return {books};
  }
  if(command==='catalog'){
   const imported=(await api(app,'GET','books/imported')).books;
   return {books:[...readerBooks,...imported],themes,styles:artStyles.map(({prompt,...style})=>style),styleGroups:artStyleGroups};
  }
  if(command==='books'&&action==='contents'){need(id,'BOOK_ID_REQUIRED','Specify a book ID.');return await api(app,'GET',`books/${encodeURIComponent(id)}/contents?q=${encodeURIComponent(value('query')||'')}`);}
  if(command==='books'&&action==='import'){
   need(!!value('title'),'TITLE_REQUIRED','Use books import FILE|URL... --title TITLE --accept-rights.');need(v['accept-rights'],'RIGHTS_ACCEPTANCE_REQUIRED','Confirm the right to store and use these sources with --accept-rights.');need(p.length>=3,'IMPORT_SOURCE_REQUIRED','Provide one or more local files or HTTP(S) URLs.');
   const result=await importSources(app,p.slice(2),{title:value('title'),author:value('author'),era:value('era'),sourceNote:value('source-note'),license:value('license'),acceptRights:true},value('encoding'),cwd);
   return {id:result.draft.id,title:result.draft.title,status:'structuring',sources:result.preview?.manifest?.sources?.length||0,chapters:result.preview?.chapters?.length||0,structure:result.preview};
  }
  if(command==='books'&&action==='structure'){
   need(id&&/^my-[a-f0-9]{16}$/.test(id),'BOOK_ID_REQUIRED','Specify an import draft ID.');const route=`books/imported/${encodeURIComponent(id)}/structure`;
   return value('input')!==undefined||context.input!==undefined?await api(app,'PUT',route,input):await api(app,'GET',route);
  }
  if(command==='books'&&action==='confirm'){
   need(id&&/^my-[a-f0-9]{16}$/.test(id),'BOOK_ID_REQUIRED','Specify an import draft ID.');return await api(app,'POST',`books/imported/${encodeURIComponent(id)}/confirm`,{});
  }
  if(command==='books'&&action==='cards'){
   need(id&&/^my-[a-f0-9]{16}$/.test(id),'BOOK_ID_REQUIRED','Specify an imported book ID.');
   if(v.estimate){need(!v['retry-failed'],'INVALID_INPUT','--retry-failed applies only when running cards.');return await api(app,'GET',`books/imported/${encodeURIComponent(id)}/cards/estimate`);}
   need(value('encoding')===undefined,'INVALID_INPUT','--encoding applies only to books import.');
   context.host?.prepareCliGeneration?.();
   try{const result=await streamApi(app,`books/imported/${encodeURIComponent(id)}/cards`,{retryFailed:!!v['retry-failed']},abort.signal,event=>{if(event.type==='progress')progress(`\r故事卡 ${event.progress?.status||''} · ${event.progress?.chapters?.filter((chapter:any)=>chapter.status==='done').length||0}/${event.progress?.chapters?.length||0} 章`);});progress('\n');return result;}
   catch(error){checkTaskCancellation(error);await api(app,'POST',`books/imported/${encodeURIComponent(id)}/cards/cancel`,{});const current=await api(app,'GET',`books/imported/${encodeURIComponent(id)}/cards`);progress('\n');return {cancelled:true,progress:current.progress};}
  }
  if(command==='books'&&action==='index'){
   need(id&&/^my-[a-f0-9]{16}$/.test(id),'BOOK_ID_REQUIRED','Specify an imported book ID.');
   try{const result=await streamApi(app,`books/${encodeURIComponent(id)}/embedding-index`,{},abort.signal,event=>{if(event.type==='progress')progress(`\r向量索引 ${event.completed||0}/${event.total||0}`);});progress('\n');return result;}
   catch(error){checkTaskCancellation(error);progress('\n');return {cancelled:true};}
  }
  if(command==='books'&&action==='remove'){
   need(id&&/^my-[a-f0-9]{16}$/.test(id),'BOOK_ID_REQUIRED','Specify an imported book ID.');need(v.yes,'CONFIRMATION_REQUIRED','Deleting the original, cards, vectors and generation cache requires --yes.');return await api(app,'DELETE',`books/imported/${encodeURIComponent(id)}`);
  }
  if(command==='books'&&action==='reimport'){
   need(id&&/^my-[a-f0-9]{16}$/.test(id),'BOOK_ID_REQUIRED','Specify an imported book ID.');
   if(value('draft-id')!==undefined){
    const draftId=value('draft-id');need(p.length===3&&draftId&&/^my-[a-f0-9]{16}$/.test(draftId),'DRAFT_ID_REQUIRED','Use books reimport BOOK_ID --draft-id DRAFT_ID --input reviewed-structure.json.');
    need(value('input')!==undefined||context.input!==undefined,'STRUCTURE_REVIEW_REQUIRED','Inspect the draft with books structure DRAFT_ID, then provide its reviewed {chapters:[...]} structure with --input.');
    await api(app,'PUT',`books/imported/${encodeURIComponent(draftId)}/structure`,input);return await api(app,'POST',`books/imported/${encodeURIComponent(id)}/replace`,{draftId});
   }
   need(p.length>=4,'IMPORT_SOURCE_REQUIRED','Use books reimport BOOK_ID FILE|URL... --accept-rights, then review the returned draft structure.');need(v['accept-rights'],'RIGHTS_ACCEPTANCE_REQUIRED','Confirm the right to store and use replacement sources with --accept-rights.');
   const current=await api(app,'GET',`books/imported/${encodeURIComponent(id)}`),metadata={title:value('title')||current.title,author:value('author')??current.author,era:value('era')??current.era,sourceNote:value('source-note')??current.sourceNote,license:value('license')??current.license,acceptRights:true};
   const result=await importSources(app,p.slice(3),metadata,value('encoding'),cwd),draftId=result.draft.id;
   if(value('input')===undefined&&context.input===undefined)return {id,title:metadata.title,status:'review-required',draftId,sources:result.preview?.manifest?.sources?.length||0,chapters:result.preview?.chapters?.length||0,structure:result.preview,message:`检查草稿：books structure ${draftId}；替换时提供已检查的结构：books reimport ${id} --draft-id ${draftId} --input reviewed-structure.json`};
   await api(app,'PUT',`books/imported/${encodeURIComponent(draftId)}/structure`,input);return await api(app,'POST',`books/imported/${encodeURIComponent(id)}/replace`,{draftId});
  }
  if(command==='api'){
   const route=(p[2]||'').replace(/^\/?(?:api\/)?reader\//,'');need(action&&apiAllow(action.toUpperCase(),route),'EXECUTION_REQUIRED','Only allowlisted non-inference reader actions are supported; use run for generation.');
   const data={...(input as any)};if(action.toUpperCase()==='POST'&&(route==='sessions'||/\/(setup|revisions|recover|review-override|reselection|production-control)$/.test(route)))data.requestId??=requestId;
   return await api(app,action.toUpperCase(),route,['GET','HEAD'].includes(action.toUpperCase())?undefined:data);
  }
  if(running){
   if(abort.signal.aborted)throw new CliCommandError('INTERRUPTED','Run interrupted before dispatch.',130);
   if(context.host){
    try{runScope=await app.services.production?.beginCliRun?.(app.services.ownerId,target!,until==='completed');}
    catch(error){if(error instanceof ReaderError)throw new CliCommandError('CONFLICT',error.message);throw error;}
    if(abort.signal.aborted){interrupt();throw new CliCommandError('INTERRUPTED',resumesAfterRestart?'Run interrupted because the library service stopped; production resumes when it restarts.':'Run interrupted before dispatch.',130,{resumesAfterRestart});}
   }
   const current=await api(app,'GET',`sessions/${target}/current`);let initial=await api(app,'GET',`sessions/${target}`);need(current.id===target&&!initial.superseded,'SUPERSEDED_VERSION','Use the current family version.');
    // 校验读取期间被中断：按中断返回并保留原等待，不再继续后续判定。
    if(abort.signal.aborted)throw new CliCommandError('INTERRUPTED','Run interrupted before dispatch.',130,{resumesAfterRestart:false});
   // 已保存的修订等待明确的「继续制作」：run 不会隐式继续。
   if(initial.lifecycle?.continuation??initial.awaitingContinue)return {reason:'continue_required',session:initial};
   if((initial.lifecycle?.control??initial.generationControl)!=='active')return {reason:'paused',session:initial};
   const boundary=(snapshot:any)=>{
    if(snapshot.lifecycle?.preparationRefresh==='pending')return null;
    if(snapshot.lifecycle?.phase==='completed'||!snapshot.lifecycle&&snapshot.state==='completed')return 'completed';
    if(until==='reviewed'&&snapshot.lifecycle?.review==='approved')return 'reviewed';
    if(until==='prepared'&&snapshot.lifecycle?.phase!=='preparation'){
     if(snapshot.intake?.phase==='confirmed')return 'already_prepared';
     if(snapshot.frameRecommendation)return 'prepared';
    }
    return until==='candidates'&&snapshot.intake?.selected?'already_selected':null;
   };
   const reached=boundary(initial);
   if(reached==='reviewed'||reached==='completed'&&initial.state!=='failed'){
    runOutcome=reached==='reviewed'?'hold':'release';
    return {reason:reached,session:initial};
   }
   if(initial.lifecycle?.service==='unconfigured'&&context.host?.prepareCliGeneration?.()){
    initial=await api(app,'GET',`sessions/${target}`);
   }
   if(!initial.lifecycle||initial.lifecycle.service==='unconfigured'){
    const status=await app.services.generation.status();
    if(!status.configured)throw new CliCommandError('PROVIDER_UNAVAILABLE',status.message||'Provider is not ready.',2,{lifecycle:initial.lifecycle});
   }
   const serviceBlocked=(snapshot:any)=>snapshot.lifecycle&&(['production','preparation'].includes(snapshot.lifecycle.phase)||snapshot.lifecycle.preparationRefresh==='pending')&&snapshot.lifecycle.service!=='available';
   if(initial.state==='failed'||serviceBlocked(initial)||preparationRefreshFault(initial))return {reason:'blocked',session:initial};
   if(reached){runOutcome='hold';return {reason:reached,session:initial};}
   if(until==='candidates')need(initial.intake,'BOUNDARY_UNAVAILABLE','Candidates require an intake story.');
   if(until==='prepared'&&!initial.intake&&initial.lifecycle?.preparationRefresh!=='pending')need(initial.selection.narrativeDetail&&initial.selection.length!=='auto','BOUNDARY_UNAVAILABLE','This legacy story has no preparation gate; use --until reviewed or completed.');
   if(abort.signal.aborted)throw new CliCommandError('INTERRUPTED','Run interrupted before dispatch.',130,{resumesAfterRestart:false});
   runScope?.setPermission(until==='completed'?'all':'text');dispatchGranted=true;
   timer=setTimeout(()=>{timedOut=true;interrupt();},timeout*1000);
   if(offerRun){
    activeRun={application,removeDiagnostics,adopted:false};
    offerRun(activeRun);
   }
   const viewerId=randomUUID();app.startGeneration();let snapshot=initial;
   try{
    while(!abort.signal.aborted){
     snapshot=await app.services.production!.request(app.services.ownerId,target!,viewerId,0,false);
     if(abort.signal.aborted)break;
     const intake=snapshot.intake;
     const dagReview=until==='reviewed'?snapshot.lifecycle?.review:null;
     const reached=boundary(snapshot);
     const reason=(snapshot.lifecycle?.version==='superseded'||snapshot.superseded)?'superseded'
      :(snapshot.lifecycle?.continuation??snapshot.awaitingContinue)?'continue_required'
      :(snapshot.lifecycle?.control??snapshot.generationControl)!=='active'?'paused'
      :reached==='reviewed'?'reviewed'
      :snapshot.state==='failed'||serviceBlocked(snapshot)||preparationRefreshFault(snapshot)?'blocked'
      :reached||(until==='candidates'&&intake?.batches.some((batch:any)=>batch.stories.length)?'candidates'
       :intake?.phase==='confirming'?'prepared':intake?.phase==='choosing'&&intake.search.state!=='searching'?'choice':dagReview==='attention'?'blocked':null);
     if(reason){runOutcome=reason==='completed'?'release':'hold';return {reason,session:snapshot};}await delay(80,undefined,{signal:abort.signal}).catch(()=>{});
    }
    throw new CliCommandError(timedOut?'TIMEOUT':'INTERRUPTED',timedOut?'Run timed out; saved checkpoints are retained.':resumesAfterRestart?'Run interrupted because the library service stopped; production resumes when it restarts.':'Run interrupted; saved checkpoints are retained.',timedOut?5:130,{session:snapshot,resumesAfterRestart});
   }finally{runScope?.finish(runOutcome);await app.services.production!.leave(app.services.ownerId,target!,viewerId);}
  }
  need(command==='stories','UNKNOWN_COMMAND','Use help --json for available commands.');
  if(action==='list')return await api(app,'GET','sessions');
  if(action==='create'){
   const data=input as any;
   if(Object.hasOwn(data,'original')){
    need(!v['no-intake'],'INVALID_INPUT','Manuscript stories use the preparation and confirmation flow.');
    return {requestId,session:await api(app,'POST','sessions',{...data,requestId})};
   }
   const selection=selectionSchema.parse(data.selection||data);
   return {requestId,session:await api(app,'POST','sessions',{requestId,selection,intake:data.intake??!v['no-intake']})};
  }
  need(id&&uuid(id),'STORY_ID_REQUIRED','Specify a story UUID.');
  if(action==='copy'||action==='copy-images'){
   const source=value('from-data-dir');need(source,'SOURCE_REQUIRED','Specify --from-data-dir SOURCE_LIBRARY.');
   if(action==='copy-images'){
    need(!v.draft&&(input as any).draft===undefined,'INVALID_INPUT','--draft applies only to text copy.');
    const sourceId=(input as any).sourceId;need(typeof sourceId==='string'&&uuid(sourceId),'SOURCE_REQUIRED','Specify sourceId in JSON input.');
    const current=await api(app,'GET',`sessions/${id}`);
    try{return {session:await copySavedStory(app,root,directory,resolve(source),sourceId,id,current.selection.artStyle,{images:true,existing:true})};}
    catch(error){if(error instanceof ReaderError)throw new CliCommandError(error.status===409?'CONFLICT':'COPY_FAILED',error.message,error.status>=500?4:2,{storyId:id});throw error;}
   }
   const draft=(input as any).draft;
   need(draft===undefined||typeof draft==='boolean','INVALID_INPUT','draft must be a boolean.');
   need(!v.draft||draft!==false,'INVALID_INPUT','draft conflicts with --draft.');
   const copyDraft=draft??!!v.draft;
   const choice=(input as any).copyImages;
   need(choice===undefined||typeof choice==='boolean','INVALID_INPUT','copyImages must be a boolean.');
   need(!(v['copy-images']&&v['no-copy-images']),'INVALID_INPUT','Choose --copy-images or --no-copy-images.');
   const flag=v['copy-images']?true:v['no-copy-images']?false:undefined;
   need(choice===undefined||flag===undefined||choice===flag,'INVALID_INPUT','copyImages conflicts with the command-line image choice.');
   try{return {requestId,session:await copySavedStory(app,root,directory,resolve(source),id,requestId,(input as any).artStyle,{images:choice??flag,draft:copyDraft})};}
   catch(error){if(error instanceof ReaderError)throw new CliCommandError(error.status===409?'CONFLICT':'COPY_FAILED',error.message,error.status>=500?4:2,{requestId});throw error;}
  }
  const route=`sessions/${id}`,data={...(input as any)};
  if(['get','current','revisions','prompts','review-history','source'].includes(action))return await api(app,'GET',route+(action==='get'?'':'/'+action));
  if(action==='rename')return await api(app,'POST',route+'/title',{title:value('title')||data.title});
  if(action==='delete')return await api(app,'DELETE',`library/${id}`);
  if(['restore','favorite','reference'].includes(action))return await api(app,'POST',`library/${id}/${action}`,data);
  if(action==='work'){
   const result=await api(app,'POST',route+'/host-work/refresh',{requestId}) as {steps:HostPrompt[];reason?:string;completed?:true};
   const media=app.services.media;
   return {...result,steps:await Promise.all(result.steps.map(async step=>({...step,referenceFiles:media instanceof FileMedia?
    await Promise.all(step.references.map(key=>media.localFile(key))):[]})))};
  }
  if(action==='submit'){
   const work=value('work'),hash=value('hash'),model=value('model'),image=value('image');
   need(work&&hash&&model&&supplied,'HOST_SUBMIT_REQUIRED','Use --work ID --hash HASH --model MODEL --request-id UUID.');
   const fromJSON=value('input')!==undefined||context.input!==undefined;
   need(!!image!==fromJSON,'HOST_RESULT_REQUIRED','Supply either --input result.json or --image FILE.');
   const metadata={requestId,work,hash,model};
   if(!image)return await api(app,'POST',route+'/host-work',{...metadata,result:input});
   const filename=resolve(image);
   need((await stat(filename)).size<=hostImageLimit,'INPUT_TOO_LARGE','Host images cannot exceed 12 MiB.');
   const form=new FormData();
   for(const [name,value] of Object.entries(metadata))form.set(name,value);
   form.set('image',new Blob([await readFile(filename)]),path.basename(filename));
   return await api(app,'POST',route+'/host-work',form);
  }
  if(['pause','resume','stop','continue','reprepare'].includes(action))return {requestId,session:await api(app,'POST',route+'/production-control',{requestId,action,...(v.paused?{paused:true}:{})})};
  if(['retry','override'].includes(action)){
   const faultId=data.faultId;
   need(faultId,'FAULT_ID_REQUIRED','Choose a current faultId from stories get.');return {requestId,session:await api(app,'POST',route+(action==='retry'?'/recover':'/review-override'),{requestId,faultId,...(action==='override'&&data.ending!==undefined?{ending:data.ending}:{})})};
  }
  if(action==='edit'){
   need(typeof data.token==='string'&&data.token,'TOKEN_REQUIRED','Read stories revisions ID and submit its token with changes.');
   const revision={requestId,token:data.token,changes:data.changes||Object.fromEntries(Object.entries(data).filter(([key])=>!['token','paused','requestId'].includes(key))),paused:data.paused??false};
   const cover=value('cover');
   if(!cover)return {requestId,session:await api(app,'POST',route+'/revisions',revision)};
   const file=resolve(cover),info=await stat(file).catch(()=>null);
   need(info?.isFile()&&info.size>0&&info.size<=revisionCoverMaxBytes,'INVALID_COVER','Choose a local PNG, JPEG or WebP image up to 12 MiB.');
   const form=new FormData();form.set('revision',JSON.stringify(revision));form.set('cover',new Blob([await readFile(file)]),path.basename(file));
   return {requestId,session:await api(app,'POST',route+'/revisions',form)};
  }
  if(action==='reselect')return {requestId,session:await api(app,'POST',route+'/reselection',{requestId})};
  if(['replace','cancel-reselection'].includes(action)){need(p[3]&&uuid(p[3]),'DRAFT_ID_REQUIRED','Specify a reselection draft UUID.');return await api(app,action==='replace'?'POST':'DELETE',route+'/reselection/'+p[3],action==='replace'?{...data,requestId}:undefined);}
  if(['setup','search','choose','confirm'].includes(action)){
   const generation=data.generation??(value('generation')===undefined?undefined:Number(value('generation')));need(Number.isInteger(generation)&&generation>=0,'GENERATION_REQUIRED','Read stories get ID and retain its intake.generation for this request and replay.');
   const session=await api(app,'GET',route);const settings={artStyle:session.selection.artStyle,artStylePrompt:session.selection.artStylePrompt,productionPrompt:session.selection.productionPrompt||'',acceptancePrompt:session.selection.acceptancePrompt||'',narrativeDetail:session.selection.narrativeDetail||'balanced',length:session.selection.length,...(session.intake?.draft||{})};
   const {draftToken,...flatSettings}=Object.fromEntries(Object.entries(data).filter(([key])=>!['generation','requestId'].includes(key)));
   const overrides=data.settings||flatSettings;
   const change=action==='setup'?data:action==='search'?{action:'search',title:value('title')||data.title||''}:action==='choose'?{action:'choose',batch:Number(value('batch')??data.batch??0),index:Number(value('index')??data.index??0),...(data.settings?{settings:data.settings}:{})}:{action:'confirm',draftToken,settings:{...settings,...overrides,...artStyleSettings(settings,overrides)}};
   return {requestId,session:await api(app,'POST',route+'/setup',{...change,requestId,generation})};
  }
  throw new CliCommandError('UNKNOWN_COMMAND','Use help --json for available commands.');
 }catch(error){
  // 运行被中断后，后续读取因停服被拒等错误按中断返回，回执说明是否在重启后续跑。
  const settled=error instanceof CliCommandError&&['INTERRUPTED','TIMEOUT'].includes(error.code);
  if(running&&abort.signal.aborted&&!settled)throw new CliCommandError(timedOut?'TIMEOUT':'INTERRUPTED',timedOut?'Run timed out; saved checkpoints are retained.':'Run interrupted; saved checkpoints are retained.',timedOut?5:130,{resumesAfterRestart});
  throw error;
 }finally{
  if(activeRun)offerRun?.();
  runScope?.finish(runOutcome);
  if(timer)clearTimeout(timer);process.off('SIGINT',interrupt);process.off('SIGTERM',interrupt);context.signal?.removeEventListener('abort',interrupt);
  if(activeRun?.pending)await activeRun.pending;
  try{if(app&&!shared&&!activeRun?.adopted){
   if(offerRun)app.interruptWork();else app.stopGeneration();
   abort.abort();
   // 短时服务按命令打开应用。等待故事卡或索引取消后完成清理，再允许下一条命令或桌面接入。
   if(taskSignal)await app.drainForStop(()=>false).settled;
   if(running)await Promise.all([stopCodexProcesses(),stopClaudeProcesses()]);
   await app.close();
  }}finally{if(!activeRun?.adopted)removeDiagnostics();await release();}
 }
}
export function cliFailure(error:unknown){
 const known=error instanceof CliCommandError,skillCode=(error as NodeJS.ErrnoException)?.code,code=known?error.code:typeof skillCode==='string'&&/^SKILL_[A-Z_]+$/.test(skillCode)?skillCode:(error as NodeJS.ErrnoException)?.code==='EEXIST'?'TARGET_EXISTS':(error as Error)?.message==='DATA_BUSY'?'LIBRARY_BUSY':(error as Error)?.name==='ZodError'?'INVALID_INPUT':'COMMAND_FAILED';
 const message=known?error.message:code==='TARGET_EXISTS'?'Output already exists.':code==='LIBRARY_BUSY'?'Stop all services using this library and retry.':code==='INVALID_INPUT'?'Input does not match the production schema.':/^(EXPORT_|BACKUP_|SKILL_|LIBRARY_UPGRADE_REQUIRED|LIBRARY_NEWER_SCHEMA)/.test((error as Error)?.message||'')?(error as Error).message:'Command failed; check paths, provider configuration and diagnostics.';
 return {code,message,exitCode:known?error.exitCode:1,...(known&&error.details?{details:error.details}:{})};
}
export async function routeHeadless(root:string,args:string[],context:Pick<Context,'skillRuntime'>={}){
 if(!commandNames.has(args[0])&&!(args[0]&&!args[0].startsWith('-'))&&!(args.includes('--json')&&args.includes('--help')))return false;
 const saved={log:console.log,info:console.info,warn:console.warn};
 console.log=console.info=console.warn=(...values:unknown[])=>console.error(...values);
 try{const data=await executeHeadless(root,args[0]?.startsWith('-')?['help',...args]:args,{...context,serviceClient:true});const plainText=args[0]==='skill'&&args[1]==='show'||args[0]==='books'&&args[1]==='search'&&args.includes('--brief')&&!args.includes('--help');process.stdout.write(plainText&&!args.includes('--json')?(data as {text:string}).text:JSON.stringify({schemaVersion:1,ok:true,data})+'\n');}
 catch(error){
  const {exitCode,...failure}=cliFailure(error);
  process.stdout.write(JSON.stringify({schemaVersion:1,ok:false,error:failure})+'\n');process.exitCode=exitCode;
 }finally{Object.assign(console,saved);}return true;
}
