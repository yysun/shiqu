// Run one local Node process; schema and book metadata initialization finish before listening.
import {startServer} from './start.ts';
import {desktopLibraryPaths} from './library-directory.ts';
import {SystemSettingsStore} from './system-settings.ts';
import {effectiveProviderVariables} from './cli-setup.ts';

const locations=desktopLibraryPaths(),store=new SystemSettingsStore(locations.settings,locations.library);
let variables:Record<string,string|undefined>;
try{variables=effectiveProviderVariables(store,process.env);}finally{store.close();}
await startServer({root:process.cwd(),variables,sharedProviderSettings:true});
