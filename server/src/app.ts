import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import compression from 'compression';
import { connectDatabase } from './config/database.js';
import { buildCorsOptions } from './config/cors.js';
import { registerDatabaseRoutes, registerHealthRoutes, registerPublicRoutes } from './routes/index.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { runStartupTasks } from './jobs/startupTasks.js';
import { startKeepAlive } from './jobs/keepAlive.js';

/**
 * Builds the Express application:
 * 1. connect MongoDB (falls back to demo mode)  2. global middleware
 * 3. routes (see routes/index.js)               4. 404 + error handlers
 */
export async function createApp() {
  const database = await connectDatabase();
  const app = express();
  const corsOptions = buildCorsOptions();

  app.use(cors(corsOptions));
  app.options('*', cors(corsOptions));
  // Compress all responses 
  app.use(compression());
  app.use(express.json({ limit: '4mb' }));

  registerHealthRoutes(app, database);
  registerPublicRoutes(app);

  if (database.connected) {
    await runStartupTasks();
  }
  await registerDatabaseRoutes(app, database);

  app.use(notFound);
  app.use(errorHandler);

  startKeepAlive();

  return { app, database };
}
