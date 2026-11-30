// 生成服务与模型：运行配置及连接测试与编辑草稿分开呈现，密钥只显示保存状态。
// 保存反馈留在提交区，连接反馈留在测试入口；标题与提交栏独立于表单滚动。
// 有未保存更改时表单带 data-dirty，关闭或重新读取前先询问。
// 关闭时去掉 #provider-settings；应用内哈希导航产生的条目则由历史步骤登记释放（随之去掉哈希）。
import {useEffect,useId,useRef,useState} from 'react';
import {AlertTriangle,ChevronRight,Cpu,Image as ImageIcon,KeyRound,Power,RefreshCw,SlidersHorizontal,Type} from 'lucide-react';
import Sheet from './StorySheet';
import {DISCARD_PROMPT,historySteps} from './historySteps';
import {request} from './shared';
import {imageKeyDraftForProviderChange,type ProviderSettings as Settings,type ProviderSettingsSave,type ProviderSettingsView} from '@/lib/provider-settings';
import {codexReasoningEfforts} from '@/lib/codex-settings';
import {reasoningTasks,taskReasoningLabels,taskReasoningDefaults,geminiReasoningEfforts} from '@/lib/reader-reasoning';
import {deepSeekDefaultModel,effectiveImageProvider,isApiProvider} from '@/lib/system-settings';
import {compatibleModelBaseUrl,defaultLocalModelBaseUrl,remoteModelBaseUrl} from '@/lib/local-model-settings';
import './ProviderSettings.css';

const labels:Record<string,string>={gemini:'Google / Gemini',openai:'OpenAI API',codex:'Codex · ChatGPT 订阅',claude:'Claude Code','claude-api':'Claude API',local:'OpenAI 兼容',deepseek:'DeepSeek API'};
type Runtime=ProviderSettingsView['runtime'];
type Tone='ok'|'warn'|'idle';
type KeyAction=ProviderSettingsSave['keyAction'];
type ImageProvider=NonNullable<Settings['imageProvider']>;
type Option<T extends string>={value:T;label:string;hint?:string;disabled?:boolean};
type OptionGroup<T extends string>={label?:string;options:Option<T>[]};
type ChoiceContent<T extends string>={options:Option<T>[];groups?:never}|{groups:OptionGroup<T>[];options?:never};
type Feedback={ok:boolean;message:string};

// 运行状态只取当前进程上报的配置，资料页摘要与设置面板共用同一口径。
function runtimeState(runtime:Runtime|null):{tone:Tone;label:string}{
 if(!runtime)return {tone:'idle',label:'读取中'};
 if(runtime.provider==='readonly')return {tone:'idle',label:'生成已关闭'};
 return runtime.configured===false?{tone:'warn',label:'未配置'}:{tone:'ok',label:'已配置'};
}
function RuntimeRows({runtime}:{runtime:Runtime}){
 const textOnly=runtime.provider==='local'||runtime.provider==='claude-api'||runtime.provider==='deepseek';
 return <dl className="yu-provider-runtime">
  <dt><Type size={14}/>文本</dt><dd title={runtime.models.text}><span>{labels[runtime.provider]||runtime.provider}</span><code>{runtime.models.text||'默认模型'}</code></dd>
  <dt><ImageIcon size={14}/>图片</dt><dd title={runtime.models.image}>{textOnly&&!runtime.imageProvider?<span>暂未设置</span>:<><span>{labels[runtime.imageProvider||runtime.provider]||runtime.imageProvider}</span><code>{runtime.models.image||'默认模型'}</code></>}</dd>
 </dl>;
}
export function ProviderRuntimeSummary({runtime}:{runtime:Runtime|null}){
 const state=runtimeState(runtime);
 return <section className="yu-provider-summary" aria-label="生成配置"><div><span>生成配置</span><em className={`yu-provider-pill ${state.tone}`}>{state.label}</em></div>
  {!runtime?<p role="status">正在读取生成配置…</p>:runtime.provider==='readonly'?<p>仍可阅读和整理书库。</p>:<RuntimeRows runtime={runtime}/>}
  {runtime?.configured===false&&runtime.provider!=='readonly'&&<p>生成服务尚未接通。</p>}
 </section>;
}
// 接入方式只是组内标签，同一项服务的原生单选共享名称，方向键可以跨组切换。
function Choices<T extends string>({name,label,value,options,groups,onChange}:{name:string;label:string;value:T;onChange:(value:T)=>void}&ChoiceContent<T>){
 const radios=(items:Option<T>[])=>items.map(option=><label key={option.value} className={option.value===value?'selected':undefined}>
  <input type="radio" name={name} value={option.value} checked={option.value===value} disabled={option.disabled} onChange={()=>onChange(option.value)}/>
  <strong>{option.label}</strong>{option.hint&&<small>{option.hint}</small>}
 </label>);
 return <div role="radiogroup" aria-label={label} className={groups?'yu-provider-choice-groups':'yu-provider-segments'}>
  {groups?groups.map(group=><div className="yu-provider-choice-group" key={group.label??''}>
   {group.label&&<span aria-hidden="true" className="yu-provider-choice-label">{group.label}</span>}
   <div className="yu-provider-cards" role={group.label?'group':undefined} aria-label={group.label}>{radios(group.options)}</div>
  </div>):radios(options)}
 </div>;
}
function Group({icon,title,label,changed,children}:{icon:React.ReactNode;title:string;label:string;changed:boolean;children:React.ReactNode}){
 return <section className="yu-provider-group" aria-label={label}><header>{icon}<h3>{title}</h3>{changed&&<i className="yu-provider-changed">已修改</i>}</header>{children}</section>;
}
function KeyField({name,title,present,optional=false,action,onAction,value,onValue}:{name:string;title:string;present:boolean;optional?:boolean;action:KeyAction;onAction:(action:KeyAction)=>void;value:string;onValue:(value:string)=>void}){
 const description=action==='remove'?'保存后移除本机保存的密钥。':!optional&&!present&&action==='keep'?'请保存密钥后再使用此服务。':'';
 return <div className="yu-provider-key">
  <div className="yu-provider-key-head"><span><KeyRound size={14}/>{title}</span><em className={`yu-provider-pill ${present?'ok':'warn'}`}>{present?'已保存':'未设置'}</em></div>
  <Choices name={name} label={`${title}操作`} value={action} onChange={onAction} options={[{value:'keep',label:present?'保留':'暂不设置'},{value:'replace',label:present?'替换':'输入密钥'},{value:'remove',label:'移除',disabled:!present}]}/>
  {action==='replace'&&<label className="yu-provider-field">新{title}<input type="password" autoComplete="off" spellCheck={false} value={value} onChange={e=>onValue(e.target.value)} required maxLength={4096} placeholder="粘贴后保存，之后不再显示"/></label>}
  {description&&<p className={action==='remove'?'danger':undefined}>{description}</p>}
 </div>;
}
export default function ProviderSettings({onRuntime,onAvailability,openRequest=0,showEntry=true,showPrompt=false}:{onRuntime?:(runtime:Runtime|null)=>void;onAvailability?:(allowed:boolean)=>void;openRequest?:number;showEntry?:boolean;showPrompt?:boolean}){
 const [access,setAccess]=useState<'unknown'|'allowed'|'denied'>('unknown');
 const [open,setOpen]=useState(false),[view,setView]=useState<ProviderSettingsView|null>(null),[draft,setDraft]=useState<Settings|null>(null);
 const [runtime,setRuntime]=useState<ProviderSettingsView['runtime']|null>(null);
 useEffect(()=>{onRuntime?.(runtime);},[runtime,onRuntime]);
 const [operation,setOperation]=useState<'load'|'save'|'check'|null>(null);
 const [loadError,setLoadError]=useState(''),[saveFeedback,setSaveFeedback]=useState<Feedback|null>(null),[connectionFeedback,setConnectionFeedback]=useState<Feedback|null>(null);
 const [key,setKey]=useState(''),[keyAction,setKeyAction]=useState<KeyAction>('keep');
 const [imageKey,setImageKey]=useState(''),[imageKeyAction,setImageKeyAction]=useState<ProviderSettingsSave['imageKeyAction']>('keep');
 const claudeModelHint=useId();
 const live=useRef(true),saving=useRef(false),readVersion=useRef(0);
 const busy=operation!==null;
 function adopt(result:ProviderSettingsView){setAccess('allowed');setView(result);setDraft(result.settings);setRuntime(result.runtime);setKey('');setKeyAction('keep');setImageKey('');setImageKeyAction('keep');}
 async function load(){
  const version=++readVersion.current;
  setOperation('load');setLoadError('');setSaveFeedback(null);setConnectionFeedback(null);
  try{const result=await request('local/provider-settings');if(live.current&&version===readVersion.current){adopt(result);}}
  catch(e){
   if(live.current&&version===readVersion.current){
    const status=(e as {status?:number}).status;
    if(status===403||status===404){setAccess('denied');setOpen(false);setView(null);setDraft(null);setLoadError('请使用本机或可信局域网地址打开生成服务设置；互联网阅读入口不支持编辑。');}
    else {if(status===503){setAccess('allowed');setView(null);setDraft(null);}setLoadError(e instanceof Error?e.message:'暂时无法读取生成设置。');}
   }
   // 运行配置属于公开阅读元数据，与本机编辑权限无关。
   try{const status=await request('reader/status');if(live.current&&version===readVersion.current)setRuntime({provider:status.provider,imageProvider:status.imageProvider,models:status.models,configured:status.configured,taskReasoningEfforts:status.taskReasoningEfforts});}catch{}
  }
  finally{if(live.current&&version===readVersion.current)setOperation(null);}
 }
 useEffect(()=>{live.current=true;void load();return()=>{live.current=false;};},[]);
 useEffect(()=>{onAvailability?.(access==='allowed');},[access,onAvailability]);
 useEffect(()=>{if(openRequest&&access==='allowed')setOpen(true);},[openRequest,access]);
 function update<K extends keyof Settings>(field:K,value:Settings[K]){setDraft(old=>old?{...old,[field]:value}:old);setSaveFeedback(null);}
 function selectProvider(provider:Settings['provider']){
  if(!draft)return;
  // 与文本相同时不保存独立值；仅在独立图片密钥仍归属同一服务时保留草稿。
  const imageProvider=draft.imageProvider===provider?undefined:draft.imageProvider;
  const nextKey=imageKeyDraftForProviderChange(draft,{provider,imageProvider},{imageKeyAction,imageKey});
  setImageKey(nextKey.imageKey);setImageKeyAction(nextKey.imageKeyAction);
  setDraft({...draft,provider,imageProvider,...(provider==='gemini'?{taskReasoningEfforts:Object.fromEntries(reasoningTasks.map(task=>[task,(geminiReasoningEfforts as readonly string[]).includes(draft.taskReasoningEfforts[task])?draft.taskReasoningEfforts[task]:taskReasoningDefaults[task]])) as Settings['taskReasoningEfforts']}:{})});setKey('');setKeyAction('keep');setSaveFeedback(null);
 }
 async function save(){
  if(!draft||!view||busy||saving.current)return;
  saving.current=true;readVersion.current++;setOperation('save');setSaveFeedback(null);
  try{
   // 关闭生成只提交模式，避免隐藏的字段和密钥草稿随它写入。
   const changes=draft.provider==='readonly'?{settings:{provider:draft.provider},keyAction:'keep' as const}:{
    // null 显式清空独立图片服务。
    settings:{...draft,...(draft.provider==='local'?{localModelBaseUrl:draft.localModelBaseUrl||defaultLocalModelBaseUrl}:{}),imageProvider:draft.imageProvider??null},keyAction,key,imageKeyAction,imageKey,
   };
   const result:ProviderSettingsView=await request('local/provider-settings','POST',{...changes,expectedRevision:view.revision});
   if(live.current){
    adopt(result);setLoadError('');setConnectionFeedback(null);
    let message='设置已写入共享配置。';
    if(result.settings.provider==='readonly'&&result.runtime.provider==='readonly')message='已关闭生成。';
    else if(result.appliesToNewJobs)message='新任务使用已保存的设置。';
    setSaveFeedback({ok:true,message});
   }
  }catch(e){if(live.current)setSaveFeedback({ok:false,message:e instanceof Error?e.message:'设置暂未保存，请重新读取后再试。'});}
  finally{saving.current=false;if(live.current)setOperation(null);}
 }
 const provider=draft?.provider,generationOff=provider==='readonly',api=isApiProvider(provider),textOnly=provider==='local'||provider==='claude-api'||provider==='deepseek',efforts=provider==='gemini'?geminiReasoningEfforts:codexReasoningEfforts;
 const remote=provider==='local'&&remoteModelBaseUrl(draft?.localModelBaseUrl);
 const remoteLocked=view?.canManageRemote===false;
 let compatibleBase=draft?.localModelBaseUrl||defaultLocalModelBaseUrl;
 try{compatibleBase=compatibleModelBaseUrl(compatibleBase);}catch{/* 草稿在表单中继续显示，提交时由共享设置校验。 */}
 const compatibleKeyPresent=compatibleBase===(view?.settings.localModelBaseUrl||defaultLocalModelBaseUrl)&&!!view?.keyPresent.local;
 const imageProvider=draft?effectiveImageProvider(draft):null,separateImage=!!imageProvider&&imageProvider!==provider,imageApi=separateImage&&isApiProvider(imageProvider)?imageProvider:null;
 const hasDraftChanges=!!draft&&!!view&&(JSON.stringify(draft)!==JSON.stringify(view.settings)||keyAction!=='keep'||imageKeyAction!=='keep');
 const dirty=hasDraftChanges&&(!generationOff||view?.settings.provider!=='readonly');
 const savedImageProvider=view?effectiveImageProvider(view.settings):null;
 const savedImageUsesOwnKey=isApiProvider(savedImageProvider)&&savedImageProvider!==view?.settings.provider;
 const imageSelectionChanged=!!view&&(imageProvider!==savedImageProvider||!!imageApi!==savedImageUsesOwnKey);
 const codexBlocked=view?.platform==='win32';
 const canCheck=!!view&&!!runtime&&runtime.provider!=='readonly'&&(runtime.configured===false||runtime.provider==='local'||runtime.provider==='claude-api'||runtime.provider==='deepseek')&&!(remoteLocked&&runtime.provider==='local'&&remoteModelBaseUrl(view?.settings.localModelBaseUrl));
 const changed=(...fields:(keyof Settings)[])=>!!draft&&!!view&&fields.some(field=>JSON.stringify(draft[field])!==JSON.stringify(view.settings[field]));
 const textModelField=provider==='openai'?'openaiTextModel':provider==='codex'?'codexModel':provider==='claude-api'?'claudeApiModel':provider==='deepseek'?'deepSeekTextModel':provider==='local'?'localModel':'textModel',imageModelField=imageProvider==='openai'?'openaiImageModel':'imageModel';
 const subscriptionOption:Option<ImageProvider>={value:'codex',label:'Codex',hint:codexBlocked?'Windows 暂不支持':'ChatGPT 订阅',disabled:codexBlocked};
 const apiOptions:Option<ImageProvider>[]=[
  {value:'gemini',label:'Gemini'},{value:'openai',label:'OpenAI'},
 ];
 const imageLabel=[subscriptionOption,...apiOptions].find(option=>option.value===imageProvider)?.label;
 const imageChoice=(option:Option<ImageProvider>):Option<ImageProvider|''>=>option.value===provider?{value:'',label:option.label,hint:'与文本相同'}:option;
 function reload(){if(!hasDraftChanges||window.confirm(DISCARD_PROMPT))void load();}
 function discard(){if(view){adopt(view);setSaveFeedback(null);}}
 function close(){
  discard();
  setOpen(false);
  if(location.hash==='#provider-settings'&&!historySteps.hashEntry())history.replaceState(history.state,'',location.pathname+location.search);
 }
 function selectImageProvider(value:NonNullable<Settings['imageProvider']>|''){
  if(!draft)return;
  // 选“与文本相同”时保持未设置；密钥操作与输入随独立图片服务一同清理。
  const next=value&&value!==provider?value:undefined;
  const nextKey=imageKeyDraftForProviderChange(draft,{provider:draft.provider,imageProvider:next},{imageKeyAction,imageKey});
  setImageKey(nextKey.imageKey);setImageKeyAction(nextKey.imageKeyAction);
  update('imageProvider',next);
 }
 async function testConnection(){
  if(!view||busy||saving.current)return;
  saving.current=true;setOperation('check');setConnectionFeedback(null);
  try{const result:Feedback=await request('local/provider-settings','POST',{action:'check',expectedRevision:view.revision});if(live.current)setConnectionFeedback(result);}
  catch(e){if(live.current)setConnectionFeedback({ok:false,message:e instanceof Error?e.message:'操作失败，请重新读取设置。'});}
  finally{saving.current=false;if(live.current)setOperation(null);}
 }
 return <>{showPrompt&&runtime?.configured===false&&runtime.provider!=='readonly'&&!open&&<aside className="yu-provider-setup" role="status">请先配置生成服务。{access==='allowed'?<a href="#provider-settings">打开生成服务与模型</a>:<span>请使用本机或可信局域网地址打开「设置 → 生成服务与模型」。</span>}</aside>}{showEntry&&access==='allowed'&&<button type="button" onClick={()=>{setOpen(true);void load();}}><Cpu size={20}/>生成服务与模型<ChevronRight size={18}/></button>}
 {open&&<Sheet title="生成服务与模型" busy={saving.current} onClose={close}>
  <div className="yu-provider-settings">
   <form data-dirty={dirty?'true':undefined} onSubmit={e=>{e.preventDefault();void save();}}>
    <div className="yu-provider-scroll">
     {view?.restartRequired&&<details className="yu-provider-restart">
      <summary><AlertTriangle size={14}/>重启服务后应用已保存设置</summary>
      <div className="yu-provider-restart-details">
       {runtime&&<><strong>当前生效</strong>{runtime.provider==='readonly'?<p>生成已关闭</p>:<RuntimeRows runtime={runtime}/>}</>}
      </div>
     </details>}
     {generationOff&&<p className="yu-provider-mode-note" role="status">{dirty?'保存后停止发起新的文本和图片生成。':view?.restartRequired?'重启服务后生效。':'生成已关闭。选择文本服务并保存即可恢复。'}</p>}
     {!draft&&operation==='load'&&<p role="status">正在读取本机设置…</p>}
    {draft?<fieldset disabled={busy} aria-label="生成服务设置">
     <Group icon={<Type size={16}/>} title="文本服务" label="提供方与模型" changed={!generationOff&&(changed('provider',textModelField,'localModelBaseUrl')||keyAction!=='keep')}>
      <Choices name="provider" label="文本服务" value={provider!} onChange={selectProvider} groups={[
       {label:'订阅',options:[subscriptionOption]},
       {label:'API 密钥',options:[...apiOptions,{value:'claude-api',label:'Claude API'},{value:'deepseek',label:'DeepSeek'}]},
       {label:'其他方式',options:[{value:'local',label:'OpenAI 兼容',hint:'Ollama 或自定义地址',disabled:remoteLocked&&provider!=='local'&&remoteModelBaseUrl(draft.localModelBaseUrl)}]},
      ]}/>
      {!generationOff&&<div className={provider==='local'?'yu-provider-model-pair':undefined}>
       {provider==='local'&&<label className="yu-provider-field">Base URL<input value={draft.localModelBaseUrl??''} placeholder={defaultLocalModelBaseUrl} onChange={e=>{update('localModelBaseUrl',e.target.value||undefined);setKey('');setKeyAction('keep');}} readOnly={remoteLocked&&remote} spellCheck={false}/></label>}
       <label className="yu-provider-field">{provider==='claude-api'?'文本模型 ID（必填）':'文本模型'}<input value={draft[textModelField]??(provider==='deepseek'?deepSeekDefaultModel:'')} onChange={e=>update(textModelField,e.target.value)} placeholder={provider==='deepseek'?deepSeekDefaultModel:provider==='codex'?'留空使用 CLI 默认模型':undefined} spellCheck={false} required={api} readOnly={remoteLocked&&remote} aria-describedby={provider==='claude-api'?claudeModelHint:undefined}/></label>
       {provider==='claude-api'&&<p className="yu-provider-field-hint" id={claudeModelHint}>在 <a href="https://platform.claude.com/docs/en/models/overview" target="_blank" rel="noreferrer">Claude 官方模型列表</a> 中查找支持结构化输出的 Claude API ID。</p>}
      </div>}
      {api&&provider!=='local'&&<KeyField name="key-action" title="API 密钥" present={!!view?.keyPresent[provider]} action={keyAction} onAction={value=>{setKeyAction(value);setKey('');setSaveFeedback(null);}} value={key} onValue={value=>{setKey(value);setSaveFeedback(null);}}/>}
      {provider==='claude-api'&&<p>使用 Claude Console 组织的 API 赠额或余额。</p>}
      {provider==='deepseek'&&<p>使用 DeepSeek API 账户余额。</p>}
      {provider==='local'&&(remote?<><p>后续文字任务会向 <code className="yu-provider-destination">{compatibleBase}</code> 发送故事正文和提示词。</p>
       {remoteLocked?<p>请在拾趣所在电脑修改远程地址及密钥。</p>:<KeyField name="compatible-key-action" title="API 密钥（可选）" optional present={compatibleKeyPresent} action={keyAction} onAction={value=>{setKeyAction(value);setKey('');setSaveFeedback(null);}} value={key} onValue={value=>{setKey(value);setSaveFeedback(null);}}/>}</>:<p>支持本机 Ollama 或远程 HTTPS 地址。离线使用 Ollama 时，请选择已安装的模型。</p>)}
     </Group>
     {!generationOff&&<Group icon={<ImageIcon size={16}/>} title="图片服务" label="图片服务设置" changed={imageSelectionChanged||(isApiProvider(imageProvider)&&changed(imageModelField))||imageKeyAction!=='keep'}>
      <Choices name="image-provider" label="图片服务" value={draft.imageProvider||''} onChange={selectImageProvider} groups={[
       ...(textOnly?[{options:[{value:'' as const,label:'暂不设置'}]}]:[]),
       {label:'订阅',options:[imageChoice(subscriptionOption)]},
       {label:'API 密钥',options:apiOptions.map(imageChoice)},
      ]}/>
      {textOnly&&!imageProvider&&<p>文字可以先做到审片，再选择图片服务。</p>}
      {isApiProvider(imageProvider)?<label className="yu-provider-field">图片模型<input value={draft[imageModelField]} onChange={e=>update(imageModelField,e.target.value)} spellCheck={false} required/></label>:imageProvider==='codex'&&<p className="yu-provider-static-model">图片模型 <code>codex-image-generation</code></p>}
      {imageApi?<KeyField name="image-key-action" title="图片服务 API 密钥" present={!!view?.keyPresent[imageApi]} action={imageKeyAction} onAction={value=>{setImageKeyAction(value);setImageKey('');setSaveFeedback(null);}} value={imageKey} onValue={value=>{setImageKey(value);setSaveFeedback(null);}}/>:!separateImage&&api&&!textOnly&&<p>沿用文本服务的 API 密钥。</p>}
     </Group>}
     {!generationOff&&!textOnly&&<details className="yu-provider-efforts"><summary><SlidersHorizontal size={16}/><span>推理档位</span><small>{reasoningTasks.length} 项任务</small>{changed('taskReasoningEfforts','codexReasoningEffort')&&<i className="yu-provider-changed">已修改</i>}</summary>
      <div className="yu-provider-effort-rows">
       {provider==='codex'&&<div className={draft.codexReasoningEffort!==view?.settings.codexReasoningEffort?'changed':undefined}><span>其他请求</span><Choices name="effort-codex" label="其他请求推理档位" value={draft.codexReasoningEffort} onChange={value=>update('codexReasoningEffort',value)} options={[{value:'',label:'默认'},...codexReasoningEfforts.map(value=>({value,label:value}))]}/></div>}
       {reasoningTasks.map(task=><div key={task} className={draft.taskReasoningEfforts[task]!==view?.settings.taskReasoningEfforts[task]?'changed':undefined}><span>{taskReasoningLabels[task]}</span><Choices<string> name={`effort-${task}`} label={`${taskReasoningLabels[task]}推理档位`} value={draft.taskReasoningEfforts[task]} onChange={value=>update('taskReasoningEfforts',{...draft.taskReasoningEfforts,[task]:value as Settings['taskReasoningEfforts'][typeof task]})} options={efforts.map(value=>({value,label:value}))}/></div>)}
      </div>
     </details>}
    </fieldset>:!busy&&!loadError&&<p>重新读取后可编辑设置。</p>}
     {(draft||loadError)&&<section className="yu-provider-utilities" aria-label="生成设置工具">
      <div className="yu-provider-tools">
       {canCheck&&<button type="button" className="yu-provider-ghost" disabled={busy} onClick={()=>void testConnection()}>{operation==='check'?'正在检查…':'测试已保存的连接'}</button>}
       <button type="button" className="yu-provider-ghost" aria-label="重新读取设置" disabled={busy} onClick={reload}><RefreshCw size={15}/>重新读取</button>
       {draft&&!generationOff&&<button type="button" className="yu-provider-ghost" disabled={busy} onClick={()=>update('provider','readonly')}><Power size={15}/>关闭生成</button>}
      </div>
      {loadError&&<p className="yu-provider-feedback error" role="alert"><strong>读取失败</strong>{loadError}</p>}
      {connectionFeedback&&<p className={`yu-provider-feedback ${connectionFeedback.ok?'ok':'error'}`} role={connectionFeedback.ok?'status':'alert'}>
       {!connectionFeedback.ok&&<strong>连接未通过</strong>}{connectionFeedback.message}
      </p>}
     </section>}
    </div>
    {draft&&<footer className="yu-provider-actions">
     {saveFeedback&&!saveFeedback.ok&&<p className="yu-provider-feedback error" role="alert"><strong>保存失败</strong>{saveFeedback.message}</p>}
     {dirty&&!generationOff&&imageSelectionChanged&&<p className="yu-provider-image-change" role="status">{imageLabel?`图片设置将保存为 ${imageLabel}${imageApi?'，使用独立图片密钥':api&&!separateImage?'，沿用文本密钥':''}。`:'图片将保存为「暂不设置」。'}</p>}
     <div className="yu-provider-commit-status">
      {saveFeedback?.ok?<span role="status">{saveFeedback.message}</span>:<span className={dirty?'dirty':undefined}>{dirty?'未保存的更改':'无待保存更改'}</span>}
     </div>
     <div className="yu-provider-commit">
      {dirty&&<button type="button" className="yu-provider-ghost" disabled={busy} onClick={discard}>放弃更改</button>}
      <button type="submit" className="yu-primary" disabled={!dirty||busy}>{operation==='save'?'正在保存…':'保存设置'}</button>
     </div>
    </footer>}
   </form>
  </div>
 </Sheet>}</>;
}
