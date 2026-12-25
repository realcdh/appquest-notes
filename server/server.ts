// diagnostics bootstrap: install crash/exception logging before any other import
import './diagnostics';
import { createApp, server, lakebase } from '@databricks/appkit';
import { setupRagTables } from './lib/rag-store';
import { setupChatRoutes } from './routes/chat-routes';
import { setupChatPersistenceRoutes } from './routes/chat-persistence-routes';
import { setupNoteRoutes } from './routes/note-routes';
import { setupChatTables } from './lib/chat-store';
import { setupNoteTables } from './lib/notes-store';
import { protectServer } from './security';

createApp({
  plugins: [lakebase(), server()],
  async onPluginsReady(appkit) {
    appkit.server.extend((app) => {
      app.disable('x-powered-by');
    });
    await setupNoteTables(appkit);
    await setupRagTables(appkit);
    await setupChatTables(appkit);
    setupNoteRoutes(appkit);
    setupChatRoutes(appkit);
    setupChatPersistenceRoutes(appkit);
  },
})
  .then((appkit) => protectServer(appkit.server.getServer()))
  .catch(console.error);
