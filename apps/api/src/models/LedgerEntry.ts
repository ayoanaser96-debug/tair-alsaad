import type { HydratedDocument, InferRawDocType } from 'mongoose';
import mongoose, { Schema } from 'mongoose';

export const LEDGER_OWNER_TYPES = ['merchant', 'driver'] as const;
export type LedgerOwnerType = (typeof LEDGER_OWNER_TYPES)[number];

export const LEDGER_DIRECTIONS = ['credit', 'debit'] as const;
export type LedgerDirection = (typeof LEDGER_DIRECTIONS)[number];

export const LEDGER_BUCKETS = ['balance', 'commission', 'cod'] as const;
export type LedgerBucket = (typeof LEDGER_BUCKETS)[number];

export const LEDGER_ENTRY_TYPES = [
  'cod_collected',
  'delivery_fee',
  'return_fee',
  'merchant_payout',
  'cod_held',
  'driver_cash_handover',
  'driver_commission',
  'driver_payout',
  'adjustment',
  'reversal',
] as const;
export type LedgerEntryType = (typeof LEDGER_ENTRY_TYPES)[number];

export const LEDGER_STATUSES = ['pending', 'posted', 'voided'] as const;
export type LedgerStatus = (typeof LEDGER_STATUSES)[number];

const ledgerEntrySchema = new Schema(
  {
    idempotencyKey: { type: String, required: true, unique: true, index: true },
    ownerType: { type: String, enum: LEDGER_OWNER_TYPES, required: true },
    ownerId: { type: Schema.Types.ObjectId, required: true },
    shipmentId: { type: Schema.Types.ObjectId, ref: 'Shipment' },
    trackingNo: { type: String, trim: true },
    settlementId: { type: Schema.Types.ObjectId, ref: 'Settlement' },
    reversedEntryId: { type: Schema.Types.ObjectId, ref: 'LedgerEntry' },
    direction: { type: String, enum: LEDGER_DIRECTIONS, required: true },
    bucket: { type: String, enum: LEDGER_BUCKETS, required: true },
    entryType: { type: String, enum: LEDGER_ENTRY_TYPES, required: true },
    amountIqd: { type: Number, required: true, min: 0 },
    status: { type: String, enum: LEDGER_STATUSES, default: 'posted', required: true },
    note: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    createdAt: { type: Date, default: () => new Date(), required: true },
  },
  {
    collection: 'ledger_entries',
    timestamps: false,
  },
);

ledgerEntrySchema.index({ ownerType: 1, ownerId: 1, bucket: 1, status: 1, createdAt: -1 });
ledgerEntrySchema.index({ ownerType: 1, ownerId: 1, createdAt: -1 });
ledgerEntrySchema.index({ shipmentId: 1 });
ledgerEntrySchema.index({ settlementId: 1 });
ledgerEntrySchema.index({ trackingNo: 1 });

export type LedgerEntryDocRaw = InferRawDocType<typeof ledgerEntrySchema>;
export type LedgerEntryDocument = HydratedDocument<LedgerEntryDocRaw>;

export const LedgerEntryModel = mongoose.model('LedgerEntry', ledgerEntrySchema);
