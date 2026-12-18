/**
 * Invoices marked paid before amounts were tracked on "Mark as paid" kept amountPaid at 0, so their
 * balance still showed as owed. This sets amountPaid = amount on every invoice that is settled in full
 * (status paid / creditAndPaid, or a paidAt date) but records less than its amount as received.
 *
 * Dry run by default: lists what would change. Add --apply to write.
 *
 *   npm run db:backfill-paid-amounts -w server            # preview
 *   npm run db:backfill-paid-amounts -w server -- --apply # write
 *
 * Safe to re-run: already-correct invoices no longer match. Requires MONGODB_URI in .env (or environment).
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import Invoice from '../../src/models/Invoice.js';

const uri = (process.env.MONGO_URI || process.env.MONGODB_URI)?.trim();
if (!uri) {
  console.error('MONGODB_URI is not set.');
  process.exit(1);
}

const apply = process.argv.includes('--apply');

/** Settled in full, yet received is below the invoice amount. */
const filter = {
  $and: [
    { $or: [{ status: { $in: ['paid', 'creditAndPaid'] } }, { paidAt: { $ne: null } }] },
    { amount: { $gt: 0 } },
    { $expr: { $lt: [{ $ifNull: ['$amountPaid', 0] }, '$amount'] } },
  ],
};

try {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 20000 });

  const rows = await Invoice.find(filter).select('reference status amount amountPaid currency paidAt').lean();
  if (!rows.length) {
    console.log('Nothing to fix: every paid invoice already records its full amount as received.');
  } else {
    console.log(`${rows.length} paid invoice(s) with amountPaid below amount:\n`);
    for (const r of rows) {
      console.log(`  ${r.reference || r._id}  ${r.status}  ${r.currency || 'RWF'} ${r.amountPaid || 0} → ${r.amount}`);
    }
    if (apply) {
      const res = await Invoice.updateMany(filter, [{ $set: { amountPaid: '$amount' } }]);
      console.log(`\nUpdated ${res.modifiedCount} invoice(s).`);
    } else {
      console.log('\nDry run: nothing written. Re-run with --apply to update.');
    }
  }
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect().catch(() => {});
}
