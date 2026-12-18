import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { MongoClient } from 'mongodb';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '../../.env') });

const uri = (process.env.MONGO_URI || process.env.MONGODB_URI)?.trim() ?? '';
if (!uri) {
  console.error('MONGODB_URI is not set. Add it to server/.env.');
  process.exit(1);
}
async function main() {
  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db('ecunga');
  
  const uid = 'f75a4019-4b5a-4d1a-b0bf-4b39308375e2';
  const result = await db.collection('stockitems').updateMany(
    { ownerId: uid },
    { $set: { location: 'HQ Kigali', department: 'Operation' } }
  );
  console.log('Updated ' + result.modifiedCount + ' items.');

  await client.close();
}
main().catch(console.error);
