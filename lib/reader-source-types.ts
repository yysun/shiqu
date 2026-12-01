// Persist source provenance and optional full chapters alongside the selected story's citation.
// Historical originals without chapter context remain valid saved checkpoints.
import {z} from 'zod';
import type {LocalSourceReference} from './reader-local-contract.ts';
import type {StoryBriefRecord} from './reader-story-brief.ts';
export type ChapterContext={title:string;text:string;source:LocalSourceReference};
export type ImportedSourceDisclosure={sourceNote:string;license:string;sources:{originalName:string;sourceUrl?:string}[]};
export const manuscriptTextLimit=12000;
export const manuscriptWebUrlSchema=z.string().trim().max(1000).refine(value=>{
 if(!/^https?:\/\//i.test(value)||/[\0\r\n\t]/.test(value))return false;
 try{const url=new URL(value);return !url.username&&!url.password;}catch{return false;}
},'网络底稿需要不含账号密码的 HTTP(S) 出处。');
const manuscriptFields={
 title:z.string().trim().min(1).max(100).regex(/^[^\0\r\n]+$/,'底稿标题请写在一行内。'),
 text:z.string().max(manuscriptTextLimit).refine(text=>!!text.trim()&&text.isWellFormed()&&!text.includes('\0'),'请提交完整、非空的底稿正文。'),
 author:z.string().trim().min(1).max(100).regex(/^[^\0\r\n]+$/,'底稿作者请写在一行内。').optional(),
};
export const manuscriptSchema=z.discriminatedUnion('kind',[
 z.object({...manuscriptFields,kind:z.literal('original')}).strict(),
 z.object({...manuscriptFields,kind:z.literal('web'),license:z.string().trim().min(1).max(1000).refine(value=>!value.includes('\0'),'授权说明含无效字符。'),
  url:manuscriptWebUrlSchema,
 }).strict(),
]);
export type Manuscript=z.infer<typeof manuscriptSchema>;
export type ManuscriptPreview=Pick<Extract<Manuscript,{kind:'web'}>,'title'|'text'|'url'>;
export type OriginalSource={title:string;text:string;url:string;kind:'passage'|'chapter';provider:string;retrievedAt:string;localSource?:LocalSourceReference;localParts?:{sectionId:string;title:string;text:string}[];chapterContext?:ChapterContext;storyBrief?:StoryBriefRecord;importedSourceDisclosure?:ImportedSourceDisclosure;manuscript?:{kind:Manuscript['kind'];author?:string;license?:string}};
export function verifiedOriginalPayload(original:OriginalSource){return {title:original.title,text:original.text,url:original.url,...(original.chapterContext?{chapterContext:original.chapterContext}:{})};}
export type SourceFailure={code:'SOURCE_HTTP_ERROR'|'SOURCE_INVALID_RESPONSE'|'SOURCE_TIMEOUT'|'SOURCE_NETWORK_ERROR';status?:number};
export type SourceResult={source:OriginalSource|null;message:string;searchUrl:string;failure?:SourceFailure};

// 准备阶段可以用已选候选的简介辅助核对出处。
export type SourceHint={sourceReference:string;candidateDescription?:string;sourceFingerprint?:string;adaptationNote?:string;pages?:{caption:string}[]};
