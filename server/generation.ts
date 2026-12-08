import {beforePaidSend,recordPaidResponse,readDrawingReference} from './paid-dispatch.ts';
// Select a complete provider explicitly; subscription mode never falls back to API billing.
import {formatSystemPrompt} from '../lib/reader-prompt-format.ts';
import {promptRecord} from '../lib/reader-prompt-records.ts';
import {discoveryCall} from '../lib/reader-discovery-call.ts';
import {createOpenAIProvider,createDeepSeekProvider,createHttpTextProvider} from './openai-provider.ts';
import {preparesSelectedStory,frameRecommendationOutputSchema,frameRecommendationOutputJson,frameRecommendationPrompt,frameRecommendationPayload} from '../lib/reader-frame-recommendation.ts';
import {configuredModels,makeGenerator,suggestStories,safeGeminiError,recommendStoryArt,matchStoryThemes,verifyStoryThemes} from '../lib/reader-gemini.ts';
import {ReaderError} from '../lib/reader-model.ts';
import {geminiGenerationTimeoutMs} from '../lib/reader-limits.ts';
import {codexGenerationTimeoutMs} from '../lib/codex-settings.ts';
import {choicesJson,suggestionSystemPrompt,imagePrompt,nativeImageInstructions,imageTypes,mediaType,storySource} from '../lib/reader-generation-contract.ts';
import {freshSuggestions,suggestionBatchSchema} from '../lib/reader-suggestions.ts';
import {saveStoryOriginal} from '../lib/reader-source-storage.ts';
import type {MediaStore} from '../lib/services.ts';
import type {ReaderProvider,ProviderStatus} from '../lib/reader-provider.ts';
import {ClaudeError,createClaudeRunner} from './claude-runner.ts';
import {CodexError,createCodexRunner} from './codex-runner.ts';
import type {CodexRunner} from './codex-runner.ts';
import {localChoicesJson,localScanJson,localCardsJson,localCardsOutputTokens,localCatalogOutputJson,localChoices,localReadingPrompt,localSuggestionPayload} from '../lib/reader-local-contract.ts';
import type {ThemeMatchProtocol,ThemeStory} from '../lib/reader-theme-match.ts';
import type {DiscoveryContext} from '../lib/reader-discovery-call.ts';
import {binaryThemeMatch,themeVerificationProtocol,themeMatchModel,themeMatchEffort} from '../lib/reader-theme-match.ts';
import {readerImageAsset,referenceImageKey} from '../lib/reader-image-assets.ts';
import {imageDimensions,matchesLandscapeImageRatio} from '../lib/reader-image-dimensions.ts';
import {storyboardGenerator} from '../lib/reader-storyboard.ts';
import {artRecommendationJson,artRecommendationSchema,selectedArtRecommendationPrompt,selectedArtRecommendationPayload} from '../lib/reader-art-recommendation.ts';
import {configuredTaskReasoning} from '../lib/reader-reasoning.ts';
import {cardsStoryLimit} from './story-token-budget.ts';

// 订阅提供方和宿主提交共用请求构造及严格的输出解析。
export function subscriptionText(
 run:CodexRunner['run'],
 book:Parameters<typeof storyboardGenerator>[0],
 efforts:Partial<ReturnType<typeof configuredTaskReasoning>>={},
){
 return {
  ...storyboardGenerator(book,async(task,instructions,payload,schema)=>{
   const input=JSON.stringify(payload);
   const result=await run({instructions,prompt:input,schema,timeoutMs:codexGenerationTimeoutMs,reasoningEffort:efforts[task]});
   return {value:JSON.parse(result.text),model:result.model,requestId:result.requestId,usage:result.usage,promptRecord:promptRecord(instructions,input,schema),reasoningEffort:result.reasoningEffort};
  }),
  async recommend(selection:Parameters<typeof frameRecommendationPayload>[0],_id:string,original:Parameters<typeof frameRecommendationPayload>[1],prepareRequirements=false){
   const instructions=frameRecommendationPrompt,prompt=JSON.stringify(frameRecommendationPayload(selection,original,prepareRequirements));
   const selected=preparesSelectedStory(selection,original),schema=frameRecommendationOutputJson(original,prepareRequirements,selected);
   const result=await run({instructions,prompt,schema,reasoningEffort:efforts.frames});
   return {value:frameRecommendationOutputSchema(original,prepareRequirements,selected).parse(JSON.parse(result.text)),model:result.model,requestId:result.requestId,usage:result.usage,promptRecord:promptRecord(instructions,prompt,schema),reasoningEffort:result.reasoningEffort};
  },
  async recommendArt(selection:Parameters<NonNullable<ReaderProvider['recommendArt']>>[0],original?:Parameters<NonNullable<ReaderProvider['recommendArt']>>[1]){
   if(!original?.localSource)throw new ReaderError(400,'请先选择已核对出处的故事。');
   const result=await run({instructions:selectedArtRecommendationPrompt,prompt:JSON.stringify(selectedArtRecommendationPayload(selection,original)),schema:artRecommendationJson,timeoutMs:codexGenerationTimeoutMs,reasoningEffort:efforts.art});
   return artRecommendationSchema.parse(JSON.parse(result.text));
  },
 };
}

function codexMessage(code:string){
 if(code==='INVALID_REASONING_EFFORT')return 'Codex 推理档位无效，请使用 low、medium、high、xhigh、max，或留空继承默认值。';
 if(code==='MODEL_UNAVAILABLE')return 'Codex 未采用指定的主题匹配模型，请检查 Luna 模型权限后重试。';
 if(code==='REASONING_EFFORT_UNAVAILABLE')return 'Codex 未采用指定推理档位，请检查 CLI 版本及模型支持后重试。';
 if(code==='CHATGPT_LOGIN_REQUIRED')return '请先运行 codex login，使用 ChatGPT 账号登录 Codex。订阅模式不会使用 API 密钥。';
 if(code==='UNSUPPORTED_PLATFORM')return 'Codex 订阅模式目前支持 macOS 和 Linux；Windows 请使用 OpenAI API、Gemini 或只读模式。';
 if(code==='CLI_UNAVAILABLE')return '未找到 Codex CLI。请安装 Codex，或在桌面控制台保存 Codex 路径。';
 if(code==='TIMEOUT')return 'Codex 生成等待超时，已保留前面的内容。可稍后重试。';
 if(code==='INVALID_OUTPUT')return 'Codex 返回的结果未通过格式或内容校验。已保留前面的内容。';
 if(code==='UNSAFE_CONFIGURATION')return 'Codex 的工具隔离配置不可用，请使用支持的 Codex 版本并检查设置。';
 if(code==='IMAGE_UNAVAILABLE'||code==='INVALID_IMAGE')return 'Codex 未返回有效图片。请检查订阅额度与图片生成权限后重试。';
 if(code==='INVALID_LANDSCAPE_RATIO')return 'Codex 未返回 3∶2 横版图片，已保存的画面可继续使用。请重试这一幅。';
 return 'Codex 暂时无法完成这一步，请检查订阅额度和登录状态。已保留前面的内容。';
}
export function safeCodexError(error:unknown){const code=error instanceof CodexError?error.message:'INVALID_OUTPUT';console.error('codex_generation_error',JSON.stringify({code}));return codexMessage(code);}
export function safeClaudeError(error:unknown){
 const code=error instanceof ClaudeError?error.message:'INVALID_OUTPUT';
 console.error('claude_generation_error',JSON.stringify({code}));
 if(code==='CLAUDE_LOGIN_REQUIRED'||code==='SUBSCRIPTION_REQUIRED')return '请运行 claude auth login，使用 Claude 订阅账号登录；不会使用 API 计费。';
 if(code==='CLI_UNAVAILABLE')return '未找到 Claude Code CLI，请安装或设置 CLAUDE_BIN。';
 if(code==='RATE_LIMITED')return 'Claude 订阅使用额度已达上限，请等待额度重置后重试；已保留进度，不会切换到 API 计费。';
 if(code==='TEXT_ONLY')return 'Claude Code 提供方仅支持文本；请在生图前停止。';
 if(code==='TIMEOUT')return 'Claude Code 生成等待超时，已保留前面的内容。';
 if(code==='UNSAFE_CONFIGURATION'||code==='UNEXPECTED_TOOL')return 'Claude Code 的工具隔离配置不可用，已停止本次调用。';
 return 'Claude Code 暂时无法完成这一步，请检查登录、模型和订阅额度；已保留进度。';
}
// Text work stays on SHIQU_AI_PROVIDER; an optional SHIQU_IMAGE_PROVIDER draws through the same production workflow.
export function createReaderProvider(variables:Record<string,string|undefined>,media:MediaStore,transport:typeof fetch,runner?:CodexRunner):ReaderProvider{
 const name=variables.SHIQU_AI_PROVIDER?.trim()||'gemini',imageName=variables.SHIQU_IMAGE_PROVIDER?.trim()||'';
 const text=createSingleProvider(name,variables,media,transport,runner);
 // Read-only has no image side, so its image setting is ignored rather than validated.
 if(name==='readonly'||!imageName||imageName===name)return text;
 if(!['gemini','codex','openai'].includes(imageName))throw Error('SHIQU_IMAGE_PROVIDER must be gemini, codex or openai');
 return withImageProvider(text,createSingleProvider(imageName,variables,media,transport,runner));
}
// Compose one provider from separate text and image providers. Image errors keep the image provider's safe messages.
export function withImageProvider(text:ReaderProvider,image:ReaderProvider):ReaderProvider{
 const imageErrors=new WeakSet<object>();
 const safeError=(error:unknown)=>error&&typeof error==='object'&&imageErrors.has(error)?image.safeError(error):text.safeError(error);
 return {
  ...text,
  generationTimeoutMs:phase=>(phase==='image'?image:text).generationTimeoutMs?.(phase)??null,
  async status(){
   const [textStatus,imageStatus]=await Promise.all([text.status(),image.status()]);
   const imageMessage=!imageStatus.configured?'图片服务：'+(imageStatus.message||'尚未配置，请检查图片服务的密钥或登录状态。'):undefined;
   const message=!textStatus.configured?textStatus.message:imageMessage,reason=!textStatus.configured?textStatus.reason:imageStatus.reason;
   return {...textStatus,configured:textStatus.configured&&imageStatus.configured,...(reason?{reason}:{}),imageProvider:imageStatus.provider as NonNullable<ProviderStatus['imageProvider']>,models:{text:textStatus.models.text,image:imageStatus.models.image},...(message?{message}:{})};
  },
  generator(){
   const generator=text.generator(),drawing=image.generator();
   return {...generator,safeError,async image(...args){
    try{return await drawing.image(...args);}
    catch(error){if(error&&typeof error==='object')imageErrors.add(error);throw error;}
   }};
  },
  safeError,
 };
}
function createSingleProvider(name:string,variables:Record<string,string|undefined>,media:MediaStore,transport:typeof fetch,runner?:CodexRunner):ReaderProvider{
 if(name==='readonly'){
  const unavailable=()=>{throw new ReaderError(503,'当前为只读模式，请使用本机或可信局域网地址打开「设置 → 生成服务与模型」。');};
  return {async status(){return {configured:false,provider:'readonly',models:{text:'',image:''},voiceEnabled:false};},suggestions:async()=>unavailable(),generator:()=>({plan:async()=>unavailable(),original:async()=>unavailable(),image:async()=>unavailable(),audio:async()=>unavailable(),reflection:async()=>unavailable(),reflectionCandidates:async()=>unavailable(),safeError:()=> '当前为只读模式，请先配置生成服务。'}),safeError:()=> '当前为只读模式，请先配置生成服务。'};
 }
 if(name==='openai')return createOpenAIProvider(variables,media,transport);
 if(name==='deepseek')return createDeepSeekProvider(variables,media,transport);
 if(name==='claude-api'||name==='local')return createHttpTextProvider(name,variables,media,transport);
 if(name!=='gemini'&&name!=='codex'&&name!=='claude')throw Error('SHIQU_AI_PROVIDER must be gemini, codex, claude, claude-api, local, openai, deepseek or readonly');
 const taskReasoningEfforts=configuredTaskReasoning(variables);
 if(name==='gemini'){
  const key=variables.GEMINI_API_KEY?.trim()||'',models=configuredModels(variables);
  const paidTransport:typeof fetch=async(input,options)=>{
   const paid=options?.method==='POST'&&typeof input==='string'&&/^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/[\w.-]+:generateContent$/.test(input);
   if(paid)beforePaidSend();
   return transport(input,options);
  };
  return {generationTimeoutMs:phase=>['recommend','plan','reflection','review','repair','restyle','image'].includes(phase)?geminiGenerationTimeoutMs:null,async status(){return {configured:!!key,provider:'gemini',models,voiceEnabled:false,taskReasoningEfforts,themeMatching:{model:models.text,reasoningEffort:themeMatchEffort}};},suggestions:(selection,excluded,localBook,reading)=>suggestStories(key,selection,models,paidTransport,excluded,localBook,taskReasoningEfforts,reading?.maxStories,reading),matchStories:(theme,stories,context)=>matchStoryThemes(key,theme,stories,models,paidTransport,context),verifyThemeStories:(theme,stories,context,evidence)=>verifyStoryThemes(key,theme,stories,models,paidTransport,context,evidence),async recommendArt(selection,original){if(!original?.localSource)throw new ReaderError(400,'请先选择已核对出处的故事。');return recommendStoryArt(key,selection,original,models,paidTransport,taskReasoningEfforts);},generator:()=>makeGenerator(key,media,models,paidTransport,taskReasoningEfforts,recordPaidResponse,readDrawingReference),safeError:safeGeminiError};
 }
 const claude=name==='claude',safeError=claude?safeClaudeError:safeCodexError,message=claude?(code:string)=>safeClaudeError(new ClaudeError(code)):codexMessage;
 const rawRunner=runner||(claude?createClaudeRunner(variables):createCodexRunner(variables)),cli:CodexRunner={status:()=>rawRunner.status(),run:job=>{
  const prepared={...job,instructions:formatSystemPrompt(job.instructions)};
  if(runner)beforePaidSend();
  return rawRunner.run(prepared);
 }},models=claude?{text:variables.CLAUDE_MODEL?.trim()||'opus',image:''}:{text:variables.CODEX_MODEL?.trim()||'codex-default',image:'codex-image-generation'};
 const matchingModel=claude?models.text:themeMatchModel;
 let cached:Promise<ProviderStatus>|undefined,expires=0;
 function book(selection:Parameters<ReaderProvider['suggestions']>[0]){
  const source=storySource(selection);
  if(source.isUrl)throw new ReaderError(400,`${claude?'Claude Code':'Codex'} 订阅模式请填写书名；网页 URL 来源请使用 Gemini 模式。`);
  return source.book;
 }
 const checkThemes=<T extends {matches:unknown[]}>(theme:string,stories:ThemeStory[],context:DiscoveryContext|undefined,contract:ThemeMatchProtocol<T>,model?:string)=>
  discoveryCall({stage:'matching',provider:name,model:model||models.text,effort:themeMatchEffort,requestedCount:stories.length},context,async report=>{
   const result=await cli.run({...(model?{model}:{}),instructions:contract.prompt,prompt:JSON.stringify(contract.payload(theme,stories)),schema:contract.json,timeoutMs:codexGenerationTimeoutMs,reasoningEffort:themeMatchEffort});report(result);
   const parsed=contract.parse(JSON.parse(result.text),stories);report({acceptedCount:parsed.matches.length});return parsed;
  });
 const {recommendArt,...text}=subscriptionText(cli.run,book,taskReasoningEfforts);
 const provider:ReaderProvider={
  generationTimeoutMs:phase=>['recommend','plan','reflection','review','repair','restyle','image'].includes(phase)?codexGenerationTimeoutMs:null,
  status(){
   if(!cached||Date.now()>=expires){expires=Date.now()+30000;cached=cli.status().then(({model:configuredModel,...result})=>({...result,...(!result.configured?{message:message(result.reason||'CLI_UNAVAILABLE')}:{ }),provider:name as 'codex'|'claude',models:{...models,text:configuredModel||models.text},voiceEnabled:false as const,taskReasoningEfforts,themeMatching:{model:matchingModel,reasoningEffort:themeMatchEffort}}));}
   return cached;
  },
  async suggestions(selection,excluded,localBook,reading){
   const scanning=localBook?.purpose==='scan'||localBook?.purpose==='catalog';
   const cards=localBook?.purpose==='cards';
   reading?.signal?.throwIfAborted();
   const run=async(report:(meta:{model?:string;usage?:unknown;acceptedCount?:number})=>void)=>{
    const result=await cli.run({instructions:localBook?localReadingPrompt(localBook):suggestionSystemPrompt,prompt:JSON.stringify(localSuggestionPayload(book(selection),selection.theme,excluded,localBook,reading?.maxStories)),schema:localBook?.purpose==='catalog'?localCatalogOutputJson(localBook):cards?localCardsJson:scanning?localScanJson:localBook?localChoicesJson:choicesJson,timeoutMs:codexGenerationTimeoutMs,reasoningEffort:taskReasoningEfforts.suggest,...(reading?.signal?{signal:reading.signal}:{})});
    report(result);
    const batch=localBook?localChoices(JSON.parse(result.text),localBook):suggestionBatchSchema.parse(JSON.parse(result.text));
    const fresh=scanning?batch:freshSuggestions(batch,excluded);report({acceptedCount:fresh.stories.length});
    return reading?.maxStories?{...fresh,stories:fresh.stories.slice(0,reading.maxStories)}:fresh;
   };
   return scanning||cards?discoveryCall({stage:'extraction',provider:name,model:models.text,effort:taskReasoningEfforts.suggest,requestedCount:cards?cardsStoryLimit:localBook.scan?.maxStories||1},reading,run):run(()=>{});
  },
  matchStories:(theme,stories,context)=>checkThemes(theme,stories,context,binaryThemeMatch,matchingModel),
  verifyThemeStories:(theme,stories,context,evidence)=>checkThemes(theme,stories,context,themeVerificationProtocol(evidence)),
  recommendArt,
  generator(){
   const run=async(job:Parameters<typeof cli.run>[0])=>({...await cli.run(job),promptRecord:promptRecord(job.instructions||'',job.prompt,job.schema)});
   return {
   ...text,
   original:(selection,plan,id)=>saveStoryOriginal(media,selection,plan,id,transport),
   async image(plan,page,id,reference,style='ink-pencil',productionPrompt='',artifactId,layout='portrait',artStylePrompt,promptOverride){
    if(claude)throw new ClaudeError('TEXT_ONLY');
    if(layout==='landscape'&&(!reference||!artifactId))throw new CodexError('INVALID_ANCHOR');
    let image:{bytes:Uint8Array;contentType:string}|undefined;
    if(reference){
     const key=referenceImageKey(id,reference);if(!key)throw new CodexError('INVALID_ANCHOR');
     const object=await readDrawingReference(()=>media.get(key));if(!object)throw new CodexError('INVALID_ANCHOR');
     const bytes=new Uint8Array(await readDrawingReference(()=>object.arrayBuffer())),contentType=mediaType(bytes);
     if(!contentType||bytes.length>12*1024*1024)throw new CodexError('INVALID_ANCHOR');image={bytes,contentType};
    }
    const result=await run({instructions:nativeImageInstructions,prompt:promptOverride??imagePrompt(plan,page,style,productionPrompt,!!image,layout,artStylePrompt),image,generateImage:true});
    if(!result.image)throw new CodexError('IMAGE_UNAVAILABLE');
    const bytes=new Uint8Array(Buffer.from(result.image,'base64')),contentType=mediaType(bytes);
    if(!contentType||!bytes.length||bytes.length>12*1024*1024)throw new CodexError('INVALID_IMAGE');
    const dimensions=imageDimensions(bytes);
    if(!dimensions)throw new CodexError('INVALID_IMAGE');
    if(layout==='landscape'&&!matchesLandscapeImageRatio(dimensions))throw new CodexError('INVALID_LANDSCAPE_RATIO');
    const asset=readerImageAsset(id,page,imageTypes[contentType],artifactId);await media.put(asset.key,bytes,{contentType});
    return {value:asset.url,model:models.image,requestId:result.requestId,usage:result.usage,promptRecord:{...result.promptRecord,...(reference?{reference}:{})}};
   },
   async audio(){throw new CodexError('VOICE_DISABLED');},safeError,
  };},safeError,
 };
 return provider;
}
