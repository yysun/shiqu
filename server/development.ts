// Development uses the desktop/CLI provider defaults without passing saved credentials to Vite.
// 书库和端口仍由启动器选择。
import {desktopLibraryPaths} from './library-directory.ts';
import {SystemSettingsStore} from './system-settings.ts';
import {effectiveProviderVariables} from './cli-setup.ts';
import {startServer} from './start.ts';

const locations=desktopLibraryPaths(),store=new SystemSettingsStore(locations.settings,locations.library);
let variables:Record<string,string|undefined>;
try{variables=effectiveProviderVariables(store,process.env);}finally{store.close();}
await startServer({root:process.cwd(),variables,sharedProviderSettings:true,settingsProxyToken:process.env.SHIQU_LOCAL_SETTINGS_PROXY_TOKEN||''});
