import type { Request, Response } from 'express';
import mongoose from 'mongoose';

import { CityModel } from '../models/City.js';
import { DriverModel } from '../models/Driver.js';
import { ShipmentModel } from '../models/Shipment.js';
import { UserModel } from '../models/User.js';
import { createInvoiceQrToken, verifyInvoiceQrToken } from '../services/invoiceTokenService.js';
import { sendOk } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../utils/httpError.js';

const ARABIC_CITY_FALLBACK: Record<string, string> = {
  baghdad: 'بغداد',
  basra: 'البصرة',
  erbil: 'أربيل',
  mosul: 'الموصل',
  ninawa: 'نينوى',
  nineveh: 'نينوى',
  najaf: 'النجف',
  karbala: 'كربلاء',
  sulaymaniyah: 'السليمانية',
  kirkuk: 'كركوك',
  anbar: 'الأنبار',
  babil: 'بابل',
  babylon: 'بابل',
  diyala: 'ديالى',
  wasit: 'واسط',
  dhi_qar: 'ذي قار',
  nasiriyah: 'ذي قار',
  maysan: 'ميسان',
  amarah: 'ميسان',
  muthanna: 'المثنى',
  samawah: 'المثنى',
  qadisiyyah: 'القادسية',
  diwaniyah: 'القادسية',
  salah_al_din: 'صلاح الدين',
  tikrit: 'صلاح الدين',
  duhok: 'دهوك',
  dohuk: 'دهوك',
  halabja: 'حلبجة',
};

function resolveCityNameAr(cityKey: string, cityMap: Map<string, string>): string {
  const key = String(cityKey ?? '').trim().toLowerCase();
  if (!key) return '—';
  return cityMap.get(key) ?? ARABIC_CITY_FALLBACK[key] ?? cityKey;
}

/**
 * Authenticated endpoint for `/invoices/print?ids=TS-101,TS-102` (accepts trackingCode, labelCode, or _id).
 * Strictly enforces authorization:
 * - Admin: can print any shipment.
 * - Sender/Merchant: can ONLY print their own shipments (`senderId === req.auth.userId`).
 *   Any attempt to include another merchant's shipment returns 403 FORBIDDEN.
 * - Driver: can ONLY print shipments assigned to them.
 */
export const getInvoiceShipmentsController = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth?.userId) throw new ForbiddenError();

  const rawIds = String(req.query.ids ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (rawIds.length === 0) {
    throw new ValidationError('يرجى تحديد رقم شحنة واحد على الأقل', 'At least one shipment ID is required.');
  }
  if (rawIds.length > 50) {
    throw new ValidationError('الحد الأقصى للطباعة الدفعية 50 فاتورة', 'Maximum 50 invoices per batch.');
  }

  const objectIds = rawIds.filter((x) => mongoose.isValidObjectId(x)).map((x) => new mongoose.Types.ObjectId(x));
  const upperCodes = rawIds.map((x) => x.toUpperCase());

  const shipments = await ShipmentModel.find({
    $or: [
      ...(objectIds.length ? [{ _id: { $in: objectIds } }] : []),
      { trackingCode: { $in: upperCodes } },
      { labelCode: { $in: upperCodes } },
    ],
  }).lean();

  const isAdmin = req.auth.role === 'admin';
  const driverProfile =
    !isAdmin && req.auth.role === 'driver'
      ? await DriverModel.findOne({ userId: req.auth.userId }).select({ _id: 1 }).lean()
      : null;

  for (const s of shipments) {
    if (isAdmin) continue;
    const isOwnerMerchant = String(s.senderId) === req.auth.userId;
    const isAssignedDriver = !!driverProfile && !!s.driverId && String(s.driverId) === driverProfile._id.toString();
    if (!isOwnerMerchant && !isAssignedDriver) {
      throw new ForbiddenError(
        'FORBIDDEN',
        'غير مسموح بطباعة فواتير شحنات تعود لتاجر آخر',
        'Forbidden: cannot print invoices belonging to another merchant.',
      );
    }
  }

  // Enrich with real merchant name, driver name/code, and Arabic city names
  const senderIds = [...new Set(shipments.map((s) => String(s.senderId)))];
  const driverIds = [...new Set(shipments.map((s) => (s.driverId ? String(s.driverId) : '')).filter(Boolean))];
  const [senders, drivers, cities] = await Promise.all([
    senderIds.length ? UserModel.find({ _id: { $in: senderIds } }).select({ name: 1, phone: 1 }).lean() : [],
    driverIds.length ? DriverModel.find({ _id: { $in: driverIds } }).select({ userId: 1, vehicle: 1 }).lean() : [],
    CityModel.find().select({ key: 1, nameAr: 1 }).lean(),
  ]);

  const driverUserIds = [...new Set(drivers.map((d) => String(d.userId)))];
  const driverUsers = driverUserIds.length
    ? await UserModel.find({ _id: { $in: driverUserIds } }).select({ name: 1, phone: 1 }).lean()
    : [];

  const senderMap = new Map(senders.map((u) => [u._id.toString(), u]));
  const driverMap = new Map(drivers.map((d) => [d._id.toString(), d]));
  const driverUserMap = new Map(driverUsers.map((u) => [u._id.toString(), u]));
  const cityMap = new Map(cities.map((c) => [c.key.toLowerCase(), c.nameAr]));

  // Preserve requested ordering
  const orderIndex = new Map<string, number>();
  rawIds.forEach((raw, idx) => {
    orderIndex.set(raw.toUpperCase(), idx);
    orderIndex.set(raw, idx);
  });

  const formatted = shipments
    .map((s) => {
      const sid = s._id.toString();
      const sender = senderMap.get(String(s.senderId));
      const drv = s.driverId ? driverMap.get(String(s.driverId)) : undefined;
      const drvUser = drv ? driverUserMap.get(String(drv.userId)) : undefined;
      const dropCityAr = resolveCityNameAr(s.dropoff?.city ?? '', cityMap);
      const dropArea = (s.dropoff?.area ?? '').trim();
      const dropStreet = (s.dropoff?.street ?? '').trim();
      const fullDropAddress = [dropCityAr, dropArea, dropStreet].filter((x) => x && x !== '—').join(' - ');
      const paid = s.payment?.status === 'captured' || s.status === 'delivered';

      return {
        id: sid,
        trackingCode: s.trackingCode,
        labelCode: s.labelCode ?? null,
        status: s.status,
        createdAt: s.createdAt,
        merchantName: sender?.name?.trim() || '—',
        merchantPhone: sender?.phone ?? '',
        customerName: s.receiver?.name?.trim() || '—',
        customerPhone: s.receiver?.phone ?? '',
        customerCityAr: dropCityAr,
        customerArea: dropArea || '—',
        customerFullAddress: fullDropAddress || '—',
        driverName: drvUser?.name?.trim() || '',
        driverCode: drv ? drv._id.toString().slice(-6).toUpperCase() : '',
        driverPhone: drvUser?.phone ?? '',
        totalAmountIqd: Math.round(s.pricing?.total ?? 0),
        paymentStatus: s.payment?.status ?? 'pending',
        isPaid: paid,
        notes: [s.package?.description, s.dropoff?.notes].filter(Boolean).join(' · ') || '',
        ratingToken: createInvoiceQrToken('rate', sid, s.trackingCode),
        merchantToken: createInvoiceQrToken('merchant', sid, s.trackingCode),
      };
    })
    .sort((a, b) => {
      const ia = orderIndex.get(a.trackingCode) ?? orderIndex.get(a.id) ?? orderIndex.get(a.labelCode ?? '') ?? 9999;
      const ib = orderIndex.get(b.trackingCode) ?? orderIndex.get(b.id) ?? orderIndex.get(b.labelCode ?? '') ?? 9999;
      return ia - ib;
    });

  sendOk(res, { items: formatted, total: formatted.length });
});

/**
 * Protected endpoint for the bottom-left merchant QR (`/s/merchant/:signedToken`).
 * Verifies the HMAC signature AND verifies the authenticated user owns this shipment (or is admin).
 */
export const getMerchantSignedShipmentController = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth?.userId) throw new ForbiddenError();
  const decoded = verifyInvoiceQrToken(String(req.params.token ?? ''), 'merchant');
  if (!decoded) {
    throw new NotFoundError('INVALID_TOKEN', 'رابط الفاتورة غير صالح أو منتهي الصلاحية', 'Invalid or expired QR token.');
  }

  const shipment = await ShipmentModel.findById(decoded.shipmentId).lean();
  if (!shipment) throw new NotFoundError();

  if (req.auth.role !== 'admin' && String(shipment.senderId) !== req.auth.userId) {
    throw new ForbiddenError('FORBIDDEN', 'غير مسموح بعرض تفاصيل شحنة تاجر آخر', 'Access denied.');
  }

  const [sender, driver, cities] = await Promise.all([
    UserModel.findById(shipment.senderId).select({ name: 1, phone: 1 }).lean(),
    shipment.driverId ? DriverModel.findById(shipment.driverId).select({ userId: 1, vehicle: 1 }).lean() : null,
    CityModel.find().select({ key: 1, nameAr: 1 }).lean(),
  ]);
  const driverUser = driver?.userId
    ? await UserModel.findById(driver.userId).select({ name: 1, phone: 1 }).lean()
    : null;
  const cityMap = new Map(cities.map((c) => [c.key.toLowerCase(), c.nameAr]));

  sendOk(res, {
    id: shipment._id.toString(),
    trackingCode: shipment.trackingCode,
    labelCode: shipment.labelCode ?? null,
    status: shipment.status,
    createdAt: shipment.createdAt,
    merchantName: sender?.name ?? '—',
    customerName: shipment.receiver?.name ?? '—',
    customerPhone: shipment.receiver?.phone ?? '',
    customerCityAr: resolveCityNameAr(shipment.dropoff?.city ?? '', cityMap),
    customerArea: shipment.dropoff?.area ?? '—',
    customerStreet: shipment.dropoff?.street ?? '',
    driverName: driverUser?.name ?? null,
    driverPhone: driverUser?.phone ?? null,
    totalAmountIqd: Math.round(shipment.pricing?.total ?? 0),
    paymentStatus: shipment.payment?.status ?? 'pending',
    notes: [shipment.package?.description, shipment.dropoff?.notes].filter(Boolean).join(' · ') || '',
  });
});

/**
 * Public customer rating info (`GET /public/rate/:token`) — exposes NO raw customer phone or sensitive price.
 */
export const getPublicRateShipmentController = asyncHandler(async (req: Request, res: Response) => {
  const decoded = verifyInvoiceQrToken(String(req.params.token ?? ''), 'rate');
  if (!decoded) {
    throw new NotFoundError('INVALID_TOKEN', 'رابط التقييم غير صالح أو منتهي الصلاحية', 'Invalid rating link.');
  }

  const shipment = await ShipmentModel.findById(decoded.shipmentId)
    .select({ trackingCode: 1, status: 1, driverId: 1, rating: 1 })
    .lean();
  if (!shipment) throw new NotFoundError();

  let driverName: string | null = null;
  if (shipment.driverId) {
    const drv = await DriverModel.findById(shipment.driverId).select({ userId: 1 }).lean();
    if (drv?.userId) {
      const u = await UserModel.findById(drv.userId).select({ name: 1 }).lean();
      driverName = u?.name?.split(/\s+/)[0] ?? null;
    }
  }

  sendOk(res, {
    trackingCode: shipment.trackingCode,
    status: shipment.status,
    driverFirstName: driverName,
    alreadyRated: Boolean(shipment.rating),
    existingStars: shipment.rating?.stars ?? null,
  });
});

/** Public customer driver rating submission (`POST /public/rate/:token`). */
export const postPublicRateShipmentController = asyncHandler(async (req: Request, res: Response) => {
  const decoded = verifyInvoiceQrToken(String(req.params.token ?? ''), 'rate');
  if (!decoded) {
    throw new NotFoundError('INVALID_TOKEN', 'رابط التقييم غير صالح أو منتهي الصلاحية', 'Invalid rating link.');
  }

  const stars = Number(req.body?.stars);
  if (![1, 2, 3, 4, 5].includes(stars)) {
    throw new ValidationError('يرجى اختيار تقييم من 1 إلى 5 نجوم', 'Stars must be 1 to 5.');
  }

  const shipment = await ShipmentModel.findById(decoded.shipmentId);
  if (!shipment) throw new NotFoundError();
  if (shipment.rating) {
    throw new ConflictError('SHIPMENT_ALREADY_RATED', 'تم تقييم هذه الشحنة مسبقاً', 'Already rated.');
  }

  shipment.rating = {
    stars: stars as 1 | 2 | 3 | 4 | 5,
    comment: typeof req.body?.comment === 'string' ? req.body.comment.trim().slice(0, 500) : undefined,
    at: new Date(),
  };
  await shipment.save();

  if (shipment.driverId) {
    const driverDoc = await DriverModel.findById(shipment.driverId);
    if (driverDoc?.userId) {
      const reviewed = await UserModel.findById(driverDoc.userId);
      if (reviewed) {
        const prevAvg = reviewed.rating?.average ?? 0;
        const prevCount = reviewed.rating?.count ?? 0;
        const nextAvg = prevCount === 0 ? stars : (prevAvg * prevCount + stars) / (prevCount + 1);
        reviewed.rating = { average: Number(nextAvg.toFixed(2)), count: prevCount + 1 };
        await reviewed.save();
      }
    }
  }

  sendOk(res, { rated: true, stars });
});
