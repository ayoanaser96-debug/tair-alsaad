import crypto from 'node:crypto';
import mongoose, { type ClientSession } from 'mongoose';

import { CityModel } from '../models/City.js';
import { DriverModel } from '../models/Driver.js';
import {
  LedgerEntryModel,
  type LedgerBucket,
  type LedgerDirection,
  type LedgerEntryType,
  type LedgerOwnerType,
} from '../models/LedgerEntry.js';
import {
  SettlementCounterModel,
  SettlementModel,
  type SettlementKind,
  type SettlementMethod,
} from '../models/Settlement.js';
import { ShipmentModel } from '../models/Shipment.js';
import { UserModel } from '../models/User.js';
import { ConflictError, NotFoundError, ValidationError } from '../utils/httpError.js';

export type MerchantAccountingSummary = {
  ownerType: 'merchant';
  ownerId: string;
  incomingIqd: number;
  outgoingIqd: number;
  totalCollectedIqd: number;
  remainingBalanceIqd: number;
  pendingInTransitIqd: number;
  pendingInTransitCount: number;
  deliveredCount: number;
};

export type DriverAccountingSummary = {
  ownerType: 'driver';
  ownerId: string;
  codCollectedIqd: number;
  codHandedOverIqd: number;
  codRemainingOwedIqd: number;
  commissionEarnedIqd: number;
  commissionPaidIqd: number;
  commissionRemainingIqd: number;
  deliveredCount: number;
};

function isReplicaSetUnsupported(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const code = (err as { code?: number })?.code;
  return (
    code === 20 ||
    /Transaction numbers are only allowed on a replica set member|replica set|IllegalOperation/i.test(msg)
  );
}

/**
 * Executes `fn` inside a MongoDB transaction when supported (Atlas / replica set),
 * falling back gracefully on standalone dev instances while preserving idempotency guards.
 */
async function runWithOptionalTransaction<T>(fn: (session?: ClientSession) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } catch (err) {
    if (isReplicaSetUnsupported(err)) {
      return await fn(undefined);
    }
    throw err;
  } finally {
    await session.endSession();
  }
}

async function resolveShipmentAmounts(shipment: {
  pickup?: { city?: string };
  pricing?: {
    total?: number;
    deliveryFee?: number;
    driverCommission?: number;
    driverPayout?: number;
  };
}): Promise<{ totalCodIqd: number; deliveryFeeIqd: number; driverCommissionIqd: number }> {
  const totalCodIqd = Math.max(0, Math.round(Number(shipment.pricing?.total ?? 0)));

  let deliveryFeeIqd: number;
  if (typeof shipment.pricing?.deliveryFee === 'number' && shipment.pricing.deliveryFee > 0) {
    deliveryFeeIqd = Math.round(shipment.pricing.deliveryFee);
  } else {
    const cityKey = String(shipment.pickup?.city ?? 'baghdad').trim().toLowerCase();
    const city = await CityModel.findOne({ key: cityKey }).select({ 'pricing.baseFare': 1 }).lean();
    const baseFare = Math.round(Number(city?.pricing?.baseFare ?? 5000));
    deliveryFeeIqd = Math.min(baseFare, totalCodIqd);
  }

  let driverCommissionIqd: number;
  if (typeof shipment.pricing?.driverCommission === 'number' && shipment.pricing.driverCommission > 0) {
    driverCommissionIqd = Math.round(shipment.pricing.driverCommission);
  } else if (
    typeof shipment.pricing?.driverPayout === 'number' &&
    shipment.pricing.driverPayout > 0 &&
    shipment.pricing.driverPayout <= deliveryFeeIqd
  ) {
    driverCommissionIqd = Math.round(shipment.pricing.driverPayout);
  } else {
    driverCommissionIqd = Math.round(deliveryFeeIqd * 0.7);
  }

  return { totalCodIqd, deliveryFeeIqd, driverCommissionIqd };
}

/**
 * Idempotently posts the 4 immutable ledger entries when a shipment transitions to `delivered`:
 * 1. Merchant `cod_collected` (credit, `balance`)
 * 2. Merchant `delivery_fee` (debit, `balance`)
 * 3. Driver `cod_held` (debit, `cod`)
 * 4. Driver `driver_commission` (credit, `commission`)
 */
export async function postDeliveredShipmentLedger(params: {
  shipmentId: string;
  actorUserId: string;
}): Promise<{ postedCount: number }> {
  const shipment = await ShipmentModel.findById(params.shipmentId).lean();
  if (!shipment) throw new NotFoundError('SHIPMENT_NOT_FOUND', 'الشحنة غير موجودة', 'Shipment not found.');

  const { totalCodIqd, deliveryFeeIqd, driverCommissionIqd } = await resolveShipmentAmounts(shipment);
  const sid = new mongoose.Types.ObjectId(params.shipmentId);
  const actorId = new mongoose.Types.ObjectId(params.actorUserId);
  const merchantId = new mongoose.Types.ObjectId(String(shipment.senderId));
  const driverId = shipment.driverId ? new mongoose.Types.ObjectId(String(shipment.driverId)) : null;
  const now = new Date();

  const specs: Array<{
    idempotencyKey: string;
    ownerType: LedgerOwnerType;
    ownerId: mongoose.Types.ObjectId;
    direction: LedgerDirection;
    bucket: LedgerBucket;
    entryType: LedgerEntryType;
    amountIqd: number;
    note: string;
  }> = [
    {
      idempotencyKey: `${params.shipmentId}:cod_collected`,
      ownerType: 'merchant',
      ownerId: merchantId,
      direction: 'credit',
      bucket: 'balance',
      entryType: 'cod_collected',
      amountIqd: totalCodIqd,
      note: `تحصيل مبلغ الشحنة ${shipment.trackingCode}`,
    },
    {
      idempotencyKey: `${params.shipmentId}:delivery_fee`,
      ownerType: 'merchant',
      ownerId: merchantId,
      direction: 'debit',
      bucket: 'balance',
      entryType: 'delivery_fee',
      amountIqd: deliveryFeeIqd,
      note: `أجرة توصيل الشحنة ${shipment.trackingCode}`,
    },
  ];

  if (driverId) {
    specs.push(
      {
        idempotencyKey: `${params.shipmentId}:cod_held`,
        ownerType: 'driver',
        ownerId: driverId,
        direction: 'debit',
        bucket: 'cod',
        entryType: 'cod_held',
        amountIqd: totalCodIqd,
        note: `مبلغ مقبوض من الزبون للشحنة ${shipment.trackingCode}`,
      },
      {
        idempotencyKey: `${params.shipmentId}:driver_commission`,
        ownerType: 'driver',
        ownerId: driverId,
        direction: 'credit',
        bucket: 'commission',
        entryType: 'driver_commission',
        amountIqd: driverCommissionIqd,
        note: `عمولة توصيل الشحنة ${shipment.trackingCode}`,
      },
    );
  }

  let postedCount = 0;
  await runWithOptionalTransaction(async (session) => {
    for (const entry of specs) {
      const res = await LedgerEntryModel.updateOne(
        { idempotencyKey: entry.idempotencyKey },
        {
          $setOnInsert: {
            idempotencyKey: entry.idempotencyKey,
            ownerType: entry.ownerType,
            ownerId: entry.ownerId,
            shipmentId: sid,
            trackingNo: shipment.trackingCode,
            direction: entry.direction,
            bucket: entry.bucket,
            entryType: entry.entryType,
            amountIqd: entry.amountIqd,
            status: 'posted',
            note: entry.note,
            createdBy: actorId,
            createdAt: now,
          },
        },
        { upsert: true, ...(session ? { session } : {}) },
      );
      if (res.upsertedCount > 0) postedCount += 1;
    }
  });

  return { postedCount };
}

/** Idempotently posts a return fee debit to the merchant ledger when a returned shipment carries a fee. */
export async function postReturnFeeLedger(params: {
  shipmentId: string;
  returnFeeIqd: number;
  actorUserId: string;
  note?: string;
}): Promise<boolean> {
  const amount = Math.max(0, Math.round(params.returnFeeIqd));
  if (amount <= 0) return false;
  const shipment = await ShipmentModel.findById(params.shipmentId).lean();
  if (!shipment) throw new NotFoundError();

  const res = await LedgerEntryModel.updateOne(
    { idempotencyKey: `${params.shipmentId}:return_fee` },
    {
      $setOnInsert: {
        idempotencyKey: `${params.shipmentId}:return_fee`,
        ownerType: 'merchant',
        ownerId: new mongoose.Types.ObjectId(String(shipment.senderId)),
        shipmentId: new mongoose.Types.ObjectId(params.shipmentId),
        trackingNo: shipment.trackingCode,
        direction: 'debit',
        bucket: 'balance',
        entryType: 'return_fee',
        amountIqd: amount,
        status: 'posted',
        note: params.note?.trim() || `أجرة إرجاع الشحنة ${shipment.trackingCode}`,
        createdBy: new mongoose.Types.ObjectId(params.actorUserId),
        createdAt: new Date(),
      },
    },
    { upsert: true },
  );
  return res.upsertedCount > 0;
}

export async function computeMerchantSummary(merchantId: string): Promise<MerchantAccountingSummary> {
  const oid = new mongoose.Types.ObjectId(merchantId);

  const [ledgerAgg, pendingAgg, deliveredCount] = await Promise.all([
    LedgerEntryModel.aggregate<{
      _id: { entryType: LedgerEntryType; direction: LedgerDirection };
      total: number;
    }>([
      {
        $match: {
          ownerType: 'merchant',
          ownerId: oid,
          bucket: 'balance',
          status: 'posted',
        },
      },
      {
        $group: {
          _id: { entryType: '$entryType', direction: '$direction' },
          total: { $sum: '$amountIqd' },
        },
      },
    ]),
    ShipmentModel.aggregate<{ total: number; count: number }>([
      {
        $match: {
          senderId: oid,
          status: { $in: ['pending', 'assigned', 'arrived_pickup', 'picked_up', 'in_transit', 'arrived_dropoff'] },
        },
      },
      {
        $group: {
          _id: null,
          total: { $sum: '$pricing.total' },
          count: { $sum: 1 },
        },
      },
    ]),
    ShipmentModel.countDocuments({ senderId: oid, status: 'delivered' }),
  ]);

  let incomingIqd = 0;
  let outgoingIqd = 0;
  let totalCollectedIqd = 0;

  for (const row of ledgerAgg) {
    const { entryType, direction } = row._id;
    const amt = Math.round(row.total ?? 0);
    if (entryType === 'cod_collected') {
      incomingIqd += amt;
    } else if (entryType === 'merchant_payout') {
      outgoingIqd += amt;
      totalCollectedIqd += amt;
    } else if (entryType === 'delivery_fee' || entryType === 'return_fee') {
      outgoingIqd += amt;
    } else if (entryType === 'adjustment' || entryType === 'reversal') {
      if (direction === 'credit') incomingIqd += amt;
      else outgoingIqd += amt;
    }
  }

  return {
    ownerType: 'merchant',
    ownerId: merchantId,
    incomingIqd,
    outgoingIqd,
    totalCollectedIqd,
    remainingBalanceIqd: incomingIqd - outgoingIqd,
    pendingInTransitIqd: Math.round(pendingAgg[0]?.total ?? 0),
    pendingInTransitCount: pendingAgg[0]?.count ?? 0,
    deliveredCount,
  };
}

export async function computeDriverSummary(driverId: string): Promise<DriverAccountingSummary> {
  const oid = new mongoose.Types.ObjectId(driverId);

  const [ledgerAgg, deliveredCount] = await Promise.all([
    LedgerEntryModel.aggregate<{
      _id: { bucket: LedgerBucket; entryType: LedgerEntryType; direction: LedgerDirection };
      total: number;
    }>([
      {
        $match: {
          ownerType: 'driver',
          ownerId: oid,
          bucket: { $in: ['cod', 'commission'] },
          status: 'posted',
        },
      },
      {
        $group: {
          _id: { bucket: '$bucket', entryType: '$entryType', direction: '$direction' },
          total: { $sum: '$amountIqd' },
        },
      },
    ]),
    ShipmentModel.countDocuments({ driverId: oid, status: 'delivered' }),
  ]);

  let codCollectedIqd = 0;
  let codHandedOverIqd = 0;
  let commissionEarnedIqd = 0;
  let commissionPaidIqd = 0;

  for (const row of ledgerAgg) {
    const { bucket, entryType, direction } = row._id;
    const amt = Math.round(row.total ?? 0);
    if (bucket === 'cod') {
      if (entryType === 'cod_held') {
        codCollectedIqd += amt;
      } else if (entryType === 'driver_cash_handover') {
        codHandedOverIqd += amt;
      } else if (entryType === 'adjustment' || entryType === 'reversal') {
        if (direction === 'debit') codCollectedIqd += amt;
        else codHandedOverIqd += amt;
      }
    } else if (bucket === 'commission') {
      if (entryType === 'driver_commission') {
        commissionEarnedIqd += amt;
      } else if (entryType === 'driver_payout') {
        commissionPaidIqd += amt;
      } else if (entryType === 'adjustment' || entryType === 'reversal') {
        if (direction === 'credit') commissionEarnedIqd += amt;
        else commissionPaidIqd += amt;
      }
    }
  }

  return {
    ownerType: 'driver',
    ownerId: driverId,
    codCollectedIqd,
    codHandedOverIqd,
    codRemainingOwedIqd: codCollectedIqd - codHandedOverIqd,
    commissionEarnedIqd,
    commissionPaidIqd,
    commissionRemainingIqd: commissionEarnedIqd - commissionPaidIqd,
    deliveredCount,
  };
}

export async function listLedgerEntries(params: {
  ownerType: LedgerOwnerType;
  ownerId: string;
  page?: number;
  limit?: number;
  dateFrom?: string;
  dateTo?: string;
  trackingNo?: string;
  entryType?: string;
  bucket?: string;
}) {
  const page = Math.max(1, Number(params.page ?? 1));
  const limit = Math.min(100, Math.max(1, Number(params.limit ?? 25)));
  const skip = (page - 1) * limit;

  const filter: Record<string, unknown> = {
    ownerType: params.ownerType,
    ownerId: new mongoose.Types.ObjectId(params.ownerId),
  };

  if (params.entryType?.trim()) filter.entryType = params.entryType.trim();
  if (params.bucket?.trim()) filter.bucket = params.bucket.trim();
  if (params.trackingNo?.trim()) {
    filter.trackingNo = { $regex: params.trackingNo.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  }
  if (params.dateFrom || params.dateTo) {
    const range: Record<string, Date> = {};
    if (params.dateFrom) {
      const d = new Date(params.dateFrom);
      if (!Number.isNaN(d.getTime())) range.$gte = d;
    }
    if (params.dateTo) {
      const d = new Date(params.dateTo);
      if (!Number.isNaN(d.getTime())) {
        d.setHours(23, 59, 59, 999);
        range.$lte = d;
      }
    }
    if (Object.keys(range).length > 0) filter.createdAt = range;
  }

  const [items, total] = await Promise.all([
    LedgerEntryModel.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
    LedgerEntryModel.countDocuments(filter),
  ]);

  return {
    items: items.map((e) => ({
      id: e._id.toString(),
      idempotencyKey: e.idempotencyKey,
      ownerType: e.ownerType,
      ownerId: e.ownerId.toString(),
      shipmentId: e.shipmentId ? e.shipmentId.toString() : null,
      trackingNo: e.trackingNo ?? null,
      settlementId: e.settlementId ? e.settlementId.toString() : null,
      reversedEntryId: e.reversedEntryId ? e.reversedEntryId.toString() : null,
      direction: e.direction,
      bucket: e.bucket,
      entryType: e.entryType,
      amountIqd: e.amountIqd,
      status: e.status,
      note: e.note ?? null,
      createdBy: e.createdBy.toString(),
      createdAt: e.createdAt,
    })),
    total,
    page,
    limit,
    pages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function listSettlements(params: {
  ownerType: LedgerOwnerType;
  ownerId: string;
  page?: number;
  limit?: number;
}) {
  const page = Math.max(1, Number(params.page ?? 1));
  const limit = Math.min(100, Math.max(1, Number(params.limit ?? 25)));
  const skip = (page - 1) * limit;
  const filter = {
    ownerType: params.ownerType,
    ownerId: new mongoose.Types.ObjectId(params.ownerId),
  };

  const [items, total] = await Promise.all([
    SettlementModel.find(filter).sort({ confirmedAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
    SettlementModel.countDocuments(filter),
  ]);

  const adminIds = [...new Set(items.map((s) => s.confirmedBy.toString()))];
  const admins = adminIds.length
    ? await UserModel.find({ _id: { $in: adminIds } }).select({ name: 1 }).lean()
    : [];
  const adminMap = new Map(admins.map((a) => [a._id.toString(), a.name]));

  return {
    items: items.map((s) => ({
      id: s._id.toString(),
      receiptNo: s.receiptNo,
      ownerType: s.ownerType,
      ownerId: s.ownerId.toString(),
      kind: s.kind,
      totalAmountIqd: s.totalAmountIqd,
      method: s.method,
      referenceCode: s.referenceCode ?? null,
      proofImageUrl: s.proofImageUrl ?? null,
      entryIds: s.entryIds ?? [],
      note: s.note ?? null,
      confirmedBy: s.confirmedBy.toString(),
      confirmedByName: adminMap.get(s.confirmedBy.toString()) ?? 'الإدارة',
      confirmedAt: s.confirmedAt,
    })),
    total,
    page,
    limit,
    pages: Math.max(1, Math.ceil(total / limit)),
  };
}

async function nextReceiptNo(session?: ClientSession): Promise<string> {
  const year = new Date().getFullYear();
  const counterId = `settlement:${year}`;
  const counter = await SettlementCounterModel.findOneAndUpdate(
    { _id: counterId },
    { $inc: { seq: 1 } },
    { upsert: true, new: true, ...(session ? { session } : {}) },
  );
  const seq = String(counter.seq).padStart(4, '0');
  return `STL-${year}-${seq}`;
}

/**
 * Atomically records a settlement receipt voucher AND its corresponding immutable ledger entry.
 */
export async function createSettlement(params: {
  ownerType: LedgerOwnerType;
  ownerId: string;
  kind: SettlementKind;
  totalAmountIqd: number;
  method: SettlementMethod;
  referenceCode?: string;
  proofImageUrl?: string;
  note?: string;
  confirmedBy: string;
}) {
  const amount = Math.round(params.totalAmountIqd);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new ValidationError('المبلغ يجب أن يكون أكبر من صفر', 'Amount must be positive.');
  }

  // Validate kind matches ownerType
  if (params.ownerType === 'merchant' && params.kind !== 'merchant_payout') {
    throw new ValidationError('نوع التسوية لا يتطابق مع التاجر', 'Invalid settlement kind for merchant.');
  }
  if (
    params.ownerType === 'driver' &&
    !['driver_handover', 'driver_commission_payout'].includes(params.kind)
  ) {
    throw new ValidationError('نوع التسوية لا يتطابق مع السائق', 'Invalid settlement kind for driver.');
  }

  const mapping: Record<
    SettlementKind,
    { bucket: LedgerBucket; direction: LedgerDirection; entryType: LedgerEntryType; defaultNote: string }
  > = {
    merchant_payout: {
      bucket: 'balance',
      direction: 'debit',
      entryType: 'merchant_payout',
      defaultNote: 'دفعة استحصال للتاجر',
    },
    driver_handover: {
      bucket: 'cod',
      direction: 'credit',
      entryType: 'driver_cash_handover',
      defaultNote: 'تسليم كاش من السائق إلى الصندوق',
    },
    driver_commission_payout: {
      bucket: 'commission',
      direction: 'debit',
      entryType: 'driver_payout',
      defaultNote: 'صرف عمولة السائق',
    },
  };

  const rule = mapping[params.kind];
  const ownerOid = new mongoose.Types.ObjectId(params.ownerId);
  const adminOid = new mongoose.Types.ObjectId(params.confirmedBy);

  return runWithOptionalTransaction(async (session) => {
    const receiptNo = await nextReceiptNo(session);
    const settlementId = new mongoose.Types.ObjectId();
    const entryId = new mongoose.Types.ObjectId();
    const now = new Date();

    const [entry] = await LedgerEntryModel.create(
      [
        {
          _id: entryId,
          idempotencyKey: `settlement:${settlementId.toString()}:${rule.entryType}`,
          ownerType: params.ownerType,
          ownerId: ownerOid,
          settlementId,
          direction: rule.direction,
          bucket: rule.bucket,
          entryType: rule.entryType,
          amountIqd: amount,
          status: 'posted',
          note: params.note?.trim() || `${rule.defaultNote} (${receiptNo})`,
          createdBy: adminOid,
          createdAt: now,
        },
      ],
      session ? { session } : undefined,
    );

    const [settlement] = await SettlementModel.create(
      [
        {
          _id: settlementId,
          receiptNo,
          ownerType: params.ownerType,
          ownerId: ownerOid,
          kind: params.kind,
          totalAmountIqd: amount,
          method: params.method,
          referenceCode: params.referenceCode?.trim() || undefined,
          proofImageUrl: params.proofImageUrl?.trim() || undefined,
          entryIds: [entryId.toString()],
          note: params.note?.trim() || undefined,
          confirmedBy: adminOid,
          confirmedAt: now,
        },
      ],
      session ? { session } : undefined,
    );

    return {
      settlement: {
        id: settlement._id.toString(),
        receiptNo: settlement.receiptNo,
        ownerType: settlement.ownerType,
        ownerId: settlement.ownerId.toString(),
        kind: settlement.kind,
        totalAmountIqd: settlement.totalAmountIqd,
        method: settlement.method,
        referenceCode: settlement.referenceCode ?? null,
        proofImageUrl: settlement.proofImageUrl ?? null,
        entryIds: settlement.entryIds,
        note: settlement.note ?? null,
        confirmedBy: settlement.confirmedBy.toString(),
        confirmedAt: settlement.confirmedAt,
      },
      entry: {
        id: entry._id.toString(),
        idempotencyKey: entry.idempotencyKey,
        entryType: entry.entryType,
        direction: entry.direction,
        bucket: entry.bucket,
        amountIqd: entry.amountIqd,
        note: entry.note ?? null,
        createdAt: entry.createdAt,
      },
    };
  });
}

/**
 * Records an immutable manual `adjustment` or `reversal` entry (original entries are never deleted).
 * Requires a non-empty `note` for audit trail compliance.
 */
export async function createAdjustmentOrReversal(params: {
  entryType: 'adjustment' | 'reversal';
  ownerType?: LedgerOwnerType;
  ownerId?: string;
  bucket?: LedgerBucket;
  direction?: LedgerDirection;
  amountIqd?: number;
  reversedEntryId?: string;
  note: string;
  createdBy: string;
}) {
  const cleanNote = String(params.note ?? '').trim();
  if (cleanNote.length < 3) {
    throw new ValidationError(
      'يجب إدخال سبب واضح للتسوية أو القيد العكسي',
      'A non-empty note is mandatory for adjustments and reversals.',
    );
  }

  const adminOid = new mongoose.Types.ObjectId(params.createdBy);

  if (params.entryType === 'reversal') {
    if (!params.reversedEntryId || !mongoose.isValidObjectId(params.reversedEntryId)) {
      throw new ValidationError('معرّف القيد الأصلي غير صالح', 'Valid reversedEntryId is required.');
    }
    const original = await LedgerEntryModel.findById(params.reversedEntryId).lean();
    if (!original) {
      throw new NotFoundError('ENTRY_NOT_FOUND', 'القيد الأصلي غير موجود', 'Original ledger entry not found.');
    }
    const idempotencyKey = `reversal:${original._id.toString()}`;
    const exists = await LedgerEntryModel.exists({ idempotencyKey });
    if (exists) {
      throw new ConflictError('ALREADY_REVERSED', 'تم عكس هذا القيد مسبقاً', 'This ledger entry was already reversed.');
    }

    const flippedDirection: LedgerDirection = original.direction === 'credit' ? 'debit' : 'credit';
    const created = await LedgerEntryModel.create({
      idempotencyKey,
      ownerType: original.ownerType,
      ownerId: original.ownerId,
      shipmentId: original.shipmentId,
      trackingNo: original.trackingNo,
      reversedEntryId: original._id,
      direction: flippedDirection,
      bucket: original.bucket,
      entryType: 'reversal',
      amountIqd: original.amountIqd,
      status: 'posted',
      note: cleanNote,
      createdBy: adminOid,
      createdAt: new Date(),
    });
    return created;
  }

  // Manual adjustment
  if (!params.ownerType || !params.ownerId || !mongoose.isValidObjectId(params.ownerId)) {
    throw new ValidationError('بيانات صاحب الحساب مطلوبة', 'Valid ownerType and ownerId are required.');
  }
  if (!params.bucket || !params.direction) {
    throw new ValidationError('يجب تحديد المحفظة والاتجاه', 'bucket and direction are required.');
  }
  if (params.ownerType === 'merchant' && params.bucket !== 'balance') {
    throw new ValidationError('حساب التاجر يستخدم محفظة balance فقط', 'Merchant adjustments must use bucket "balance".');
  }
  if (params.ownerType === 'driver' && !['cod', 'commission'].includes(params.bucket)) {
    throw new ValidationError('حساب السائق يستخدم cod أو commission فقط', 'Driver adjustments must use bucket "cod" or "commission".');
  }
  const amt = Math.round(Number(params.amountIqd ?? 0));
  if (!Number.isFinite(amt) || amt <= 0) {
    throw new ValidationError('المبلغ يجب أن يكون أكبر من صفر', 'Amount must be positive.');
  }

  const created = await LedgerEntryModel.create({
    idempotencyKey: `adjustment:${crypto.randomUUID()}`,
    ownerType: params.ownerType,
    ownerId: new mongoose.Types.ObjectId(params.ownerId),
    direction: params.direction,
    bucket: params.bucket,
    entryType: 'adjustment',
    amountIqd: amt,
    status: 'posted',
    note: cleanNote,
    createdBy: adminOid,
    createdAt: new Date(),
  });
  return created;
}

export async function getAdminAccountingOverview() {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const [allAgg, todayAgg] = await Promise.all([
    LedgerEntryModel.aggregate<{
      _id: { ownerType: LedgerOwnerType; bucket: LedgerBucket; entryType: LedgerEntryType; direction: LedgerDirection };
      total: number;
    }>([
      { $match: { status: 'posted' } },
      {
        $group: {
          _id: {
            ownerType: '$ownerType',
            bucket: '$bucket',
            entryType: '$entryType',
            direction: '$direction',
          },
          total: { $sum: '$amountIqd' },
        },
      },
    ]),
    LedgerEntryModel.aggregate<{
      _id: { entryType: LedgerEntryType };
      total: number;
      count: number;
    }>([
      { $match: { status: 'posted', createdAt: { $gte: startOfToday } } },
      {
        $group: {
          _id: { entryType: '$entryType' },
          total: { $sum: '$amountIqd' },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  let totalDriverCodHeld = 0;
  let totalDriverCodHanded = 0;
  let totalDriverCommissionEarned = 0;
  let totalDriverCommissionPaid = 0;
  let totalMerchantIncoming = 0;
  let totalMerchantOutgoing = 0;
  let totalDeliveryFees = 0;
  let totalReturnFees = 0;

  for (const row of allAgg) {
    const { ownerType, bucket, entryType, direction } = row._id;
    const amt = Math.round(row.total ?? 0);

    if (ownerType === 'driver' && bucket === 'cod') {
      if (entryType === 'cod_held' || ((entryType === 'adjustment' || entryType === 'reversal') && direction === 'debit')) {
        totalDriverCodHeld += amt;
      } else {
        totalDriverCodHanded += amt;
      }
    } else if (ownerType === 'driver' && bucket === 'commission') {
      if (entryType === 'driver_commission' || ((entryType === 'adjustment' || entryType === 'reversal') && direction === 'credit')) {
        totalDriverCommissionEarned += amt;
      } else {
        totalDriverCommissionPaid += amt;
      }
    } else if (ownerType === 'merchant' && bucket === 'balance') {
      if (entryType === 'cod_collected' || ((entryType === 'adjustment' || entryType === 'reversal') && direction === 'credit')) {
        totalMerchantIncoming += amt;
      } else {
        totalMerchantOutgoing += amt;
      }
      if (entryType === 'delivery_fee') totalDeliveryFees += amt;
      if (entryType === 'return_fee') totalReturnFees += amt;
    }
  }

  let todayCashInIqd = 0;
  let todayCashOutIqd = 0;
  let todayMovementsCount = 0;
  for (const r of todayAgg) {
    todayMovementsCount += r.count;
    if (r._id.entryType === 'driver_cash_handover') todayCashInIqd += Math.round(r.total);
    if (r._id.entryType === 'merchant_payout' || r._id.entryType === 'driver_payout') {
      todayCashOutIqd += Math.round(r.total);
    }
  }

  return {
    totalCashOwedByDriversIqd: totalDriverCodHeld - totalDriverCodHanded,
    totalOwedToMerchantsIqd: totalMerchantIncoming - totalMerchantOutgoing,
    totalUnpaidDriverCommissionsIqd: totalDriverCommissionEarned - totalDriverCommissionPaid,
    netCompanyMarginIqd: totalDeliveryFees + totalReturnFees - totalDriverCommissionEarned,
    todayCashInIqd,
    todayCashOutIqd,
    todayMovementsCount,
  };
}

export async function listAdminMerchantsAccounting(params: { search?: string; sort?: string }) {
  const users = await UserModel.find({ role: { $in: ['sender', 'admin'] } })
    .select({ name: 1, phone: 1, createdAt: 1 })
    .lean();

  const summaries = await Promise.all(
    users.map(async (u) => {
      const s = await computeMerchantSummary(u._id.toString());
      return {
        id: u._id.toString(),
        name: u.name,
        phone: u.phone,
        ...s,
      };
    }),
  );

  let filtered = summaries;
  if (params.search?.trim()) {
    const q = params.search.trim().toLowerCase();
    filtered = filtered.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.phone.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q),
    );
  }

  const sortKey = params.sort ?? 'remaining_desc';
  filtered.sort((a, b) => {
    if (sortKey === 'incoming_desc') return b.incomingIqd - a.incomingIqd;
    if (sortKey === 'collected_desc') return b.totalCollectedIqd - a.totalCollectedIqd;
    return b.remainingBalanceIqd - a.remainingBalanceIqd;
  });

  return { items: filtered, total: filtered.length };
}

export async function listAdminDriversAccounting(params: { search?: string; sort?: string }) {
  const drivers = await DriverModel.find().lean();
  const userIds = drivers.map((d) => d.userId).filter(Boolean);
  const users = await UserModel.find({ _id: { $in: userIds } })
    .select({ name: 1, phone: 1 })
    .lean();
  const userMap = new Map(users.map((u) => [u._id.toString(), u]));

  const summaries = await Promise.all(
    drivers.map(async (d) => {
      const u = userMap.get(d.userId.toString());
      const s = await computeDriverSummary(d._id.toString());
      return {
        id: d._id.toString(),
        userId: d.userId.toString(),
        name: u?.name ?? 'سائق طير السعد',
        phone: u?.phone ?? '',
        status: d.status,
        isOnline: Boolean(d.isOnline),
        ...s,
      };
    }),
  );

  let filtered = summaries;
  if (params.search?.trim()) {
    const q = params.search.trim().toLowerCase();
    filtered = filtered.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.phone.toLowerCase().includes(q) ||
        d.id.toLowerCase().includes(q),
    );
  }

  const sortKey = params.sort ?? 'cod_desc';
  filtered.sort((a, b) => {
    if (sortKey === 'commission_desc') return b.commissionRemainingIqd - a.commissionRemainingIqd;
    return b.codRemainingOwedIqd - a.codRemainingOwedIqd;
  });

  return { items: filtered, total: filtered.length };
}
