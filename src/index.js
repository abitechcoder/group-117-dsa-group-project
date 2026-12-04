import { initDb } from './db/database.js';
import { SqliteBookingRepository } from './repositories/sqliteBookingRepo.js';
import { createAppServer } from './server.js';

const dbPath = process.env.DB_PATH || './data/ticketing.sqlite';
const db = initDb(dbPath);
const bookingRepo = new SqliteBookingRepository(db);
const server = createAppServer({ bookingRepo });

const PORT = Number(process.env.PORT) || 3000;
server.listen(PORT, () => {
  console.log(`Ticketing server running at http://localhost:${PORT}`);
});
