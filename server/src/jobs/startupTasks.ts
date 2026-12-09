import { errorMessage } from '../utils/errors.js';

/**
 * One-off tasks run once at boot when MongoDB is connected: optional demo seeding,
 * optional collection sync, legacy data seeding, the internal scheduler and Cloudinary.
 * Each task is isolated: a failure is logged and never stops the server from starting.
 */
export async function runStartupTasks() {
  const isProduction = process.env.NODE_ENV === 'production';
  if (isProduction && (process.env.SEED_DEMO_WORKSPACE === 'true' || process.env.AUTO_SEED_DEMO_IF_EMPTY === 'true')) {
    console.warn('[seed] Ignoring SEED_DEMO_WORKSPACE / AUTO_SEED_DEMO_IF_EMPTY while NODE_ENV=production.');
  }

  if (!isProduction && process.env.SEED_DEMO_WORKSPACE === 'true') {
    try {
      const { seedDemoWorkspace } = await import('../database/seeders/demoWorkspace.seeder.js');
      await seedDemoWorkspace();
    } catch (error) {
      console.error('[seed] Failed:', error);
    }
  }

  if (!isProduction && process.env.AUTO_SEED_DEMO_IF_EMPTY === 'true') {
    try {
      const User = (await import('../models/User.js')).default;
      const userCount = await User.countDocuments();
      if (userCount === 0) {
        const { seedDemoWorkspace } = await import('../database/seeders/demoWorkspace.seeder.js');
        console.log('[seed] AUTO_SEED_DEMO_IF_EMPTY: no users in MongoDB; seeding demo workspace.');
        await seedDemoWorkspace();
      }
    } catch (error) {
      console.error('[seed] AUTO_SEED_DEMO_IF_EMPTY failed:', error);
    }
  }

  if (process.env.SYNC_DB_ON_START === 'true') {
    try {
      const { syncDatabaseCollections } = await import('../services/databaseCollections.service.js');
      const synced = await syncDatabaseCollections();
      console.log(
        '[db] SYNC_DB_ON_START: collections →',
        synced.collections.map((c) => c.collection).join(', ')
      );
    } catch (error) {
      console.error('[db] SYNC_DB_ON_START failed:', errorMessage(error));
    }
  }

  try {
    const { seedLegacyTrustedPartnersIfEmpty } = await import('../services/trustedPartner.service.js');
    const seeded = await seedLegacyTrustedPartnersIfEmpty();
    if (seeded) {
      console.log('[seed] Inserted legacy trusted partners into MongoDB.');
    }
  } catch (error) {
    console.error('[seed] legacy trusted partners failed:', errorMessage(error));
  }

  try {
    const { startInternalScheduler } = await import('./scheduler.js');
    startInternalScheduler();
  } catch (error) {
    console.error('[scheduler] Failed to start:', errorMessage(error));
  }

  try {
    const { configureCloudinary } = await import('../config/cloudinary.js');
    configureCloudinary();
  } catch {
    /* optional dependency */
  }
}
