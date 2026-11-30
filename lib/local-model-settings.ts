// 共用本地推理地址边界。文字与嵌入保留各自的协议路径。
export const defaultLocalModelBaseUrl='http://127.0.0.1:11434/v1';

export function localModelOrigin(value:string,paths:readonly string[]):URL{
 let url:URL;
 try{url=new URL(value);}catch{throw Error('请输入有效的本地模型服务地址。');}
 if(value.length>300||url.protocol!=='http:'||!['localhost','127.0.0.1','[::1]','host.docker.internal'].includes(url.hostname)||url.username||url.password||url.search||url.hash||!paths.includes(url.pathname)){
  throw Error('地址仅支持本机或容器宿主机的 HTTP 模型服务。');
 }
 return url;
}

export function localModelBaseUrl(value:string){return localModelOrigin(value,['/v1','/v1/']).origin+'/v1';}

export function compatibleModelBaseUrl(value:string){
 if(!value.startsWith('https://'))return localModelBaseUrl(value);
 const url=new URL(value);
 // eslint-disable-next-line no-control-regex
 if(value.length>300||/[\s\u0000-\u001f\u007f?#\\]/.test(value)||!url.hostname||url.username||url.password||url.pathname.includes('%')){
  throw Error('请输入有效的 HTTPS Base URL。');
 }
 return url.origin+url.pathname.replace(/\/+$/,'');
}
export function remoteModelBaseUrl(value:string|undefined){return value?.startsWith('https://')===true;}
export function validCompatibleModel(model:string,baseUrl:string|undefined){
 return remoteModelBaseUrl(baseUrl)?/^[\w][\w./:-]{0,159}$/.test(model):validLocalModel(model);
}

export function validLocalModel(model:string){
 return /^[\w][\w./:-]{0,159}$/.test(model)&&!/(?:^|[:/-])cloud(?:$|[:/-])/i.test(model);
}

export function validClaudeApiModel(model:string){return /^[\w][\w.-]{0,159}$/.test(model);}
