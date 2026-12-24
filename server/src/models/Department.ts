import mongoose, { type InferSchemaType } from 'mongoose';

/**
 * A department inside a company (Pharmacy, Laboratory, Maternity…).
 *
 * People, stock, requests and usage keep storing the department *name* as before
 * (`User.department`, `StockItem.department`, `Requisition.requestingDepartment`,
 * `Consumption.department`), because clerk access is matched on that name
 * (see orgScope.service). This record gives the name a home: a description,
 * a head and a default location. `nameKey` is the normalized name, so
 * "Lab" and "Laboratory" stay one department.
 */
const departmentSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    companyId: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true },
    nameKey: { type: String, required: true },
    description: { type: String, default: '' },
    location: { type: String, default: '' },
    headUserId: { type: String, default: '' },
  },
  { timestamps: true }
);

departmentSchema.index({ companyId: 1, nameKey: 1 }, { unique: true });

export type DepartmentRecord = InferSchemaType<typeof departmentSchema>;

export default mongoose.model('Department', departmentSchema);
