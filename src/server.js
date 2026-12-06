import { loadConfig } from './config.js';
import { openDatabase } from './db/connection.js';
import { createApp } from './http/app.js';
import { createSqliteRepository } from './repositories/sqlite.js';
import { createClock } from './lib/clock.js';
import { createMockPaymentGateway } from './lib/mockPaymentGateway.js';
import { createBookingService } from './services/bookingService.js';
import { createWaitlistService } from './services/waitlistService.js';
import { createSeatService } from './services/seatService.js';
import { createMaintenanceJob } from './jobs/maintenance.js';

const config = loadConfig();
const db = openDatabase(config.dbPath);
const repository = createSqliteRepository(db);
const clock = createClock();
const paymentGateway = createMockPaymentGateway();
const waitlistService = createWaitlistService(repository, { clock });
const seatService = createSeatService(repository, waitlistService);
const ticketSecret = process.env.TICKET_SECRET;
const bookingService = createBookingService(repository, paymentGateway, {
  clock,
  seatService,
  ticketSecret,
});
const maintenance = createMaintenanceJob({
  repository,
  bookingService,
  waitlistService,
  clock,
});
const server = createApp({
  repository,
  paymentGateway,
  clock,
  bookingService,
  seatService,
  waitlistService,
});
const maintenanceTimer = setInterval(() => {
  maintenance.run().catch((error) => {
    console.error('Maintenance job failed:', error);
  });
}, 60 * 1000);

server.listen(config.port, () => {
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : config.port;
  console.log(`Server listening on http://localhost:${port}`);
});

function shutdown() {
  clearInterval(maintenanceTimer);
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
