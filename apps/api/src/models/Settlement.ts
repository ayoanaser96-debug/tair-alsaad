import type { HydratedDocument, InferRawDocType } from 'mongoose';
import mongoose, { Schema } from 'mongoose';

export const SETTLEMENT_KINDS = [
  'merchant_payout',
  'driver_handover',
  'driver_commission_payout',
] as const;
export type SettlementKind = (typeof SETTLEMENT_KINDS)[number];

export const SETTLEMENT_METHODS = ['cash', 'zain_cash', 'qi_card', 'bank_transfer'] as const;
export type SettlementMethod = (typeof SETTLEMENT_METHODS)[number];

const settlementCounterSchema = new Schema(
  {
    _id: { type: String, required: true },
    seq: { type: Number, default: 0, required: true },
  },
  { collection: 'settlement_counters', timestamps: false },
);

export const SettlementCounterModel = mongoose.model('SettlementCounter', settlementCounterSchema);

const settlementSchema = new Schema(
  {
    receiptNo: { type: String, required: true, unique: true, index: true },
    ownerType: { type: String, enum: ['merchant', 'driver'], required: true },
    ownerId: { type: Schema.Types.ObjectId, required: true },
    kind: { type: String, enum: SETTLEMENT_KINDS, required: true },
    totalAmountIqd: { type: Number, required: true, min: 1 },
    method: { type: String, enum: SETTLEMENT_METHODS, required: true },
    referenceCode: { type: String, trim: true },
    proofImageUrl: { type: String, trim: true },
    entryIds: { type: [String], default: [] },
    note: { type: String, trim: true },
    confirmedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    confirmedAt: { type: Date, default: () => new Date(), required: true },
  },
  {
    collection: 'settlements',
    timestamps: false,
  },
);

settlementSchema.index({ ownerType: 1, ownerId: 1, confirmedAt: -1 });
settlementSchema.index({ kind: 1, confirmedAt: -1 });

export type SettlementDocRaw = InferRawDocType<typeof settlementSchema>;
export type SettlementDocument = HydratedDocument<SettlementDocRaw>;

export const SettlementModel = mongoose.model('Settlement', settlementSchema);
