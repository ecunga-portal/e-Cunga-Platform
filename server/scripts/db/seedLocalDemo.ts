/**
 * Seeds a LOCAL database with a realistic demo workspace for every role:
 *
 *   • Platform admin (company_demo_1, from the standard demo seeder)
 *   • A demo hospital with a supervisor, clerk and accountant, plus stock
 *   • A demo supplier company with a supplier user, a product catalogue and stock movements
 *   • Purchase orders at every workflow stage (new → quoted → approved → invoiced → completed,
 *     plus cancelled orders and declined quotations) with matching invoices / payments
 *
 * Idempotent: every demo row uses a fixed `demo_` id and is replaced on each run.
 * Refuses to run against a non-local MongoDB unless `--allow-remote` is passed.
 *
 *   npm run db:seed-local            (from server/)
 */
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import mongoose, { type Model } from 'mongoose';
import Company from '../../src/models/Company.js';
import User from '../../src/models/User.js';
import StockItem from '../../src/models/StockItem.js';
import SupplierCatalogItem from '../../src/models/SupplierCatalogItem.js';
import Requisition from '../../src/models/Requisition.js';
import Invoice from '../../src/models/Invoice.js';
import ActivityLog from '../../src/models/ActivityLog.js';
import Consumption from '../../src/models/Consumption.js';
import MasterStockItem from '../../src/models/MasterStockItem.js';
import { seedDemoWorkspace } from '../../src/database/seeders/demoWorkspace.seeder.js';
import { getDemoPassword } from '../../src/config/demoEnv.js';
import { demoStockMovement } from './demoStockMovement.js';

const uri = (process.env.MONGO_URI || process.env.MONGODB_URI)?.trim();
if (!uri) {
  console.error('MONGO_URI is not set in server/.env.');
  process.exit(1);
}
const isLocal = /^mongodb:\/\/([^@/]*@)?(127\.0\.0\.1|localhost|0\.0\.0\.0)(:\d+)?\//i.test(uri);
if (!isLocal && !process.argv.includes('--allow-remote')) {
  console.error('Refusing to seed: MONGO_URI does not point at a local database. Pass --allow-remote to override.');
  process.exit(1);
}

/* ── Fixed ids ──────────────────────────────────────────────────────────── */

const HOSPITAL = 'demo_co_hospital';
const SUPPLIER_CO = 'demo_co_supplier';
const U = {
  supervisor: 'demo_u_supervisor',
  clerk: 'demo_u_clerk',
  accountant: 'demo_u_accountant',
  supplier: 'demo_u_supplier',
};
const HOSPITAL_NAME = 'Hope Valley Hospital (Demo)';
const SUPPLIER_NAME = 'MediSupply Rwanda (Demo)';
const LOCATION = 'Kigali — Main campus';
const DEPARTMENT = 'Pharmacy';
const SAMPLE_PDF = 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf';

const now = Date.now();
const daysAgo = (d: number, hours = 10) => {
  const t = new Date(now - d * 86400000);
  t.setHours(hours, (d * 7) % 60, 0, 0);
  return t;
};
const dateOnly = (offsetDays: number) => new Date(now + offsetDays * 86400000).toISOString().slice(0, 10);

/** Insert with explicit createdAt/updatedAt (Mongoose would otherwise stamp "now"). */
async function insertDated<T>(model: Model<T>, docs: Record<string, unknown>[]) {
  const raw = docs.map((d) => {
    const { createdAt, updatedAt, ...rest } = d as { createdAt?: Date; updatedAt?: Date };
    const obj = new model(rest).toObject() as Record<string, unknown>;
    obj.createdAt = createdAt ?? new Date();
    obj.updatedAt = updatedAt ?? obj.createdAt;
    return obj;
  });
  if (raw.length) await model.collection.insertMany(raw as never[]);
}

await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
try {
  /* Standard admin workspace + master catalogue suggestions. */
  await seedDemoWorkspace();
  const masterItems = [
    ['Surgical Gloves (sterile, size 7.5)', 'Medical Consumables', 'boxes'],
    ['N95 Respirator', 'Medical Consumables', 'boxes'],
    ['Sterile Gauze Swabs 10x10cm', 'Medical Consumables', 'packs'],
    ['Normal Saline 0.9% 500ml', 'Medications', 'bags'],
    ['Paracetamol 500mg tablets', 'Medications', 'packs'],
    ['Amoxicillin 500mg capsules', 'Medications', 'packs'],
    ['Hand Sanitizer 500ml', 'Sanitation', 'bottles'],
    ['Chlorine Disinfectant 5L', 'Sanitation', 'jerrycans'],
    ['Microscope Slides', 'Laboratory', 'boxes'],
    ['EDTA Blood Collection Tubes', 'Laboratory', 'trays'],
    ['Malaria Rapid Diagnostic Test', 'Laboratory', 'kits'],
    ['Disposable Syringes 5ml', 'Medical Materials', 'boxes'],
  ];
  for (const [name, category, unit] of masterItems) {
    await MasterStockItem.updateOne(
      { _id: `m_stk_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}` },
      { $set: { name, category, unit, sector: 'Healthcare', suggestedMin: 20, suggestedMax: 200 } },
      { upsert: true }
    );
  }

  /* Clear previous demo rows. */
  await Promise.all([
    Company.deleteMany({ _id: { $in: [HOSPITAL, SUPPLIER_CO] } }),
    User.deleteMany({ _id: { $in: Object.values(U) } }),
    StockItem.deleteMany({ _id: /^demo_/ }),
    SupplierCatalogItem.deleteMany({ _id: /^demo_/ }),
    Requisition.deleteMany({ _id: /^(demo_req_|Req-HopeValley-)/ }),
    Invoice.deleteMany({ _id: /^demo_/ }),
    ActivityLog.deleteMany({ companyId: { $in: [HOSPITAL, SUPPLIER_CO] } }),
    Consumption.deleteMany({ _id: /^demo_con_/ }),
  ]);

  /* Companies */
  await Company.create([
    {
      _id: HOSPITAL,
      name: HOSPITAL_NAME,
      type: 'Healthcare',
      industry: 'Healthcare',
      plan: 'enterprise',
      usersLimit: 25,
      skuLimit: 1000,
      location: 'Kigali',
      address: 'KG 7 Ave, Kigali',
      legalName: 'Hope Valley Hospital Ltd (Demo)',
      linkedSupplierCompanyIds: [SUPPLIER_CO],
    },
    {
      _id: SUPPLIER_CO,
      name: SUPPLIER_NAME,
      type: 'Healthcare',
      industry: 'Healthcare',
      isSupplierCompany: true,
      plan: 'professional',
      location: 'Kigali',
      address: 'KN 3 Rd, Kigali',
    },
  ]);

  /* Users */
  const passwordHash = await bcrypt.hash(getDemoPassword(), 10);
  const base = { passwordHash, isActive: true, invitePending: false, industry: 'Healthcare', timeZone: 'Africa/Kigali' };
  await User.create([
    { ...base, _id: U.supervisor, companyId: HOSPITAL, companyName: HOSPITAL_NAME, role: 'supervisor', fullName: 'Grace Uwase', email: 'supervisor@hopevalley.test', jobTitle: 'Head of Procurement', location: LOCATION, phone: '+250 788 100 001' },
    { ...base, _id: U.clerk, companyId: HOSPITAL, companyName: HOSPITAL_NAME, role: 'clerk', fullName: 'Eric Mugisha', email: 'clerk@hopevalley.test', jobTitle: 'Pharmacy store clerk', location: LOCATION, department: DEPARTMENT, team: DEPARTMENT, phone: '+250 788 100 002' },
    { ...base, _id: U.accountant, companyId: HOSPITAL, companyName: HOSPITAL_NAME, role: 'accountant', fullName: 'Aline Mukamana', email: 'accountant@hopevalley.test', jobTitle: 'Finance officer', location: LOCATION, phone: '+250 788 100 003' },
    { ...base, _id: U.supplier, companyId: SUPPLIER_CO, companyName: SUPPLIER_NAME, role: 'supplier', fullName: 'Jean Claude Habimana', email: 'supplier@medisupply.test', jobTitle: 'Sales manager', location: 'KN 3 Rd, Kigali', phone: '+250 788 200 001' },
  ]);

  /* Hospital stock (clerk scope: same location + department) */
  const stock: [string, string, string, number, number, number, number | null][] = [
    // name, category, unit, qty, min, max, expiry offset (days)
    ['Paracetamol 500mg tablets', 'Medications', 'packs', 340, 200, 1000, 300],
    ['Amoxicillin 500mg capsules', 'Medications', 'packs', 45, 100, 500, 40],
    ['Normal Saline 0.9% 500ml', 'Medications', 'bags', 22, 40, 150, 210],
    ['Surgical Gloves (sterile, size 7.5)', 'Medical Consumables', 'boxes', 60, 50, 200, null],
    ['Sterile Gauze Swabs 10x10cm', 'Medical Consumables', 'packs', 0, 100, 500, null],
    ['Hand Sanitizer 500ml', 'Sanitation', 'bottles', 80, 30, 100, 400],
    ['Malaria Rapid Diagnostic Test', 'Laboratory', 'kits', 18, 25, 120, 25],
    ['Disposable Syringes 5ml', 'Medical Materials', 'boxes', 150, 40, 300, 700],
  ];
  await insertDated(
    StockItem,
    stock.map(([name, category, unit, quantity, minThreshold, maxThreshold, exp], i) => ({
      _id: `demo_stk_${i + 1}`,
      companyId: HOSPITAL,
      name,
      sku: `HV-${String(i + 1).padStart(4, '0')}`,
      category,
      unit,
      quantity,
      minThreshold,
      maxThreshold,
      expiryDate: exp == null ? '' : dateOnly(exp),
      batchNumber: exp == null ? '' : `LOT-${2400 + i}`,
      location: LOCATION,
      department: DEPARTMENT,
      ownerId: U.clerk,
      createdAt: daysAgo(90 - i),
    }))
  );

  /* Stock movement in the hospital, so the supervisor's movement report has a history */
  const hospitalMoves = demoStockMovement({ stock, companyId: HOSPITAL, clerkId: U.clerk, location: LOCATION, department: DEPARTMENT, daysAgo });
  await insertDated(Consumption, hospitalMoves);

  /* Supplier catalogue */
  const catalog: [string, string, string, number, number, number, boolean, number | null][] = [
    // name, category, unit, price, qty, min, listed, expiry offset
    ['Paracetamol 500mg tablets', 'Medications', 'packs', 1500, 1200, 200, true, 420],
    ['Amoxicillin 500mg capsules', 'Medications', 'packs', 4200, 380, 100, true, 260],
    ['Normal Saline 0.9% 500ml', 'Medications', 'bags', 1800, 90, 120, true, 330],
    ['Surgical Gloves (sterile, size 7.5)', 'Medical Consumables', 'boxes', 9500, 260, 50, true, null],
    ['Sterile Gauze Swabs 10x10cm', 'Medical Consumables', 'packs', 2500, 0, 80, true, null],
    ['N95 Respirator', 'Medical Consumables', 'boxes', 18000, 40, 20, true, 600],
    ['Malaria Rapid Diagnostic Test', 'Laboratory', 'kits', 0, 75, 30, true, 60],
    ['EDTA Blood Collection Tubes', 'Laboratory', 'trays', 12000, 25, 30, true, 45],
    ['Chlorine Disinfectant 5L', 'Sanitation', 'jerrycans', 7000, 64, 20, false, null],
    ['Disposable Syringes 5ml', 'Medical Materials', 'boxes', 6500, 500, 100, false, 900],
  ];
  const catalogDocs = catalog.map(([name, category, unit, price, quantity, minThreshold, listed, exp], i) => ({
    _id: `demo_cat_${i + 1}`,
    companyId: SUPPLIER_CO,
    supplierId: U.supplier,
    name,
    sku: `MS-${String(i + 1).padStart(4, '0')}`,
    category,
    unit,
    price,
    quantity,
    minThreshold,
    maxThreshold: Math.max(minThreshold * 5, quantity, 100),
    description: '',
    storageLocation: i % 3 === 0 ? 'Warehouse A · cold room' : 'Warehouse A',
    batchNumber: exp == null ? '' : `MS-LOT-${3100 + i}`,
    expiryDate: exp == null ? '' : dateOnly(exp),
    listed,
    createdAt: daysAgo(80 - i * 2),
  }));
  await insertDated(SupplierCatalogItem, catalogDocs);

  /* Supplier stock movements (drives the inventory movement report) */
  const moves: [number, 'received' | 'issued', number, string, number][] = [
    // catalog index, direction, qty, reason, days ago
    [0, 'received', 500, 'New delivery from manufacturer', 40],
    [1, 'issued', 120, 'Supplied to facility', 33],
    [3, 'received', 100, 'New delivery from manufacturer', 28],
    [0, 'issued', 300, 'Supplied to facility', 21],
    [4, 'issued', 60, 'Supplied to facility', 14],
    [7, 'issued', 5, 'Damaged / quality rejected', 9],
    [2, 'received', 40, 'Transfer in', 6],
    [6, 'issued', 10, 'Expired — disposed', 3],
    [3, 'issued', 40, 'Supplied to facility', 1],
  ];
  /*
   * Each movement records the balance it left behind, like the API does. Today's quantity is the
   * balance after the latest movement, so walk each product's movements newest first to get the
   * earlier balances; what is left is the quantity it was registered with.
   */
  const movements: Record<string, unknown>[] = [];
  catalogDocs.forEach((c, i) => {
    const own = moves.filter(([idx]) => idx === i).sort((x, y) => x[4] - y[4]);
    let balance = c.quantity;
    for (const [, dir, qty, reason, ago] of own) {
      const delta = dir === 'received' ? qty : -qty;
      movements.push({
        companyId: SUPPLIER_CO,
        userId: U.supplier,
        action: dir === 'received' ? 'supplier.stock.received' : 'supplier.stock.issued',
        payload: { meta: { listingId: c._id, name: c.name, unit: c.unit, delta, quantityAfter: balance, reason } },
        createdAt: daysAgo(ago, 14),
      });
      balance -= delta;
    }
    movements.push({
      companyId: SUPPLIER_CO,
      userId: U.supplier,
      action: 'supplier.catalog.created',
      payload: { meta: { listingId: c._id, name: c.name, unit: c.unit, delta: balance, quantityAfter: balance, reason: 'Product registered' } },
      createdAt: daysAgo(80 - i * 2),
    });
  });
  await insertDated(ActivityLog, movements);

  /* Purchase orders across every stage */
  type Line = { description: string; quantity: number; unit: string; estimatedCost?: number; suppliedQuantity?: number | null };
  type Inv = {
    status: string;
    type?: 'proforma' | 'final';
    amount: number;
    amountPaid?: number;
    paidAt?: Date;
    finalInvoiceUrl?: string;
    deliveryNoteUrl?: string;
    paymentDeadline?: Date;
    notes?: string;
  };
  interface Order {
    n: number;
    title: string;
    status: string;
    priority: 'low' | 'normal' | 'high' | 'critical';
    ago: number;
    lines: Line[];
    justification?: string;
    supervisorNote?: string;
    toSupplier?: boolean;
    invoice?: Inv;
  }
  const L = (description: string, quantity: number, unit: string, supplied?: number): Line => ({
    description,
    quantity,
    unit,
    estimatedCost: 0,
    suppliedQuantity: supplied ?? null,
  });
  const orders: Order[] = [
    // New purchase orders (awaiting the supplier's quotation)
    { n: 1, title: 'Emergency antibiotics restock', status: 'sentToSupplier', priority: 'critical', ago: 0, lines: [L('Amoxicillin 500mg capsules', 200, 'packs'), L('Normal Saline 0.9% 500ml', 60, 'bags')], justification: 'Stock below reorder level; maternity ward admissions up this week.' },
    { n: 2, title: 'Laboratory consumables — monthly', status: 'sentToSupplier', priority: 'normal', ago: 1, lines: [L('Malaria Rapid Diagnostic Test', 100, 'kits'), L('EDTA Blood Collection Tubes', 20, 'trays'), L('Microscope Slides', 15, 'boxes')] },
    { n: 3, title: 'Theatre gloves and gauze', status: 'sentToSupplier', priority: 'high', ago: 3, lines: [L('Surgical Gloves (sterile, size 7.5)', 40, 'boxes'), L('Sterile Gauze Swabs 10x10cm', 150, 'packs')] },
    // Quotation under review
    { n: 4, title: 'Paracetamol quarterly supply', status: 'proformaAwaitingClerk', priority: 'normal', ago: 5, lines: [L('Paracetamol 500mg tablets', 400, 'packs', 400)], invoice: { status: 'proformaReceived', amount: 708000, notes: 'Payment terms: Net 30 days · Valid for 30 days' } },
    { n: 5, title: 'Respiratory protection for isolation ward', status: 'proformaReceived', priority: 'high', ago: 7, lines: [L('N95 Respirator', 30, 'boxes', 25)], invoice: { status: 'proformaReceived', amount: 531000 } },
    // Approved — invoice due
    { n: 6, title: 'IV fluids for emergency department', status: 'proformaApproved', priority: 'high', ago: 10, lines: [L('Normal Saline 0.9% 500ml', 120, 'bags', 120)], invoice: { status: 'proformaApproved', amount: 254880, paymentDeadline: daysAgo(-20) } },
    // Invoiced — partially paid
    { n: 7, title: 'Syringes and gloves — outpatient clinic', status: 'partiallyPaid', priority: 'normal', ago: 18, lines: [L('Disposable Syringes 5ml', 60, 'boxes', 60), L('Surgical Gloves (sterile, size 7.5)', 20, 'boxes', 20)], invoice: { status: 'partiallyPaid', amount: 684400, amountPaid: 300000, finalInvoiceUrl: SAMPLE_PDF, paymentDeadline: daysAgo(-10) } },
    // Invoiced — paid, awaiting delivery confirmation
    { n: 8, title: 'Hand sanitiser for all wards', status: 'paid', priority: 'low', ago: 24, lines: [L('Hand Sanitizer 500ml', 80, 'bottles', 80)], invoice: { status: 'paid', amount: 188800, amountPaid: 188800, paidAt: daysAgo(15), finalInvoiceUrl: SAMPLE_PDF } },
    // Completed
    { n: 9, title: 'Antimalarial diagnostics restock', status: 'closed', priority: 'normal', ago: 35, lines: [L('Malaria Rapid Diagnostic Test', 80, 'kits', 80)], invoice: { status: 'closed', type: 'final', amount: 377600, amountPaid: 377600, paidAt: daysAgo(28), finalInvoiceUrl: SAMPLE_PDF, deliveryNoteUrl: SAMPLE_PDF } },
    { n: 10, title: 'Paracetamol monthly supply', status: 'closed', priority: 'normal', ago: 62, lines: [L('Paracetamol 500mg tablets', 300, 'packs', 300)], invoice: { status: 'closed', type: 'final', amount: 531000, amountPaid: 531000, paidAt: daysAgo(55), finalInvoiceUrl: SAMPLE_PDF, deliveryNoteUrl: SAMPLE_PDF } },
    // Credit purchase, unpaid, invoiced
    { n: 11, title: 'Gauze for surgical ward', status: 'creditPurchase', priority: 'normal', ago: 44, lines: [L('Sterile Gauze Swabs 10x10cm', 200, 'packs', 200)], invoice: { status: 'creditPurchase', amount: 590000, finalInvoiceUrl: SAMPLE_PDF, paymentDeadline: daysAgo(-15) } },
    // Cancelled order (withdrawn before quotation)
    { n: 12, title: 'Disinfectant for theatre', status: 'cancelled', priority: 'low', ago: 12, lines: [L('Chlorine Disinfectant 5L', 30, 'jerrycans')], supervisorNote: 'Covered by the national donation received this week.' },
    // Declined quotation
    { n: 13, title: 'Blood collection tubes', status: 'rejected', priority: 'normal', ago: 20, lines: [L('EDTA Blood Collection Tubes', 40, 'trays', 40)], supervisorNote: 'Unit price above the framework contract rate.', invoice: { status: 'rejected', amount: 566400, notes: 'Unit price above the framework contract rate.' } },
    // Internal: awaiting supervisor approval (not visible to the supplier yet)
    { n: 14, title: 'Pharmacy top-up — weekend cover', status: 'submitted', priority: 'normal', ago: 0, lines: [L('Paracetamol 500mg tablets', 100, 'packs'), L('Amoxicillin 500mg capsules', 50, 'packs')], toSupplier: false, justification: 'Weekend dispensing cover.' },
  ];

  const reqDocs: Record<string, unknown>[] = [];
  const invDocs: Record<string, unknown>[] = [];
  for (const o of orders) {
    const id = `Req-HopeValley-2026-${String(o.n).padStart(4, '0')}`;
    const created = daysAgo(o.ago + 1, 9);
    const reviewed = o.status === 'submitted' ? null : daysAgo(o.ago, 11);
    const assigned = o.toSupplier !== false;
    reqDocs.push({
      _id: id,
      companyId: HOSPITAL,
      title: o.title,
      clerkId: U.clerk,
      clerkName: 'Eric Mugisha',
      location: LOCATION,
      requestingDepartment: DEPARTMENT,
      status: o.status,
      priority: o.priority,
      clerkJustification: o.justification || '',
      supervisorNote: o.supervisorNote || '',
      supplierId: assigned ? U.supplier : '',
      supplierName: assigned ? SUPPLIER_NAME : '',
      reviewedById: reviewed ? U.supervisor : '',
      reviewedByName: reviewed ? 'Grace Uwase' : '',
      reviewedByRole: reviewed ? 'supervisor' : '',
      reviewedAt: reviewed,
      lines: o.lines,
      createdAt: created,
      updatedAt: daysAgo(Math.max(0, o.ago - 1), 15),
    });
    if (o.invoice) {
      const inv = o.invoice;
      invDocs.push({
        _id: `demo_inv_${String(o.n).padStart(3, '0')}`,
        companyId: HOSPITAL,
        requisitionId: id,
        stockRequestId: id,
        supplierId: U.supplier,
        supplierName: SUPPLIER_NAME,
        createdBy: U.supplier,
        type: inv.type || 'proforma',
        status: inv.status,
        reference: `PRO-REQ-HopeValley-2026-${String(o.n).padStart(4, '0')}`,
        amount: inv.amount,
        amountPaid: inv.amountPaid || 0,
        paidAt: inv.paidAt,
        currency: 'RWF',
        notes: inv.notes || 'Payment terms: Net 30 days · Valid for 30 days',
        attachmentUrl: SAMPLE_PDF,
        finalInvoiceUrl: inv.finalInvoiceUrl || '',
        deliveryNoteUrl: inv.deliveryNoteUrl || '',
        paymentChannel: inv.amountPaid ? 'bank_transfer' : 'other',
        paymentDeadline: inv.paymentDeadline,
        createdAt: daysAgo(Math.max(0, o.ago - 1), 13),
        updatedAt: daysAgo(Math.max(0, o.ago - 2), 16),
      });
    }
  }
  await insertDated(Requisition, reqDocs);
  await insertDated(Invoice, invDocs);

  const password = getDemoPassword();
  console.log('\n[seed-local] Demo data ready.\n');
  console.table([
    { role: 'admin', email: process.env.DEMO_EMAIL_ADMIN || 'admin@ecunga.com', password },
    { role: 'supervisor', email: 'supervisor@hopevalley.test', password },
    { role: 'clerk', email: 'clerk@hopevalley.test', password },
    { role: 'accountant', email: 'accountant@hopevalley.test', password },
    { role: 'supplier', email: 'supplier@medisupply.test', password },
  ]);
  console.log(
    `[seed-local] ${stock.length} hospital stock items · ${hospitalMoves.length} hospital stock records · ${catalog.length} supplier products · ${moves.length} stock movements · ${orders.length} purchase orders · ${invDocs.length} quotations/invoices`
  );
} finally {
  await mongoose.disconnect();
}
