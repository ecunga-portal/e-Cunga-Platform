import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../../src/models/User.js';

const uri = (process.env.MONGO_URI || process.env.MONGODB_URI);
if (!uri) throw new Error('MONGODB_URI is not set.');
await mongoose.connect(uri);

const users = await User.find({ 
  $or: [
    { fullName: /Hirwa/i },
    { fullName: /Igiraneza/i },
    { email: /teletech/i },
    { email: /uwabera/i }
  ]
}).lean();

console.log('--- USERS SEARCH ---');
users.forEach(u => {
  console.log(`${u.email} | ${u.fullName}: role=${u.role}, loc="${u.location}", dept="${u.department}", team="${u.team}", companyId=${u.companyId}`);
});

await mongoose.disconnect();
