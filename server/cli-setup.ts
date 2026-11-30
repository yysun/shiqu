// Terminal-only provider onboarding. Hidden input never echoes keys; only explicit completed setup persists them.
import {createInterface} from 'node:readline/promises';
import {effectiveImageProvider,settingsVariables,systemSettingsSchema,validApiKey,isApiProvider,providerKeyVariables,deepSeekDefaultModel,withoutProviderVariables} from '../lib/system-settings.ts';
import type {ProviderName,ImageProviderName,ApiProviderName,SystemSettings} from '../lib/system-settings.ts';
import type {SystemSettingsStore,KeyChange} from './system-settings.ts';
import {geminiReasoningEfforts,taskReasoningDefaults} from '../lib/reader-reasoning.ts';
import {compatibleModelBaseUrl,defaultLocalModelBaseUrl,remoteModelBaseUrl} from '../lib/local-model-settings.ts';
import {httpTextConfiguration} from './http-text-provider.ts';

export type SetupPrompt={text:(question:string)=>Promise<string>;secret:(question:string)=>Promise<string>};
function requireTerminal(){if(!process.stdin.isTTY||!process.stdout.isTTY)throw Error('生成服务需要配置。请在拾趣设置页保存、在交互终端运行 --configure，或通过 config set --input - 从私有标准输入保存。');}
export async function askSetupText(question:string){
 requireTerminal();const terminal=createInterface({input:process.stdin,output:process.stdout}),abort=new AbortController();
 terminal.once('SIGINT',()=>abort.abort());terminal.once('close',()=>abort.abort());
 try{return await terminal.question(question,{signal:abort.signal});}catch{throw Error('已取消服务配置。');}finally{terminal.close();}
}
export async function askHiddenKey(question:string){
 requireTerminal();const input=process.stdin,wasRaw=!!input.isRaw,wasPaused=input.isPaused();
 input.setRawMode(true);input.resume();process.stdout.write(question);
 return new Promise<string>((resolve,reject)=>{
  let value='';
  function cleanup(){input.off('data',data);input.off('end',cancel);input.off('error',cancel);input.setRawMode(wasRaw);if(wasPaused)input.pause();process.stdout.write('\n');}
  function cancel(){cleanup();reject(Error('已取消服务配置。'));}
  function data(chunk:Buffer){
   // Strip terminal escape sequences so cursor keys cannot become credential characters.
   // eslint-disable-next-line no-control-regex
   for(const character of chunk.toString('utf8').replace(/\x1b\[[0-9;]*[A-Za-z~]/g,'')){
    if(character==='\x03'||character==='\x04'){cancel();return;}
    if(character==='\r'||character==='\n'){cleanup();resolve(value);return;}
    if(character==='\x7f'||character==='\b')value=Array.from(value).slice(0,-1).join('');
    else if(character>=' '&&character!=='\x1b')value+=character;
    if(value.length>4096){cleanup();reject(Error('API 密钥长度不能超过 4096。'));return;}
   }
  }
  input.on('data',data);input.once('end',cancel);input.once('error',cancel);
 });
}
export const terminalSetupPrompt:SetupPrompt={text:askSetupText,secret:askHiddenKey};
const keyNames=providerKeyVariables;
type Variables=Record<string,string|undefined>;

// Windows CLI 只接受明确选择且完整的一组临时配置。只保留当前文字及绘图服务的凭据。
export function windowsCliProviderFallback(source:Variables,dataDirectory:string,{platform=process.platform,promptForSetup=false}:{platform?:NodeJS.Platform;promptForSetup?:boolean}={}):Variables|undefined{
 if(platform!=='win32'||promptForSetup)return;
 const environment=Object.fromEntries(Object.entries(source).map(([name,value])=>[name.toUpperCase(),value]));
 const value=(name:string)=>environment[name]?.trim()||undefined;
 const provider=value('SHIQU_AI_PROVIDER')?.toLowerCase();
 if(provider==='readonly')return {SHIQU_AI_PROVIDER:provider};
 if(!isApiProvider(provider))return;
 const imageProvider=value('SHIQU_IMAGE_PROVIDER')?.toLowerCase(),image=imageProvider||provider;
 if(imageProvider&&imageProvider!=='gemini'&&imageProvider!=='openai')return;
 const parsed=systemSettingsSchema.safeParse({dataDirectory,provider,imageProvider,
  textModel:provider==='gemini'?value('GEMINI_TEXT_MODEL'):undefined,
  imageModel:image==='gemini'?value('GEMINI_IMAGE_MODEL'):undefined,
  openaiTextModel:provider==='openai'?value('OPENAI_TEXT_MODEL'):undefined,
  openaiImageModel:image==='openai'?value('OPENAI_IMAGE_MODEL'):undefined,
  claudeApiModel:provider==='claude-api'?value('ANTHROPIC_TEXT_MODEL'):undefined,
  deepSeekTextModel:provider==='deepseek'?value('DEEPSEEK_TEXT_MODEL'):undefined,
  localModel:provider==='local'?value('SHIQU_LOCAL_MODEL'):undefined,
  localModelBaseUrl:provider==='local'?value('SHIQU_LOCAL_MODEL_BASE_URL'):undefined,
 });
 // 远程兼容地址与密钥需成套保存，避免混用配置文件和 shell 的不同地址凭据。
 if(!parsed.success||remoteModelBaseUrl(parsed.data.localModelBaseUrl))return;
 const settings=parsed.data,draw=effectiveImageProvider(settings);
 try{
  const key=provider==='local'?'':validApiKey(environment[keyNames[provider]]||'');
  const imageKey=draw!==provider&&isApiProvider(draw)?validApiKey(environment[keyNames[draw]]||''):'';
  const variables=settingsVariables(settings,key,imageKey);
  if((provider==='local'||provider==='claude-api')&&httpTextConfiguration(provider,variables).issue)return;
  return variables;
 }catch{return;}
}

// 只为当前文本和图片提供方从同一快照读取共享密钥。
export function effectiveProviderVariables(store:SystemSettingsStore,variables:Variables,{cliDefault=false,environmentFallback}: {cliDefault?:boolean;environmentFallback?:Variables}={}){
 const saved=store.providerConfiguration(),{settings,key,imageKey}=saved;
 const startup=withoutProviderVariables(variables);
 if(environmentFallback&&canUseWindowsCliFallback(saved))return {...startup,...environmentFallback};
 const provider=cliDefault&&usesCliCodexDefault(settings,key)?'codex':settings.provider;
 return {...startup,...settingsVariables({...settings,provider},key,imageKey)};
}
// 明确的服务选择、独立图片设置或旧版已保存密钥均优先。
function canUseCliDefaults(settings:SystemSettings,key:string){
 return !settings.providerConfigured&&settings.provider==='gemini'&&!settings.imageProvider&&!key;
}
export function canUseWindowsCliFallback({settings,key,hasSavedKeys}:ReturnType<SystemSettingsStore['providerConfiguration']>){
 return !hasSavedKeys&&canUseCliDefaults(settings,key);
}
function usesCliCodexDefault(settings:SystemSettings,key:string,platform=process.platform){
 return platform!=='win32'&&canUseCliDefaults(settings,key);
}
export function saveCliCodexDefault(store:SystemSettingsStore){
 const {settings,key,revision}=store.providerConfiguration();
 if(!usesCliCodexDefault(settings,key))return false;
 store.save({provider:'codex',providerConfigured:true},undefined,revision);
 return true;
}
export function providerReady(variables:Record<string,string|undefined>){
 const text=variables.SHIQU_AI_PROVIDER;
 if(text==='readonly')return true;
 // 文字专用服务可先制作分镜；绘图单独检查版本快照与密钥。
 if(text==='local'||text==='claude-api')return !httpTextConfiguration(text,variables).issue;
 if(text==='deepseek'){
  if(!variables.DEEPSEEK_API_KEY?.trim())return false;
  validApiKey(variables.DEEPSEEK_API_KEY);return true;
 }
 for(const name of new Set([text,variables.SHIQU_IMAGE_PROVIDER||text])){
  const variable=isApiProvider(name)?keyNames[name]:null;
  if(!variable)continue;
  const key=variables[variable];
  if(!key?.trim())return false;validApiKey(key);
 }
 return true;
}
const providerLabels={codex:'Codex · 已登录的 CLI（订阅额度）',openai:'OpenAI API · API 密钥（单独计费）',gemini:'Gemini · API 密钥',readonly:'关闭生成','claude-api':'Claude API · API 组织余额',local:'OpenAI 兼容 · Ollama 或自定义地址',deepseek:'DeepSeek API · API 账户余额'};
async function chooseImageProvider(prompt:SetupPrompt,saved:SystemSettings,provider:ProviderName,platform:string){
 const choices=(platform==='win32'?['openai','gemini']:['codex','openai','gemini']) as ImageProviderName[],current=saved.imageProvider&&choices.includes(saved.imageProvider)?saved.imageProvider:undefined;
 const textOnly=provider==='local'||provider==='claude-api'||provider==='deepseek',defaultLabel=textOnly?'暂不设置':'与文本服务相同';
 while(true){
  const answer=(await prompt.text(`选择图片服务：\n0. ${defaultLabel}\n`+choices.map((name,index)=>`${index+1}. ${providerLabels[name]}`).join('\n')+`\n输入编号或名称（回车${current?`保留 ${current}`:defaultLabel}）：`)).trim().toLowerCase();
  if(!answer)return current===provider?undefined:current;
  if(answer==='0'||answer==='same')return undefined;
  const chosen=choices.includes(answer as ImageProviderName)?answer as ImageProviderName:/^[1-9]$/.test(answer)?choices[Number(answer)-1]:undefined;
  if(chosen)return chosen===provider?undefined:chosen;
 }
}
async function askKey(store:SystemSettingsStore,prompt:SetupPrompt,provider:ApiProviderName,purpose=''){
 const keyLabel={gemini:'Gemini',openai:'OpenAI','claude-api':'Claude',deepseek:'DeepSeek',local:'OpenAI 兼容'}[provider];
 const present=!!store.key(provider),answer=await prompt.secret(`${purpose}${keyLabel} API 密钥（输入隐藏${present?'，回车保留已保存密钥':''}）：`);
 if(answer.trim())return {provider,value:validApiKey(answer)};
 if(!present)throw Error('未输入 API 密钥；未保存此次服务配置。可选择关闭生成。');
}
export async function configureProvider(store:SystemSettingsStore,prompt:SetupPrompt=terminalSetupPrompt,platform=process.platform){
 const {settings:saved,revision,key:savedKey}=store.providerConfiguration();
 const choices:ProviderName[]=platform==='win32'?['openai','gemini','readonly','claude-api','local','deepseek']:['codex','openai','gemini','readonly','claude-api','local','deepseek'];
 const defaultChoice=saved.providerConfigured&&choices.includes(saved.provider)?saved.provider:usesCliCodexDefault(saved,savedKey,platform)?'codex':undefined;
 const defaultHint=defaultChoice?`（回车使用 ${defaultChoice==='codex'?'Codex 订阅':defaultChoice}）`:'';
 let provider:ProviderName|undefined;
 while(!provider){
  const answer=(await prompt.text('选择生成服务（文本与分镜）：\n'+choices.map((name,index)=>`${index+1}. ${providerLabels[name]}`).join('\n')+'\n输入编号或名称'+defaultHint+'：')).trim().toLowerCase();
  provider=!answer?defaultChoice:choices.includes(answer as ProviderName)?answer as ProviderName:/^[1-9]$/.test(answer)?choices[Number(answer)-1]:undefined;
 }
 // Read-only keeps the saved image choice for a later switch back.
 const imageProvider=provider==='readonly'?saved.imageProvider:await chooseImageProvider(prompt,saved,provider,platform);
 const separate=provider!=='readonly'&&!!imageProvider&&imageProvider!==provider;
 const patch:Partial<SystemSettings>={provider,providerConfigured:true,imageProvider:imageProvider??null} as Partial<SystemSettings>;
 const changes:KeyChange[]=[];
 if(provider==='gemini'||provider==='openai'){
  const change=await askKey(store,prompt,provider,separate?'文本服务 ':'');if(change)changes.push(change);
  const textField=provider==='openai'?'openaiTextModel':'textModel',imageField=provider==='openai'?'openaiImageModel':'imageModel';
  patch[textField]=(await prompt.text(`文本模型（回车使用 ${saved[textField]}）：`)).trim()||saved[textField];
  if(!separate)patch[imageField]=(await prompt.text(`图片模型（回车使用 ${saved[imageField]}）：`)).trim()||saved[imageField];
 }else if(provider==='codex')patch.codexModel=(await prompt.text(`Codex 模型（回车使用 ${saved.codexModel||'CLI 默认'}）：`)).trim()||saved.codexModel;
 else if(provider==='claude-api'){
  const change=await askKey(store,prompt,provider);if(change)changes.push(change);
  const current=saved.claudeApiModel||'claude-sonnet-5-5';
  patch.claudeApiModel=(await prompt.text(`Claude 文本模型 ID（回车使用 ${current}）：`)).trim()||current;
 }else if(provider==='deepseek'){
  const change=await askKey(store,prompt,provider,separate?'文本服务 ':'');if(change)changes.push(change);
  const current=saved.deepSeekTextModel||deepSeekDefaultModel;
  patch.deepSeekTextModel=(await prompt.text(`DeepSeek 文本模型（回车使用 ${current}）：`)).trim()||current;
 }else if(provider==='local'){
  const base=saved.localModelBaseUrl||defaultLocalModelBaseUrl;
  patch.localModelBaseUrl=compatibleModelBaseUrl((await prompt.text(`OpenAI 兼容 Base URL（回车使用 ${base}）：`)).trim()||base);
  patch.localModel=(await prompt.text(`文字模型 ID${saved.localModel?`（回车使用 ${saved.localModel}）`:''}：`)).trim()||saved.localModel;
  if(remoteModelBaseUrl(patch.localModelBaseUrl)){
   const retain=patch.localModelBaseUrl===base&&!!store.key('local');
   const key=(await prompt.secret(`发送目标 ${patch.localModelBaseUrl} 的 API 密钥（输入隐藏，回车${retain?'保留已保存密钥':'不设置'}）：`)).trim();
   if(key)changes.push({provider:'local',value:validApiKey(key)});
  }
 }
 if(provider==='local'&&!patch.localModel)throw Error('请填写文本模型 ID，未保存此次服务配置。');
 if(separate&&(imageProvider==='gemini'||imageProvider==='openai')){
  const change=await askKey(store,prompt,imageProvider,'图片服务 ');if(change)changes.push(change);
  const imageField=imageProvider==='openai'?'openaiImageModel':'imageModel';
  patch[imageField]=(await prompt.text(`图片模型（回车使用 ${saved[imageField]}）：`)).trim()||saved[imageField];
 }
 if(provider==='gemini')patch.taskReasoningEfforts=Object.fromEntries(Object.entries(saved.taskReasoningEfforts).map(([task,value])=>[task,(geminiReasoningEfforts as readonly string[]).includes(value)?value:taskReasoningDefaults[task as keyof typeof taskReasoningDefaults]])) as SystemSettings['taskReasoningEfforts'];
 store.save(patch,changes,revision);
}
export async function cliProviderConfiguration(store:SystemSettingsStore,variables:Variables,prompt?:SetupPrompt,environmentFallback?:Variables){
 // 保存默认选择，使 CLI 浏览器服务和后续任务读取一致的配置。
 saveCliCodexDefault(store);
 let effective=effectiveProviderVariables(store,variables,{environmentFallback});
 if(!providerReady(effective)){
  await configureProvider(store,prompt);
  effective=effectiveProviderVariables(store,variables);
  if(!providerReady(effective))throw Error('生成服务未完整配置。请检查已保存的密钥或模型。');
 }
 return effective;
}
