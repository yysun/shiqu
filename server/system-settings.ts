// 共用原生设置库。首次启用新提供方前备份原设置，再提交 v3 设置和凭据。
// 桌面 HTTP 只打开已有库，缺失或损坏时拒绝访问，不创建替代配置。
import {DatabaseSync} from 'node:sqlite';
import {existsSync,mkdirSync,lstatSync,openSync,closeSync,chmodSync,constants,readFileSync,fsyncSync,unlinkSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {defaultSystemSettings,systemSettingsSchema,validApiKey,resetProviderSettings,effectiveImageProvider,isApiProvider} from '../lib/system-settings.ts';
import type {SystemSettings,ProviderName,ApiProviderName} from '../lib/system-settings.ts';
import {defaultLocalModelBaseUrl,remoteModelBaseUrl} from '../lib/local-model-settings.ts';
export type KeyChange={provider:ApiProviderName;value:string|null};
const failure='无法读取或保存共享设置数据库；请检查权限或使用兼容版本，不会自动重建已有配置。';
const credentialsV3="ALTER TABLE desktop_credentials RENAME TO old_credentials; CREATE TABLE desktop_credentials(name TEXT PRIMARY KEY CHECK(name IN ('gemini','openai','claude-api','deepseek','local')),value TEXT NOT NULL); INSERT INTO desktop_credentials SELECT name,value FROM old_credentials; DROP TABLE old_credentials; PRAGMA user_version=3;";
// 开发版 v3 可能缺少其后加入的凭据槽。
function settingsFormat(db:DatabaseSync){
 const version=Number(db.prepare('PRAGMA user_version').get()!.user_version);
 const schema=db.prepare("SELECT sql FROM sqlite_schema WHERE name='desktop_credentials' AND type='table'").get()?.sql;
 return {version,deepSeekKey:typeof schema==='string'&&schema.includes("'deepseek'"),compatibleKey:typeof schema==='string'&&schema.includes("'local'")};
}
export class SystemSettingsStore{
 private db:DatabaseSync;
 private filename:string;
 constructor(filename:string,library:string,options:{existingOnly?:boolean}={}){
  this.filename=filename;
  if(options.existingOnly&&(!existsSync(filename)||!lstatSync(filename).isFile()))throw Error(failure);
  const folder=path.dirname(filename);mkdirSync(folder,{recursive:true,mode:0o700});
  if(!lstatSync(folder).isDirectory())throw Error(failure);
  if(!existsSync(filename)){
   try{closeSync(openSync(filename,constants.O_CREAT|constants.O_EXCL|constants.O_WRONLY|constants.O_NOFOLLOW,0o600));}
   catch(error){if((error as NodeJS.ErrnoException).code!=='EEXIST')throw Error(failure);}
  }
  if(!lstatSync(filename).isFile())throw Error(failure);
  if(process.platform!=='win32'){chmodSync(folder,0o700);chmodSync(filename,0o600);}
  this.db=new DatabaseSync(filename);
  try{
   this.db.exec('PRAGMA busy_timeout=2000; PRAGMA secure_delete=ON; PRAGMA temp_store=MEMORY; BEGIN IMMEDIATE');
   const version=this.db.prepare('PRAGMA user_version').get()!.user_version;
   if(version===0){
    if(options.existingOnly)throw Error(failure);
    if(this.db.prepare("SELECT count(*) AS n FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'").get()!.n!==0)throw Error();
    const legacy=path.join(folder,'settings.json');
    const settings=existsSync(legacy)?this.validate(JSON.parse(readFileSync(legacy,'utf8'))):defaultSystemSettings(library);
    if(existsSync(legacy)){settings.libraryConfigured=true;settings.providerConfigured=settings.provider==='codex'||settings.provider==='readonly';}
    this.db.exec("CREATE TABLE desktop_settings(id INTEGER PRIMARY KEY CHECK(id=1),value TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 0); CREATE TABLE desktop_credentials(name TEXT PRIMARY KEY CHECK(name IN ('gemini','openai')),value TEXT NOT NULL); PRAGMA user_version=2;");
    this.db.prepare('INSERT INTO desktop_settings(id,value) VALUES(1,?)').run(JSON.stringify(settings));
   }else if(version===1){
    const settings=this.settings();
    settings.libraryConfigured=true;settings.providerConfigured=settings.provider==='codex'||this.key('gemini').length>0;
    this.db.exec("ALTER TABLE desktop_settings ADD COLUMN revision INTEGER NOT NULL DEFAULT 0; ALTER TABLE desktop_credentials RENAME TO old_credentials; CREATE TABLE desktop_credentials(name TEXT PRIMARY KEY CHECK(name IN ('gemini','openai')),value TEXT NOT NULL); INSERT INTO desktop_credentials SELECT * FROM old_credentials; DROP TABLE old_credentials; PRAGMA user_version=2;");
    this.db.prepare('UPDATE desktop_settings SET value=? WHERE id=1').run(JSON.stringify(settings));
   }else if(version!==2&&version!==3)throw Error();
   this.settings();this.revision();this.db.prepare('SELECT name,value FROM desktop_credentials LIMIT 0').all();
   if(this.db.prepare('PRAGMA quick_check').get()!.quick_check!=='ok')throw Error();
   this.db.exec('COMMIT');
  }catch{try{this.db.exec('ROLLBACK');}catch{/* No transaction for an unreadable database. */}this.db.close();throw Error(failure);}
 }
 private validate(value:unknown){
  const settings=systemSettingsSchema.parse(value);
  if(!path.isAbsolute(settings.dataDirectory)||settings.cloudflaredPath&&!path.isAbsolute(settings.cloudflaredPath))throw Error();
  if(process.platform==='win32'&&(settings.provider==='codex'||effectiveImageProvider(settings)==='codex'))throw Error('Codex 不支持原生 Windows，请选择 OpenAI API、Gemini 或只读。');
  const {lanEnabled:_,...saved}=settings;void _;
  // "Same as text" is stored as unset so older builds can still read the settings.
  if(saved.imageProvider===saved.provider)delete saved.imageProvider;
  return saved;
 }
 settings():SystemSettings{
  try{return this.validate(JSON.parse(this.db.prepare('SELECT value FROM desktop_settings WHERE id=1').get()!.value as string));}
  catch{throw Error(failure);}
 }
 revision(){return Number(this.db.prepare('SELECT revision FROM desktop_settings WHERE id=1').get()!.revision);}
 snapshot(){
  const row=this.db.prepare("SELECT value,revision,EXISTS(SELECT 1 FROM desktop_credentials WHERE name='gemini' AND length(value)>0) AS gemini,EXISTS(SELECT 1 FROM desktop_credentials WHERE name='openai' AND length(value)>0) AS openai,EXISTS(SELECT 1 FROM desktop_credentials WHERE name='claude-api' AND length(value)>0) AS claude,EXISTS(SELECT 1 FROM desktop_credentials WHERE name='deepseek' AND length(value)>0) AS deepseek,EXISTS(SELECT 1 FROM desktop_credentials WHERE name='local' AND length(value)>0) AS compatible FROM desktop_settings WHERE id=1").get()!;
  return {settings:this.validate(JSON.parse(row.value as string)),revision:Number(row.revision),keyPresent:{gemini:!!row.gemini,openai:!!row.openai,'claude-api':!!row.claude,deepseek:!!row.deepseek,local:!!row.compatible}};
 }
 // 一条查询读取地址和密钥，防止并发换地址时交叉使用不同修订的值。
 providerConfiguration(){
  const row=this.db.prepare("SELECT value,revision,(SELECT value FROM desktop_credentials WHERE name=json_extract(s.value,'$.provider')) AS textKey,(SELECT value FROM desktop_credentials WHERE name=json_extract(s.value,'$.imageProvider')) AS imageKey,EXISTS(SELECT 1 FROM desktop_credentials WHERE length(value)>0) AS hasSavedKeys FROM desktop_settings s WHERE id=1").get()!;
  return {settings:this.validate(JSON.parse(row.value as string)),revision:Number(row.revision),key:(row.textKey as string|null)||'',imageKey:(row.imageKey as string|null)||'',hasSavedKeys:!!row.hasSavedKeys};
 }
 key(provider:ProviderName){
  if(!isApiProvider(provider))return '';
  return (this.db.prepare('SELECT value FROM desktop_credentials WHERE name=?').get(provider)?.value as string|undefined)||'';
 }
 private settingsBackup(format:ReturnType<typeof settingsFormat>){
  const backupFile=path.join(path.dirname(this.filename),`settings-v${format.version}-backup-${randomUUID()}.sqlite`);
  closeSync(openSync(backupFile,constants.O_CREAT|constants.O_EXCL|constants.O_WRONLY|constants.O_NOFOLLOW,0o600));
  try{
   this.db.prepare('VACUUM INTO ?').run(backupFile);
   const backup=new DatabaseSync(backupFile,{readOnly:true});
   let revision:number;
   try{
    const row=backup.prepare('SELECT value,revision FROM desktop_settings WHERE id=1').get()!;
    this.validate(JSON.parse(row.value as string));
    backup.prepare('SELECT name,value FROM desktop_credentials LIMIT 0').all();
    const savedFormat=settingsFormat(backup);
    if(savedFormat.version!==format.version||savedFormat.deepSeekKey!==format.deepSeekKey||savedFormat.compatibleKey!==format.compatibleKey||backup.prepare('PRAGMA quick_check').get()!.quick_check!=='ok')throw Error();
    revision=Number(row.revision);
   }finally{backup.close();}
   const fd=openSync(backupFile,'r+');try{fsyncSync(fd);}finally{closeSync(fd);}
   return {backupFile,revision,...format};
  }catch(error){try{unlinkSync(backupFile);}catch{/* 只清理本次创建的副本。 */}throw error;}
 }
 // Key changes may target the text provider or a separate image provider, never an unused provider.
 save(patch:Partial<SystemSettings>,key?:KeyChange|KeyChange[],expectedRevision?:number){
  let backup:ReturnType<SystemSettingsStore['settingsBackup']>|undefined,writing=false;
  try{
   const changes=key?Array.isArray(key)?key:[key]:[];
   const needsDeepSeek=(settings:Partial<SystemSettings>)=>settings.provider==='deepseek'||!!settings.deepSeekTextModel||changes.some(change=>change.provider==='deepseek');
   const needsUpgrade=(format:ReturnType<typeof settingsFormat>,settings:Partial<SystemSettings>)=>
    !format.deepSeekKey&&needsDeepSeek(settings)||!format.compatibleKey&&(remoteModelBaseUrl(settings.localModelBaseUrl)||changes.some(change=>change.provider==='local'&&change.value!==null))||format.version===2&&(settings.provider==='local'||settings.provider==='claude-api'||!!settings.claudeApiModel||!!settings.localModel||!!settings.localModelBaseUrl);
   const format=settingsFormat(this.db);
   if(needsUpgrade(format,patch)){
    if(expectedRevision!==undefined&&this.revision()!==expectedRevision)throw Error('SETTINGS_CHANGED');
    backup=this.settingsBackup(format);
   }
   this.db.exec('BEGIN IMMEDIATE');writing=true;
   if(expectedRevision!==undefined&&this.revision()!==expectedRevision)throw Error('SETTINGS_CHANGED');
   const current=this.settings(),settings=this.validate({...current,...patch}),currentFormat=settingsFormat(this.db);
   if(needsUpgrade(currentFormat,settings)){
    if(!backup||backup.revision!==this.revision()||backup.version!==currentFormat.version||backup.deepSeekKey!==currentFormat.deepSeekKey||backup.compatibleKey!==currentFormat.compatibleKey)throw Error('SETTINGS_CHANGED');
    this.db.exec(credentialsV3);
   }
   const active=new Set([settings.provider,effectiveImageProvider(settings)]);
   if(changes.some(change=>!active.has(change.provider))||new Set(changes.map(change=>change.provider)).size!==changes.length)throw Error();
   if((current.localModelBaseUrl||defaultLocalModelBaseUrl)!==(settings.localModelBaseUrl||defaultLocalModelBaseUrl)){
    this.db.prepare("DELETE FROM desktop_credentials WHERE name='local'").run();
   }
   for(const change of changes){
    if(change.provider==='local'&&change.value!==null&&!remoteModelBaseUrl(settings.localModelBaseUrl))throw Error('LOCAL_COMPATIBLE_KEY');
    if(change.value===null)this.db.prepare('DELETE FROM desktop_credentials WHERE name=?').run(change.provider);
    else this.db.prepare('INSERT INTO desktop_credentials VALUES(?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value').run(change.provider,validApiKey(change.value));
   }
   this.db.prepare('UPDATE desktop_settings SET value=?,revision=revision+1 WHERE id=1').run(JSON.stringify(settings));
   this.db.exec('COMMIT');return settings;
  }catch(error){
   if(writing)this.db.exec('ROLLBACK');
   if(backup)try{unlinkSync(backup.backupFile);}catch{/* 已有副本留待人工检查。 */}
   const code=(error as Error).message;
   throw Error(code==='SETTINGS_CHANGED'?'设置已由另一入口修改，请重新读取后保存。':code==='LOCAL_COMPATIBLE_KEY'?'API 密钥只可用于远程 HTTPS 地址。':failure);
  }
 }
 resetProviders(expectedRevision?:number,preservePaths=false){
  this.db.exec('BEGIN IMMEDIATE');
  try{
   if(expectedRevision!==undefined&&this.revision()!==expectedRevision)throw Error('SETTINGS_CHANGED');
   const current=this.settings(),settings=resetProviderSettings(current);
   if(preservePaths){settings.codexPath=current.codexPath;settings.codexHome=current.codexHome;}
   this.db.exec('DELETE FROM desktop_credentials');
   this.db.prepare('UPDATE desktop_settings SET value=?,revision=revision+1 WHERE id=1').run(JSON.stringify(settings));this.db.exec('COMMIT');
  }catch(error){this.db.exec('ROLLBACK');throw Error((error as Error).message==='SETTINGS_CHANGED'?'设置已由另一入口修改，请重新读取后保存。':failure);}
 }
 close(){this.db.close();}
}
