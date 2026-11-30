// Claude Messages 和本地 Chat Completions 只负责传输，业务输出由正式制作契约校验。
import {z} from 'zod';
import {beforePaidSend,recordPaidResponse} from './paid-dispatch.ts';
import {defaultLocalModelBaseUrl,compatibleModelBaseUrl,remoteModelBaseUrl,validClaudeApiModel,validCompatibleModel} from '../lib/local-model-settings.ts';
import {promptRecord} from '../lib/reader-prompt-records.ts';

type Variables=Record<string,string|undefined>;
export type HttpTextName='claude-api'|'local';
const anthropicBase='https://api.anthropic.com/v1';
const responseId=z.string().regex(/^[\w.-]{1,160}$/);
const usage=z.object({input_tokens:z.number().int().nonnegative().optional(),output_tokens:z.number().int().nonnegative().optional(),cache_creation_input_tokens:z.number().int().nonnegative().optional(),cache_read_input_tokens:z.number().int().nonnegative().optional(),prompt_tokens:z.number().int().nonnegative().optional(),completion_tokens:z.number().int().nonnegative().optional(),total_tokens:z.number().int().nonnegative().optional()});
const receipt=z.object({id:responseId.optional(),model:z.string().optional(),usage:usage.nullish()});
const claudeResponse=receipt.extend({stop_reason:z.string(),content:z.array(z.object({type:z.string(),text:z.string().optional()}))});
const localResponse=receipt.extend({choices:z.array(z.object({finish_reason:z.string(),message:z.object({content:z.string().nullable(),refusal:z.string().nullish()})})).length(1)});
const modelList=z.object({data:z.array(z.object({id:z.string()}))});
const modelDetails=z.object({id:z.string()});

class TextRequestError extends Error{
 readonly usage?:unknown;
 constructor(code:string,usage?:unknown){super(code);this.usage=usage;}
}

// Anthropic 不接受部分长度及数值约束。保留为指令，实际结果仍走完整业务校验。
function claudeSchema(input:unknown):unknown{
 if(!input||typeof input!=='object'||Array.isArray(input))return input;
 const schema={...input} as Record<string,unknown>;const restrictions:string[]=[];
 for(const keyword of ['minLength','maxLength','minimum','maximum','exclusiveMinimum','exclusiveMaximum','multipleOf','minItems','maxItems']){
  if(schema[keyword]===undefined||keyword==='minItems'&&(schema[keyword]===0||schema[keyword]===1))continue;
  restrictions.push(`${keyword}=${schema[keyword]}`);delete schema[keyword];
 }
 if(restrictions.length)schema.description=[schema.description,`Constraints: ${restrictions.join(', ')}.`].filter(Boolean).join(' ');
 if(schema.type==='object'||schema.properties)schema.additionalProperties=false;
 for(const key of ['properties','$defs','definitions']){
  const children=schema[key];
  if(children&&typeof children==='object')schema[key]=Object.fromEntries(Object.entries(children).map(([name,child])=>[name,claudeSchema(child)]));
 }
 if(schema.items)schema.items=claudeSchema(schema.items);
 for(const key of ['anyOf','allOf','oneOf']){
  const children=schema[key];
  if(Array.isArray(children)){schema[key==='oneOf'?'anyOf':key]=children.map(claudeSchema);if(key==='oneOf')delete schema[key];}
 }
 return schema;
}

export function httpTextConfiguration(provider:HttpTextName,variables:Variables){
 const claude=provider==='claude-api';
 const model=(claude?variables.ANTHROPIC_TEXT_MODEL:variables.SHIQU_LOCAL_MODEL)?.trim()||'';
 let base=anthropicBase;
 if(!claude){try{base=compatibleModelBaseUrl(variables.SHIQU_LOCAL_MODEL_BASE_URL?.trim()||defaultLocalModelBaseUrl);}catch{base='';}}
 const remote=!claude&&remoteModelBaseUrl(base);
 const key=(claude?variables.ANTHROPIC_API_KEY:remote?variables.SHIQU_LOCAL_API_KEY:undefined)?.trim()||'';
 const validModel=claude?validClaudeApiModel(model):validCompatibleModel(model,base);
 const issue=!base?'INVALID_ENDPOINT':!validModel?'INVALID_MODEL':claude&&!key?'SERVICE_AUTH':undefined;
 return {base,model,key,issue,label:claude?'Claude API':remote?'OpenAI 兼容':'本地模型'};
}

export function createHttpTextTransport(provider:HttpTextName,variables:Variables,transport:typeof fetch,timeoutMs:number){
 const configuration=httpTextConfiguration(provider,variables),{base,model,key,issue,label}=configuration,claude=provider==='claude-api';
 const safeError=(error:unknown)=>{
  const code=error instanceof TextRequestError?error.message:error instanceof z.ZodError?'INVALID_OUTPUT':error instanceof Error&&/timeout|abort/i.test(error.name)?'TIMEOUT':'UNAVAILABLE';
  const messages:Record<string,string>={INVALID_ENDPOINT:'请填写本机 /v1 地址或远程 HTTPS Base URL。',INVALID_MODEL:claude?'请选择受支持的 Claude 模型。':'请检查模型 ID。本机模式须选择已安装的本地模型。',
   MODEL_UNAVAILABLE:'找不到指定模型，请检查模型 ID 和访问权限。',SERVICE_AUTH:'请检查 API 密钥与模型权限。',SERVICE_QUOTA:'请检查所用服务的余额和配额。',RATE_LIMITED:'请求受限，请稍后重试。',
   REQUEST_REJECTED:claude?'请求被拒绝，请检查模型是否支持结构化输出，以及 Claude Console 的组织和工作区支出上限。':'请求被拒绝，请检查模型的 JSON Schema 支持。',
   REFUSED:'模型拒绝生成，请检查制作要求。',TRUNCATED:'结果被截断，请检查模型的上下文及输出上限。',INVALID_OUTPUT:'返回结果未通过结构化校验。',TIMEOUT:'等待超时，可重试当前步骤。'};
  return label+'：'+(messages[code]||'请求未完成，请检查服务和网络状态。');
 };
 const headers:Record<string,string>=claude?{'anthropic-version':'2026-10-21',Authorization:'Bearer '+key}:key?{Authorization:'Bearer '+key}:{};
 async function request(route:string,body?:unknown,signal?:AbortSignal){
  if(issue)throw new TextRequestError(issue);
  const requestTimeout=AbortSignal.timeout(body?timeoutMs:10000);
  const options:RequestInit={headers,redirect:'error',signal:signal?AbortSignal.any([requestTimeout,signal]):requestTimeout};
  if(body){options.method='POST';options.headers={...headers,'Content-Type':'application/json'};options.body=JSON.stringify(body);beforePaidSend();}
  const response=await transport(base+route,options);
  if(!response.ok){
   await response.body?.cancel();
   const code=response.status===401||response.status===403?'SERVICE_AUTH':response.status===402?'SERVICE_QUOTA':response.status===429?'RATE_LIMITED':response.status===404?'MODEL_UNAVAILABLE':response.status===400?'REQUEST_REJECTED':'UNAVAILABLE';
   throw new TextRequestError(code);
  }
  let value:unknown;
  try{value=await response.json();}catch{options.signal?.throwIfAborted();throw new TextRequestError('INVALID_OUTPUT');}
  return {value,requestId:responseId.safeParse(response.headers.get('request-id')??response.headers.get('x-request-id')).data??null};
 }
 return {
  ...configuration,safeError,message:issue?safeError(new TextRequestError(issue)):undefined,
  async check(){
   const {value}=await request(claude?'/models/'+encodeURIComponent(model):'/models');
   if(claude){modelDetails.parse(value);return;}
   if(!modelList.parse(value).data.some(item=>item.id===model||!model.includes(':')&&item.id===model+':latest'))throw new TextRequestError('MODEL_UNAVAILABLE');
  },
  async text(instructions:string,payload:unknown,schema:unknown,maxOutputTokens:number,signal?:AbortSignal){
   const content=JSON.stringify(payload),outputSchema=claude?claudeSchema(schema):schema;
   const format={type:'json_schema',schema:outputSchema};
   const user={role:'user',content};
   const body=claude?{model,system:instructions,messages:[user],max_tokens:maxOutputTokens,output_config:{format}}:{
    model,messages:[{role:'system',content:instructions},user],max_tokens:maxOutputTokens,stream:false,response_format:{type:format.type,json_schema:{name:'story_result',schema:outputSchema,strict:true}},
   };
   const {value,requestId:headerId}=await request(claude?'/messages':'/chat/completions',body,signal);
   const meta=receipt.parse(value),actualModel=meta.model||model,requestId=meta.id||headerId;
   const callUsage=meta.usage??null;
   recordPaidResponse({requestId,usage:callUsage});
   const fail=(code:string)=>new TextRequestError(code,callUsage);
   let answer:string|null|undefined;
   if(claude){
    const response=claudeResponse.parse(value);
    if(response.stop_reason==='refusal')throw fail('REFUSED');
    if(response.stop_reason==='max_tokens')throw fail('TRUNCATED');
    if(response.stop_reason!=='end_turn'&&response.stop_reason!=='stop_sequence')throw fail('INVALID_OUTPUT');
    answer=response.content.filter(block=>block.type==='text').map(block=>block.text).join('');
   }else{
    const [choice]=localResponse.parse(value).choices;
    if(choice.message.refusal||choice.finish_reason==='content_filter')throw fail('REFUSED');
    if(choice.finish_reason==='length')throw fail('TRUNCATED');
    if(choice.finish_reason!=='stop')throw fail('INVALID_OUTPUT');
    answer=choice.message.content;
   }
   if(!answer)throw fail('INVALID_OUTPUT');
   let parsed:unknown;
   try{parsed=JSON.parse(answer);}catch{throw fail('INVALID_OUTPUT');}
   return {value:parsed,model:actualModel,requestId,usage:callUsage,promptRecord:promptRecord(instructions,payload,outputSchema)};
  },
 };
}
