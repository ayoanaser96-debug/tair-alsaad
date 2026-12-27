import type { Request, Response } from 'express';
import mongoose from 'mongoose';

import { DriverModel } from '../models/Driver.js';
import { ShipmentModel } from '../models/Shipment.js';
import { UserModel } from '../models/User.js';
import { ensureDriverProfile } from '../services/driverProfileService.js';
import {
  computeDriverSummary,
  computeMerchantSummary,
  createAdjustmentOrReversal,
  createSettlement,
  getAdminAccountingOverview,
  listAdminDriversAccounting,
  listAdminMerchantsAccounting,
  listLedgerEntries,
  listSettlements,
} from '../services/ledgerService.js';
import { sendOk } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../utils/httpError.js';

/** Guard: rejects any query param attempting to read another owner's accounting data. */
function assertNoForeignOwnerQuery(req: Request, ownId: string) {
  const attempted = [req.query.ownerId, req.query.merchantId, req.query.driverId]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
  for (const val of attempted) {
    if (val.trim() !== ownId) {
      throw new ForbiddenError('FORBIDDEN', 'غير مسموح بعرض حساب مستخدم آخر', 'Cannot access another account.');
    }
  }
}

// ---------------------------------------------------------------------------
// MERCHANT (strictly scoped to req.auth.userId)
// ---------------------------------------------------------------------------
export const merchantAccountingSummaryController = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth?.userId) throw new ForbiddenError();
  assertNoForeignOwnerQuery(req, req.auth.userId);
  const summary = await computeMerchantSummary(req.auth.userId);
  sendOk(res, summary);
});

export const merchantAccountingEntriesController = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth?.userId) throw new ForbiddenError();
  assertNoForeignOwnerQuery(req, req.auth.userId);
  const data = await listLedgerEntries({
    ownerType: 'merchant',
    ownerId: req.auth.userId,
    page: Number(req.query.page ?? 1),
    limit: Number(req.query.limit ?? 25),
    dateFrom: typeof req.query.dateFrom === 'string' ? req.query.dateFrom : undefined,
    dateTo: typeof req.query.dateTo === 'string' ? req.query.dateTo : undefined,
    trackingNo: typeof req.query.trackingNo === 'string' ? req.query.trackingNo : undefined,
    entryType: typeof req.query.entryType === 'string' ? req.query.entryType : undefined,
    bucket: typeof req.query.bucket === 'string' ? req.query.bucket : undefined,
  });
  sendOk(res, data);
});

export const merchantAccountingSettlementsController = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth?.userId) throw new ForbiddenError();
  assertNoForeignOwnerQuery(req, req.auth.userId);
  const data = await listSettlements({
    ownerType: 'merchant',
    ownerId: req.auth.userId,
    page: Number(req.query.page ?? 1),
    limit: Number(req.query.limit ?? 25),
  });
  sendOk(res, data);
});

// ---------------------------------------------------------------------------
// DRIVER (strictly scoped to authenticated driver's DriverModel._id)
// ---------------------------------------------------------------------------
export const driverAccountingSummaryController = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth?.userId) throw new ForbiddenError();
  const driver = await ensureDriverProfile(req.auth.userId);
  if (!driver) throw new NotFoundError('DRIVER_PROFILE_REQUIRED', 'تسجيل السائق غير موجود', 'Driver profile missing.');
  const driverId = driver._id.toString();
  assertNoForeignOwnerQuery(req, driverId);

  const [summary, recentDelivered] = await Promise.all([
    computeDriverSummary(driverId),
    ShipmentModel.find({ driverId: driver._id, status: 'delivered' })
      .sort({ updatedAt: -1 })
      .limit(20)
      .select({ trackingCode: 1, receiver: 1, dropoff: 1, pricing: 1, updatedAt: 1 })
      .lean(),
  ]);

  sendOk(res, {
    ...summary,
    unsettledShipments: recentDelivered.map((s) => ({
      id: s._id.toString(),
      trackingCode: s.trackingCode,
      receiverName: s.receiver?.name ?? '',
      area: s.dropoff?.area ?? '',
      totalCodIqd: Math.round(s.pricing?.total ?? 0),
      commissionIqd: Math.round(s.pricing?.driverCommission ?? s.pricing?.driverPayout ?? 0),
      deliveredAt: s.updatedAt,
    })),
  });
});

export const driverAccountingEntriesController = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth?.userId) throw new ForbiddenError();
  const driver = await ensureDriverProfile(req.auth.userId);
  if (!driver) throw new NotFoundError('DRIVER_PROFILE_REQUIRED', 'تسجيل السائق غير موجود', 'Driver profile missing.');
  const driverId = driver._id.toString();
  assertNoForeignOwnerQuery(req, driverId);

  const data = await listLedgerEntries({
    ownerType: 'driver',
    ownerId: driverId,
    page: Number(req.query.page ?? 1),
    limit: Number(req.query.limit ?? 25),
    dateFrom: typeof req.query.dateFrom === 'string' ? req.query.dateFrom : undefined,
    dateTo: typeof req.query.dateTo === 'string' ? req.query.dateTo : undefined,
    trackingNo: typeof req.query.trackingNo === 'string' ? req.query.trackingNo : undefined,
    entryType: typeof req.query.entryType === 'string' ? req.query.entryType : undefined,
    bucket: typeof req.query.bucket === 'string' ? req.query.bucket : undefined,
  });
  sendOk(res, data);
});

export const driverAccountingSettlementsController = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth?.userId) throw new ForbiddenError();
  const driver = await ensureDriverProfile(req.auth.userId);
  if (!driver) throw new NotFoundError('DRIVER_PROFILE_REQUIRED', 'تسجيل السائق غير موجود', 'Driver profile missing.');
  const driverId = driver._id.toString();
  assertNoForeignOwnerQuery(req, driverId);

  const data = await listSettlements({
    ownerType: 'driver',
    ownerId: driverId,
    page: Number(req.query.page ?? 1),
    limit: Number(req.query.limit ?? 25),
  });
  sendOk(res, data);
});

// ---------------------------------------------------------------------------
// ADMIN (admin role only)
// ---------------------------------------------------------------------------
export const adminAccountingOverviewController = asyncHandler(async (_req: Request, res: Response) => {
  const overview = await getAdminAccountingOverview();
  sendOk(res, overview);
});

export const adminAccountingMerchantsController = asyncHandler(async (req: Request, res: Response) => {
  const data = await listAdminMerchantsAccounting({
    search: typeof req.query.search === 'string' ? req.query.search : undefined,
    sort: typeof req.query.sort === 'string' ? req.query.sort : undefined,
  });
  sendOk(res, data);
});

export const adminAccountingMerchantDetailController = asyncHandler(async (req: Request, res: Response) => {
  const merchantId = String(req.params.id ?? '');
  if (!mongoose.isValidObjectId(merchantId)) {
    throw new ValidationError('معرّف التاجر غير صالح', 'Invalid merchant ID.');
  }
  const user = await UserModel.findById(merchantId).select({ name: 1, phone: 1 }).lean();
  if (!user) throw new NotFoundError('MERCHANT_NOT_FOUND', 'التاجر غير موجود', 'Merchant not found.');

  const [summary, entries, settlements] = await Promise.all([
    computeMerchantSummary(merchantId),
    listLedgerEntries({
      ownerType: 'merchant',
      ownerId: merchantId,
      page: Number(req.query.page ?? 1),
      limit: Number(req.query.limit ?? 25),
      dateFrom: typeof req.query.dateFrom === 'string' ? req.query.dateFrom : undefined,
      dateTo: typeof req.query.dateTo === 'string' ? req.query.dateTo : undefined,
      trackingNo: typeof req.query.trackingNo === 'string' ? req.query.trackingNo : undefined,
      entryType: typeof req.query.entryType === 'string' ? req.query.entryType : undefined,
    }),
    listSettlements({
      ownerType: 'merchant',
      ownerId: merchantId,
      page: Number(req.query.settlementPage ?? 1),
      limit: Number(req.query.settlementLimit ?? 25),
    }),
  ]);

  sendOk(res, {
    owner: { id: user._id.toString(), name: user.name, phone: user.phone },
    summary,
    entries,
    settlements,
  });
});

export const adminAccountingDriversController = asyncHandler(async (req: Request, res: Response) => {
  const data = await listAdminDriversAccounting({
    search: typeof req.query.search === 'string' ? req.query.search : undefined,
    sort: typeof req.query.sort === 'string' ? req.query.sort : undefined,
  });
  sendOk(res, data);
});

export const adminAccountingDriverDetailController = asyncHandler(async (req: Request, res: Response) => {
  const driverId = String(req.params.id ?? '');
  if (!mongoose.isValidObjectId(driverId)) {
    throw new ValidationError('معرّف السائق غير صالح', 'Invalid driver ID.');
  }
  const driver = await DriverModel.findById(driverId).lean();
  if (!driver) throw new NotFoundError('DRIVER_NOT_FOUND', 'السائق غير موجود', 'Driver not found.');
  const user = await UserModel.findById(driver.userId).select({ name: 1, phone: 1 }).lean();

  const [summary, entries, settlements] = await Promise.all([
    computeDriverSummary(driverId),
    listLedgerEntries({
      ownerType: 'driver',
      ownerId: driverId,
      page: Number(req.query.page ?? 1),
      limit: Number(req.query.limit ?? 25),
      dateFrom: typeof req.query.dateFrom === 'string' ? req.query.dateFrom : undefined,
      dateTo: typeof req.query.dateTo === 'string' ? req.query.dateTo : undefined,
      trackingNo: typeof req.query.trackingNo === 'string' ? req.query.trackingNo : undefined,
      entryType: typeof req.query.entryType === 'string' ? req.query.entryType : undefined,
      bucket: typeof req.query.bucket === 'string' ? req.query.bucket : undefined,
    }),
    listSettlements({
      ownerType: 'driver',
      ownerId: driverId,
      page: Number(req.query.settlementPage ?? 1),
      limit: Number(req.query.settlementLimit ?? 25),
    }),
  ]);

  sendOk(res, {
    owner: {
      id: driver._id.toString(),
      userId: driver.userId.toString(),
      name: user?.name ?? 'سائق طير السعد',
      phone: user?.phone ?? '',
      status: driver.status,
    },
    summary,
    entries,
    settlements,
  });
});

export const adminCreateSettlementController = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth?.userId) throw new ForbiddenError();
  const result = await createSettlement({
    ownerType: req.body.ownerType,
    ownerId: req.body.ownerId,
    kind: req.body.kind,
    totalAmountIqd: Number(req.body.totalAmountIqd),
    method: req.body.method,
    referenceCode: req.body.referenceCode,
    proofImageUrl: req.body.proofImageUrl,
    note: req.body.note,
    confirmedBy: req.auth.userId,
  });
  sendOk(res, result, 201);
});

export const adminCreateLedgerAdjustmentController = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth?.userId) throw new ForbiddenError();
  const created = await createAdjustmentOrReversal({
    entryType: req.body.entryType,
    ownerType: req.body.ownerType,
    ownerId: req.body.ownerId,
    bucket: req.body.bucket,
    direction: req.body.direction,
    amountIqd: req.body.amountIqd !== undefined ? Number(req.body.amountIqd) : undefined,
    reversedEntryId: req.body.reversedEntryId,
    note: req.body.note,
    createdBy: req.auth.userId,
  });
  sendOk(res, { entry: created }, 201);
});
