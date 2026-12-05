import { loadConfig } from './config.js';
import { openDatabase } from './db/connection.js';
import { createApp } from './http/app.js';
import { createSqliteRepository } from './repositories/sqlite.js';

const config = loadConfig();
const db = openDatabase(config.dbPath);
const repository = createSqliteRepository(db);
const server = createApp({ repository });

server.listen(config.port, () => {
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : config.port;
  console.log(`Server listening on http://localhost:${port}`);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
