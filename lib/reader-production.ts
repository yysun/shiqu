// Keep the browser contract independent of the server scheduler and future media handlers.
import type {SessionView,ProductionAction,GenerationControl} from './reader-model.ts';
import type {ProductionLifecycle,ProductionService} from './production-lifecycle.ts';
import type {RecoveryRequest,ReviewOverride} from './reader-recovery.ts';
import type {Story} from './content';
import type {Plan} from './reader-model.ts';
import type {ModelSnapshot} from './production-dag/document.ts';
import type {HostPrompt,HostSubmission} from '../server/host-work.ts';
import type {LocalBooks} from '../server/local-books.ts';
import type {ArtStyleId} from './reader-styles.ts';
export const productionViewerLeaseMs=30000;
export type LandscapeStatus={hostWaitingPage?:number;matchesSavedPages?:boolean;referenceError?:string;readUnavailable?:boolean;state:'idle'|'running'|'partial'|'completed';available:boolean;total:number;ready:number;images:string[];failed:number[];startToken?:string;defaultArtStyle?:ArtStyleId;retryToken?:string;modelToken?:string;error?:string;service?:ProductionService;control?:GenerationControl;controlAction?:'pause'|'resume';printId?:string;earlier?:EarlierLandscapeWork[]};
export type EarlierLandscapeWork=Pick<LandscapeStatus,'hostWaitingPage'|'referenceError'|'readUnavailable'|'state'|'ready'|'total'|'control'|'controlAction'|'startToken'|'retryToken'|'failed'|'error'|'printId'|'modelToken'|'service'>&{storyId:string;revision:number};
export type LandscapePrintSetInfo={id:string;storyId:string;artStyle?:ArtStyleId;createdAt:string;revision:number;ready:number;total:number;state:'running'|'paused'|'partial'|'completed';matchesSavedPages:boolean;discardable:boolean;awaitingSettle?:true;hostWaitingPage?:number;replaces?:string};
export type LandscapePrintSet=LandscapePrintSetInfo&{story:Story;images:string[]};
export type LandscapePdfMark={setId:string;label:string;revision?:number;draft:boolean};
/** 横图套图留在发起版本，故事与分镜是印刷时使用的快照。 */
export type LandscapePrint={id:string;story:Story;plan:Plan;frameKeys?:string[];control:'active'|'paused';modelSnapshot?:ModelSnapshot;replaces?:string;drawBy?:'host';style?:{artStyle:ArtStyleId;artStylePrompt?:string|null}};
export type LandscapeFrameRefresh={setId:string;page:number};
export type LandscapeCommand={startToken:string;artStyle?:ArtStyleId;refresh?:never;drawBy?:'host'}|{startToken:string;refresh:LandscapeFrameRefresh;artStyle?:never;drawBy?:'host'}|{retryToken:string}|{modelToken:string}|{control:'pause'|'resume';printId?:string}|{discardPrintId:string};
export type CliStoryScope={
 setPermission(permission:'none'|'text'|'all'):void;
 finish(result:'restore'|'release'|'hold',storyId?:string):void;
};
/** 快照读者：阅读器把 CLI 留下的等待投影为「已保存，等待继续」，CLI 读取原状态。 */
export type SnapshotAudience='reader'|'cli';
export interface ReaderProduction{
 reserveCliStories?(ownerId:string,ids:string[]):CliStoryScope;
 beginCliRun?(ownerId:string,id:string,draw:boolean):Promise<CliStoryScope>;
 continueCliStory?(ownerId:string,id:string):()=>void;
 referencesChanged?():void;
 wake():void;
 control(ownerId:string,id:string,action:ProductionAction,requestId?:string,checkService?:boolean,accepted?:()=>void,paused?:boolean):Promise<SessionView>;
 hostWork?(ownerId:string,id:string,books:LocalBooks,refresh?:boolean):Promise<{steps:HostPrompt[];reason?:string;completed?:true}>;
 submitHost?(ownerId:string,id:string,submission:HostSubmission,books:LocalBooks):Promise<{requestId:string;applied:string}>;
 overrideReview(ownerId:string,id:string,command?:ReviewOverride,accepted?:()=>void):Promise<SessionView>;
 request(ownerId:string,id:string,viewerId:string,page:number,retry?:boolean):Promise<SessionView>;
 leave(ownerId:string,id:string,viewerId:string):Promise<void>;
 managed(ownerId:string,id:string):Promise<boolean>;
 shelfSnapshots(ownerId:string,includeTimings?:boolean,audience?:SnapshotAudience):Promise<SessionView[]>;
 deletedLifecycles?(ownerId:string):Map<string,ProductionLifecycle>;
 snapshot(ownerId:string,id:string,audience?:SnapshotAudience):Promise<SessionView>;
 recover(ownerId:string,id:string,command:RecoveryRequest,checkService?:boolean,accepted?:()=>void):Promise<SessionView>;
 checkImage(ownerId:string,id:string,page:number,image:string):Promise<SessionView>;
 landscapeStatus(ownerId:string,id:string,host?:boolean):Promise<LandscapeStatus>;
 /** 制作 DAG 故事的审片状态：approved 可绘图，attention 需读者处理，pending 仍在审片；非 DAG 故事为 null。 */
 /** 这个编号已作为本篇的「继续制作」被接受；重放无需再检查服务配置。 */
 continueAccepted?(ownerId:string,id:string,requestId:string):Promise<boolean>;
 reviewState?(ownerId:string,id:string):Promise<'approved'|'attention'|'pending'|null>;
 startLandscape(ownerId:string,id:string,command:LandscapeCommand,beforeDrawing?:()=>Promise<unknown>):Promise<LandscapeStatus>;
 landscapePrintSets(ownerId:string,id:string):Promise<LandscapePrintSet[]>;
}
