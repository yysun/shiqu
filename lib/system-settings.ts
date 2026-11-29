// Share the non-secret settings wire format between CLI, desktop and their private runtime bridge.
// Provider-specific model slots survive switching; credentials always live in a separate table.
import {z} from 'zod';
import {codexReasoningEffortSchema} from './codex-settings.ts';
import {taskReasoningSchema,reasoningTasks,geminiReasoningEfforts} from './reader-reasoning.ts';
import {localModelBaseUrl,defaultLocalModelBaseUrl,validLocalModel,validClaudeApiModel} from './local-model-settings.ts';
export const providerNames=['gemini','codex','openai','readonly','claude-api','local'] as const;
export type ProviderName=typeof providerNames[number];
// Providers that can draw. An unset image provider follows the text provider.
export const imageProviderNames=['gemini','codex','openai'] as const;
export type ImageProviderName=typeof imageProviderNames[number];
export type ApiProviderName='gemini'|'openai'|'claude-api';
export const providerKeyVariables={gemini:'GEMINI_API_KEY',openai:'OPENAI_API_KEY','claude-api':'ANTHROPIC_API_KEY'} as const;
export const openaiDefaultModels={text:'gpt-6.1-sol',image:'gpt-image-2.5-sunburst'};
const model=z.string().regex(/^[\w.-]{1,100}$/);
export const systemSettingsSchema=z.object({
 libraryConfigured:z.boolean().default(false),nodePath:z.string().max(4096).default(''),dataDirectory:z.string().min(1).max(4096),port:z.number().int().min(1024).max(65535).default(3000),
 lanEnabled:z.boolean().optional(),internetEnabled:z.boolean().default(false),cloudflaredPath:z.string().max(4096).default(''),
 provider:z.enum(providerNames).default('gemini'),providerConfigured:z.boolean().default(false),
 // Optional and omitted when unset (null clears it), so existing settings JSON stays unchanged.
 imageProvider:z.enum(imageProviderNames).nullish().transform(value=>value??undefined),
 textModel:model.default('gemini-3.8-flash'),imageModel:model.default('gemini-nano-banana-2.1'),
 openaiTextModel:model.default(openaiDefaultModels.text),openaiImageModel:model.default(openaiDefaultModels.image),
 claudeApiModel:z.string().refine(validClaudeApiModel).optional(),localModel:z.string().refine(validLocalModel).optional(),
 localModelBaseUrl:z.string().transform((value,ctx)=>{try{return localModelBaseUrl(value);}catch{ctx.addIssue({code:z.ZodIssueCode.custom,message:'请填写本机模型服务的 /v1 地址。'});return z.NEVER;}}).optional(),
 codexPath:z.string().max(4096).default(''),codexModel:z.string().regex(/^[\w.-]{0,100}$/).default('gpt-6.1-sol'),codexHome:z.string().max(4096).default(''),codexReasoningEffort:codexReasoningEffortSchema,
 taskReasoningEfforts:taskReasoningSchema,
}).strict().superRefine((settings,ctx)=>{
 if(settings.provider==='gemini')for(const task of reasoningTasks)if(!(geminiReasoningEfforts as readonly string[]).includes(settings.taskReasoningEfforts[task]))ctx.addIssue({code:z.ZodIssueCode.custom,path:['taskReasoningEfforts',task],message:'Gemini 仅支持 low、medium、high'});
 for(const field of ['dataDirectory','nodePath','cloudflaredPath','codexPath','codexHome'] as const)if(/[\0\r\n]/.test(settings[field]))ctx.addIssue({code:z.ZodIssueCode.custom,path:[field],message:'路径不能包含控制字符'});
});
export type SystemSettings=z.infer<typeof systemSettingsSchema>;
export function defaultSystemSettings(library:string){return systemSettingsSchema.parse({dataDirectory:library});}
// Read-only has no image side; otherwise an unset image provider follows the text provider.
export function effectiveImageProvider(settings:Pick<SystemSettings,'provider'|'imageProvider'>):ImageProviderName|null{
 return settings.provider==='readonly'?null:settings.imageProvider||(isImageProvider(settings.provider)?settings.provider:null);
}
export function isImageProvider(name:string|null|undefined):name is ImageProviderName{return name==='gemini'||name==='codex'||name==='openai';}
export function isApiProvider(name:string|null|undefined):name is ApiProviderName{return name==='gemini'||name==='openai'||name==='claude-api';}
// Credentials are emitted only for the active text and image providers.
export function settingsVariables(settings:SystemSettings,key:string,imageKey=''){
 const image=effectiveImageProvider(settings),keys:Record<string,string>={};
 if(isApiProvider(settings.provider))keys[providerKeyVariables[settings.provider]]=key;
 if(isApiProvider(image)&&image!==settings.provider)keys[providerKeyVariables[image]]=imageKey;
 return {SHIQU_AI_PROVIDER:settings.provider,...(image&&image!==settings.provider?{SHIQU_IMAGE_PROVIDER:image}:{}),...keys,
 GEMINI_TEXT_MODEL:settings.textModel,GEMINI_IMAGE_MODEL:settings.imageModel,OPENAI_TEXT_MODEL:settings.openaiTextModel,OPENAI_IMAGE_MODEL:settings.openaiImageModel,
 ...(settings.claudeApiModel?{ANTHROPIC_TEXT_MODEL:settings.claudeApiModel}:{}),
 ...(settings.localModel?{SHIQU_LOCAL_MODEL:settings.localModel,SHIQU_LOCAL_MODEL_BASE_URL:settings.localModelBaseUrl||defaultLocalModelBaseUrl}:{}),
 CODEX_BIN:settings.codexPath||'codex',CODEX_MODEL:settings.codexModel,SHIQU_CODEX_HOME:settings.codexHome,CODEX_REASONING_EFFORT:settings.codexReasoningEffort,
 ...Object.fromEntries(reasoningTasks.map(task=>['SHIQU_REASONING_'+task.toUpperCase(),settings.taskReasoningEfforts[task]]))};
}
export function validApiKey(value:string){const key=value.trim();if(!key||new TextEncoder().encode(key).length>4096||/[\0\r\n]/.test(value))throw Error('API 密钥必须为非空单行且不超过 4096 字节。');return key;}
export function resetProviderSettings(settings:SystemSettings):SystemSettings{
 const defaults=defaultSystemSettings(settings.dataDirectory);
 const {imageProvider:_,claudeApiModel:__,localModel:___,localModelBaseUrl:____,...rest}=settings;void _;void __;void ___;void ____;
 return {...rest,provider:defaults.provider,providerConfigured:false,textModel:defaults.textModel,imageModel:defaults.imageModel,openaiTextModel:defaults.openaiTextModel,openaiImageModel:defaults.openaiImageModel,codexPath:'',codexHome:'',codexModel:defaults.codexModel,codexReasoningEffort:'',taskReasoningEfforts:defaults.taskReasoningEfforts};
}
