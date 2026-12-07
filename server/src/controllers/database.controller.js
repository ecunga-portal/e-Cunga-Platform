import { listDatabaseCollectionsMeta, syncDatabaseCollections } from '../services/databaseCollections.service.js';

/** Create/update collections and sync indexes from Mongoose schemas */
export async function syncCollections(_req, res) {
  try {
    const summary = await syncDatabaseCollections();
    res.json({
      ok: true,
      message: 'Collections ensured and indexes synchronized.',
      ...summary,
    });
  } catch (error) {
    console.error('[database/sync]', error);
    res.status(500).json({ error: error.message || 'Database sync failed.' });
  }
}

/** Inspect database and model-backed collection names */
export async function getStatus(_req, res) {
  try {
    const meta = await listDatabaseCollectionsMeta();
    res.json({ ok: true, ...meta });
  } catch (error) {
    console.error('[database/status]', error);
    res.status(500).json({ error: error.message || 'Failed to read database status.' });
  }
}
