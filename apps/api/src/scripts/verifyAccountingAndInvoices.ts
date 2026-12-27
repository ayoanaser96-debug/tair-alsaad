import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import mongoose from 'mongoose';

// Provide safe test env vars before importing app/config
process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test-access-secret-key-minimum-32-chars-12345';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-minimum-32-chars-67890';
process.env.MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/tayralsaad_verify_mock';

import { createApp } from '../app.js';
import { CityModel } from '../models/City.js';
import { DriverModel } from '../models/Driver.js';
import { LedgerEntryModel } from '../models/LedgerEntry.js';
import { SettlementCounterModel, SettlementModel } from '../models/Settlement.js';
import { ShipmentModel } from '../models/Shipment.js';
import { UserModel } from '../models/User.js';
import { createInvoiceQrToken, verifyInvoiceQrToken } from '../services/invoiceTokenService.js';
import {
  computeDriverSummary,
  computeMerchantSummary,
  createAdjustmentOrReversal,
  createSettlement,
  postDeliveredShipmentLedger,
  postReturnFeeLedger,
} from '../services/ledgerService.js';
import { signAccessToken } from '../utils/signTokens.js';

type AnyDoc = Record<string, any>;

// --- Lightweight In-Memory Store Backing Mongoose Models ---
const ledgerStore: AnyDoc[] = [];
const settlementStore: AnyDoc[] = [];
const counterStore = new Map<string, number>();
const shipmentStore: AnyDoc[] = [];
const userStore: AnyDoc[] = [];
const driverStore: AnyDoc[] = [];
const cityStore: AnyDoc[] = [
  { key: 'baghdad', nameAr: 'بغداد', pricing: { baseFare: 5000 } },
  { key: 'basra', nameAr: 'البصرة', pricing: { baseFare: 8000 } },
];

function idStr(v: any): string {
  if (!v) return '';
  return typeof v === 'string' ? v : v.toString();
}

function matchesFilter(doc: AnyDoc, filter: AnyDoc): boolean {
  for (const [k, cond] of Object.entries(filter)) {
    if (k === '$or' && Array.isArray(cond)) {
      if (!cond.some((sub) => matchesFilter(doc, sub))) return false;
      continue;
    }
    const val = doc[k];
    if (cond && typeof cond === 'object' && !(cond instanceof mongoose.Types.ObjectId) && !(cond instanceof RegExp)) {
      if ('$in' in cond) {
        const list = (cond.$in as any[]).map((x) => idStr(x));
        if (!list.includes(idStr(val))) return false;
      } else {
        // Unsupported operator fallback
        return false;
      }
    } else if (cond instanceof RegExp) {
      if (!cond.test(String(val ?? ''))) return false;
    } else {
      if (idStr(val) !== idStr(cond)) return false;
    }
  }
  return true;
}

function makeChain<T>(result: T) {
  const chain: any = {
    select: () => chain,
    sort: () => chain,
    skip: () => chain,
    limit: () => chain,
    lean: async () => result,
    then: (resolve: (v: T) => void, reject: (e: unknown) => void) => Promise.resolve(result).then(resolve, reject),
  };
  return chain;
}

function installInMemoryMocks() {
  // Mock startSession to simulate standalone fallback (code 20)
  (mongoose as any).startSession = async () => ({
    withTransaction: async (fn: () => Promise<void>) => {
      await fn();
    },
    endSession: async () => {},
  });

  // LedgerEntryModel mocks
  (LedgerEntryModel as any).updateOne = async (filter: AnyDoc, update: AnyDoc, opts?: AnyDoc) => {
    const existing = ledgerStore.find((d) => d.idempotencyKey === filter.idempotencyKey);
    if (existing) {
      return { matchedCount: 1, modifiedCount: 0, upsertedCount: 0 };
    }
    if (opts?.upsert && update?.$setOnInsert) {
      const doc = { _id: new mongoose.Types.ObjectId(), ...update.$setOnInsert };
      ledgerStore.push(doc);
      return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1, upsertedId: doc._id };
    }
    return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 };
  };

  (LedgerEntryModel as any).create = async (docs: AnyDoc[]) => {
    const arr = Array.isArray(docs) ? docs : [docs];
    const created = arr.map((d) => {
      if (ledgerStore.some((x) => x.idempotencyKey === d.idempotencyKey)) {
        throw new Error(`Duplicate idempotencyKey: ${d.idempotencyKey}`);
      }
      const doc = { _id: d._id ?? new mongoose.Types.ObjectId(), ...d };
      ledgerStore.push(doc);
      return doc;
    });
    return created;
  };

  (LedgerEntryModel as any).findById = (id: any) => {
    const found = ledgerStore.find((d) => idStr(d._id) === idStr(id)) ?? null;
    return makeChain(found);
  };

  (LedgerEntryModel as any).findOne = (filter: AnyDoc) => {
    const found = ledgerStore.find((d) => matchesFilter(d, filter)) ?? null;
    return makeChain(found);
  };

  (LedgerEntryModel as any).exists = async (filter: AnyDoc) => {
    const found = ledgerStore.find((d) => matchesFilter(d, filter)) ?? null;
    return found ? { _id: found._id } : null;
  };

  (LedgerEntryModel as any).find = (filter: AnyDoc = {}) => {
    const found = ledgerStore.filter((d) => matchesFilter(d, filter));
    return makeChain(found);
  };

  (LedgerEntryModel as any).countDocuments = async (filter: AnyDoc = {}) =>
    ledgerStore.filter((d) => matchesFilter(d, filter)).length;

  (LedgerEntryModel as any).aggregate = async (pipeline: AnyDoc[]) => {
    const matchStage = pipeline.find((s) => s.$match)?.$match ?? {};
    const groupStage = pipeline.find((s) => s.$group)?.$group;
    const rows = ledgerStore.filter((d) => matchesFilter(d, matchStage));
    if (!groupStage) return rows;

    const groups = new Map<string, { _id: any; total: number }>();
    for (const row of rows) {
      const idObj: AnyDoc = {};
      for (const [k, expr] of Object.entries(groupStage._id)) {
        const field = String(expr).replace(/^\$/, '');
        idObj[k] = row[field];
      }
      const key = JSON.stringify(idObj);
      const prev = groups.get(key) ?? { _id: idObj, total: 0 };
      prev.total += Number(row.amountIqd ?? 0);
      groups.set(key, prev);
    }
    return [...groups.values()];
  };

  // SettlementCounterModel & SettlementModel mocks
  (SettlementCounterModel as any).findOneAndUpdate = async (filter: AnyDoc) => {
    const k = String(filter._id);
    const next = (counterStore.get(k) ?? 0) + 1;
    counterStore.set(k, next);
    return { _id: k, seq: next };
  };

  (SettlementModel as any).create = async (docs: AnyDoc[]) => {
    const arr = Array.isArray(docs) ? docs : [docs];
    const created = arr.map((d) => {
      const doc = { _id: d._id ?? new mongoose.Types.ObjectId(), ...d };
      settlementStore.push(doc);
      return doc;
    });
    return created;
  };

  (SettlementModel as any).find = (filter: AnyDoc = {}) => {
    const found = settlementStore.filter((d) => matchesFilter(d, filter));
    return makeChain(found);
  };

  (SettlementModel as any).countDocuments = async (filter: AnyDoc = {}) =>
    settlementStore.filter((d) => matchesFilter(d, filter)).length;

  // ShipmentModel mocks
  (ShipmentModel as any).findById = (id: any) => {
    const found = shipmentStore.find((d) => idStr(d._id) === idStr(id)) ?? null;
    return makeChain(found);
  };

  (ShipmentModel as any).find = (filter: AnyDoc = {}) => {
    const found = shipmentStore.filter((d) => matchesFilter(d, filter));
    return makeChain(found);
  };

  (ShipmentModel as any).countDocuments = async (filter: AnyDoc = {}) =>
    shipmentStore.filter((d) => matchesFilter(d, filter)).length;

  (ShipmentModel as any).aggregate = async (pipeline: AnyDoc[]) => {
    const matchStage = pipeline.find((s) => s.$match)?.$match ?? {};
    const rows = shipmentStore.filter((d) => matchesFilter(d, matchStage));
    if (rows.length === 0) return [];
    return [
      {
        _id: null,
        total: rows.reduce((acc, r) => acc + Number(r.pricing?.total ?? 0), 0),
        count: rows.length,
      },
    ];
  };

  // CityModel, UserModel, DriverModel mocks
  (CityModel as any).findOne = (filter: AnyDoc) => {
    const found = cityStore.find((d) => matchesFilter(d, filter)) ?? null;
    return makeChain(found);
  };
  (CityModel as any).find = () => makeChain(cityStore);

  (UserModel as any).findById = (id: any) => {
    const found = userStore.find((d) => idStr(d._id) === idStr(id)) ?? null;
    return makeChain(found);
  };
  (UserModel as any).find = (filter: AnyDoc = {}) => {
    const found = userStore.filter((d) => matchesFilter(d, filter));
    return makeChain(found);
  };

  (DriverModel as any).findOne = (filter: AnyDoc) => {
    const found = driverStore.find((d) => matchesFilter(d, filter)) ?? null;
    return makeChain(found);
  };
  (DriverModel as any).findById = (id: any) => {
    const found = driverStore.find((d) => idStr(d._id) === idStr(id)) ?? null;
    return makeChain(found);
  };
  (DriverModel as any).find = (filter: AnyDoc = {}) => {
    const found = driverStore.filter((d) => matchesFilter(d, filter));
    return makeChain(found);
  };
}

async function httpRequest(
  port: number,
  method: string,
  reqPath: string,
  token?: string,
  body?: unknown,
): Promise<{ status: number; json: any }> {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : undefined;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: reqPath,
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => (raw += chunk));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode ?? 0, json: raw ? JSON.parse(raw) : null });
          } catch {
            resolve({ status: res.statusCode ?? 0, json: raw });
          }
        });
      },
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function main() {
  installInMemoryMocks();

  // Seed test actors & shipments
  const adminId = new mongoose.Types.ObjectId();
  const merchantAId = new mongoose.Types.ObjectId();
  const merchantBId = new mongoose.Types.ObjectId();
  const driverAUserId = new mongoose.Types.ObjectId();
  const driverBUserId = new mongoose.Types.ObjectId();
  const driverAProfileId = new mongoose.Types.ObjectId();
  const driverBProfileId = new mongoose.Types.ObjectId();

  userStore.push(
    { _id: adminId, name: 'المدير العام', phone: '+9647700000001', role: 'admin', refreshSession: { hashedJti: 'ok' } },
    { _id: merchantAId, name: 'متجر النور للإلكترونيات', phone: '+9647700000010', role: 'sender', refreshSession: { hashedJti: 'ok' } },
    { _id: merchantBId, name: 'دار الأزياء بغداد', phone: '+9647700000020', role: 'sender', refreshSession: { hashedJti: 'ok' } },
    { _id: driverAUserId, name: 'علي حسن', phone: '+9647700000030', role: 'driver', refreshSession: { hashedJti: 'ok' } },
    { _id: driverBUserId, name: 'كرار جاسم', phone: '+9647700000040', role: 'driver', refreshSession: { hashedJti: 'ok' } },
  );

  driverStore.push(
    { _id: driverAProfileId, userId: driverAUserId, vehicle: { plate: 'BGD-101' } },
    { _id: driverBProfileId, userId: driverBUserId, vehicle: { plate: 'BGD-202' } },
  );

  const shipDeliveredId = new mongoose.Types.ObjectId();
  const shipInTransitId = new mongoose.Types.ObjectId();
  const shipReturnedId = new mongoose.Types.ObjectId();
  const shipMerchantBId = new mongoose.Types.ObjectId();

  shipmentStore.push(
    {
      _id: shipDeliveredId,
      trackingCode: 'TS-MXW7N3TM-7UOR',
      senderId: merchantAId,
      driverId: driverAProfileId,
      status: 'delivered',
      pickup: { city: 'baghdad', area: 'الكرادة', street: 'شارع 62' },
      dropoff: { city: 'baghdad', area: 'المنصور', street: 'شارع الأميرات', notes: 'الاتصال قبل الوصول' },
      receiver: { name: 'أحمد كريم العزاوي', phone: '+9647712345678' },
      package: { description: 'سماعات بلوتوث' },
      pricing: { total: 50000, deliveryFee: 5000, driverCommission: 3500 },
      payment: { status: 'captured' },
      createdAt: new Date('2026-12-20T10:00:00Z'),
    },
    {
      _id: shipInTransitId,
      trackingCode: 'TS-INTRANSIT-01',
      senderId: merchantAId,
      driverId: driverAProfileId,
      status: 'in_transit',
      pickup: { city: 'baghdad', area: 'الكرادة' },
      dropoff: { city: 'basra', area: 'العشار' },
      receiver: { name: 'حسين فاضل', phone: '+9647711112222' },
      pricing: { total: 35000, deliveryFee: 8000, driverCommission: 5600 },
      payment: { status: 'pending' },
      createdAt: new Date('2026-12-21T10:00:00Z'),
    },
    {
      _id: shipReturnedId,
      trackingCode: 'TS-RETURN-01',
      senderId: merchantAId,
      driverId: driverAProfileId,
      status: 'cancelled',
      pickup: { city: 'baghdad', area: 'الكرادة' },
      dropoff: { city: 'baghdad', area: 'الدورة' },
      receiver: { name: 'سارة علي', phone: '+9647711113333' },
      pricing: { total: 20000, deliveryFee: 5000, driverCommission: 3500 },
      payment: { status: 'pending' },
      createdAt: new Date('2026-12-21T11:00:00Z'),
    },
    {
      _id: shipMerchantBId,
      trackingCode: 'TS-MERCHANTB-99',
      senderId: merchantBId,
      driverId: driverBProfileId,
      status: 'pending',
      pickup: { city: 'baghdad', area: 'زيونة' },
      dropoff: { city: 'baghdad', area: 'الأعظمية' },
      receiver: { name: 'مصطفى قاسم', phone: '+9647799998888' },
      pricing: { total: 75000, deliveryFee: 5000, driverCommission: 3500 },
      payment: { status: 'pending' },
      createdAt: new Date('2026-12-22T10:00:00Z'),
    },
  );

  // =========================================================================
  // TEST 1: Double-posting protection on DELIVERED
  // =========================================================================
  const firstPost = await postDeliveredShipmentLedger({
    shipmentId: shipDeliveredId.toString(),
    actorUserId: driverAUserId.toString(),
  });
  assert.equal(firstPost.postedCount, 4, 'First delivery posting must insert exactly 4 entries');

  const secondPost = await postDeliveredShipmentLedger({
    shipmentId: shipDeliveredId.toString(),
    actorUserId: driverAUserId.toString(),
  });
  assert.equal(secondPost.postedCount, 0, 'Duplicate delivery posting must insert 0 entries');
  assert.equal(ledgerStore.length, 4, 'Total ledger entries must remain exactly 4 after double-post');
  console.log('✓ Test 1 PASSED: Double-posting protection (exactly 4 entries on repeated DELIVERED)');

  // =========================================================================
  // TEST 2: Accurate Merchant & Driver math (separate COD vs Commission buckets)
  // =========================================================================
  const postedReturnFee = await postReturnFeeLedger({
    shipmentId: shipReturnedId.toString(),
    returnFeeIqd: 2000,
    actorUserId: adminId.toString(),
  });
  assert.equal(postedReturnFee, true);
  // Idempotency on return fee too
  const duplicateReturnFee = await postReturnFeeLedger({
    shipmentId: shipReturnedId.toString(),
    returnFeeIqd: 2000,
    actorUserId: adminId.toString(),
  });
  assert.equal(duplicateReturnFee, false);

  // Admin records merchant payout (20,000 IQD)
  const merchantSettlement = await createSettlement({
    ownerType: 'merchant',
    ownerId: merchantAId.toString(),
    kind: 'merchant_payout',
    totalAmountIqd: 20000,
    method: 'zain_cash',
    referenceCode: 'ZC-1001',
    confirmedBy: adminId.toString(),
  });
  assert.match(merchantSettlement.settlement.receiptNo, /^STL-\d{4}-0001$/);

  // Admin records driver COD handover (30,000 IQD) AND driver commission payout (1,500 IQD) separately
  const driverHandover = await createSettlement({
    ownerType: 'driver',
    ownerId: driverAProfileId.toString(),
    kind: 'driver_handover',
    totalAmountIqd: 30000,
    method: 'cash',
    confirmedBy: adminId.toString(),
  });
  const driverCommPayout = await createSettlement({
    ownerType: 'driver',
    ownerId: driverAProfileId.toString(),
    kind: 'driver_commission_payout',
    totalAmountIqd: 1500,
    method: 'cash',
    confirmedBy: adminId.toString(),
  });
  assert.notEqual(driverHandover.settlement.id, driverCommPayout.settlement.id, 'Driver handover & commission must be separate settlements');
  assert.equal(driverHandover.entry.entryType, 'driver_cash_handover');
  assert.equal(driverCommPayout.entry.entryType, 'driver_payout');

  const mSummary = await computeMerchantSummary(merchantAId.toString());
  assert.equal(mSummary.incomingIqd, 50000, 'Merchant incomingIqd (الداخل) = 50,000');
  assert.equal(mSummary.outgoingIqd, 27000, 'Merchant outgoingIqd (الطالع) = 5,000 + 2,000 + 20,000 = 27,000');
  assert.equal(mSummary.totalCollectedIqd, 20000, 'Merchant totalCollectedIqd (الاستحصال الكامل) = 20,000 only');
  assert.equal(mSummary.remainingBalanceIqd, 23000, 'Merchant remainingBalanceIqd (الباقي) = 23,000');
  assert.equal(mSummary.pendingInTransitIqd, 35000, 'Pending in-transit card excludes delivered shipments');

  const dSummary = await computeDriverSummary(driverAProfileId.toString());
  assert.equal(dSummary.codCollectedIqd, 50000, 'Driver COD collected = 50,000');
  assert.equal(dSummary.codHandedOverIqd, 30000, 'Driver COD handed over = 30,000');
  assert.equal(dSummary.codRemainingOwedIqd, 20000, 'Driver COD remaining owed = 20,000');
  assert.equal(dSummary.commissionEarnedIqd, 3500, 'Driver commission earned = 3,500');
  assert.equal(dSummary.commissionPaidIqd, 1500, 'Driver commission paid = 1,500');
  assert.equal(dSummary.commissionRemainingIqd, 2000, 'Driver commission remaining = 2,000');
  console.log('✓ Test 2 PASSED: Accurate Merchant & Driver balance formulas (COD and Commission strictly isolated)');

  // =========================================================================
  // TEST 3: Adjustments & Reversals (mandatory note + immutable original entries)
  // =========================================================================
  await assert.rejects(
    () =>
      createAdjustmentOrReversal({
        entryType: 'adjustment',
        ownerType: 'merchant',
        ownerId: merchantAId.toString(),
        bucket: 'balance',
        direction: 'credit',
        amountIqd: 1000,
        note: '   ',
        createdBy: adminId.toString(),
      }),
    /ملاحظة|note|سبب/i,
    'Adjustment with blank note must be rejected',
  );

  const returnFeeEntry = ledgerStore.find((e) => e.entryType === 'return_fee');
  assert.ok(returnFeeEntry, 'Return fee entry must exist');

  await assert.rejects(
    () =>
      createAdjustmentOrReversal({
        entryType: 'reversal',
        reversedEntryId: returnFeeEntry._id.toString(),
        note: '',
        createdBy: adminId.toString(),
      }),
    /ملاحظة|note|سبب/i,
    'Reversal with empty note must be rejected',
  );

  const beforeCount = ledgerStore.length;
  await createAdjustmentOrReversal({
    entryType: 'reversal',
    reversedEntryId: returnFeeEntry._id.toString(),
    note: 'إعفاء التاجر من أجرة الراجع باتفاق الإدارة',
    createdBy: adminId.toString(),
  });
  assert.equal(ledgerStore.length, beforeCount + 1, 'Reversal must append a new entry without deleting original');
  assert.ok(
    ledgerStore.some((e) => idStr(e._id) === idStr(returnFeeEntry._id) && e.status === 'posted'),
    'Original entry must remain intact',
  );
  const mSummaryAfterReversal = await computeMerchantSummary(merchantAId.toString());
  assert.equal(mSummaryAfterReversal.remainingBalanceIqd, 25000, 'Reversing 2,000 debit restores remaining balance to 25,000');
  console.log('✓ Test 3 PASSED: Adjustments & Reversals require non-empty note and keep original entries immutable');

  // =========================================================================
  // TEST 4: Authorization Isolation via Real Express App + Signed JWTs
  // =========================================================================
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const port = addr.port;

  try {
    const tokenMerchantA = signAccessToken({ sub: merchantAId.toString(), role: 'sender', prefs: 'ar' });
    const tokenDriverA = signAccessToken({ sub: driverAUserId.toString(), role: 'driver', prefs: 'ar' });
    const tokenAdmin = signAccessToken({ sub: adminId.toString(), role: 'admin', prefs: 'ar' });

    // 4a. Merchant A querying own summary -> 200
    const ownSummary = await httpRequest(port, 'GET', '/api/merchant/accounting/summary', tokenMerchantA);
    assert.equal(ownSummary.status, 200);
    assert.equal(ownSummary.json.data.remainingBalanceIqd, 25000);

    // 4b. Merchant A trying to query Merchant B -> 403
    const crossMerchantSummary = await httpRequest(
      port,
      'GET',
      `/api/merchant/accounting/summary?merchantId=${merchantBId.toString()}`,
      tokenMerchantA,
    );
    assert.equal(crossMerchantSummary.status, 403, 'Merchant A must get 403 when requesting Merchant B summary');

    // 4c. Merchant A trying to print Merchant B's invoice -> 403
    const crossMerchantInvoice = await httpRequest(
      port,
      'GET',
      '/api/invoices/shipments?ids=TS-MERCHANTB-99',
      tokenMerchantA,
    );
    assert.equal(crossMerchantInvoice.status, 403, 'Merchant A must get 403 when printing Merchant B invoice');

    // 4d. Merchant A printing OWN invoice -> 200 with real Arabic city & real merchant name
    const ownInvoice = await httpRequest(
      port,
      'GET',
      '/api/invoices/shipments?ids=TS-MXW7N3TM-7UOR',
      tokenMerchantA,
    );
    assert.equal(ownInvoice.status, 200);
    const invItem = ownInvoice.json.data.items[0];
    assert.equal(invItem.merchantName, 'متجر النور للإلكترونيات', 'Must use actual DB merchant name');
    assert.equal(invItem.customerCityAr, 'بغداد', 'Must map lowercase baghdad to بغداد');
    assert.equal(invItem.customerArea, 'المنصور');
    assert.ok(invItem.ratingToken && invItem.merchantToken);

    // 4e. Merchant A trying to access Merchant B's signed QR token -> 403
    const merchantBToken = createInvoiceQrToken('merchant', shipMerchantBId.toString(), 'TS-MERCHANTB-99');
    const crossMerchantQr = await httpRequest(
      port,
      'GET',
      `/api/invoices/merchant-token/${encodeURIComponent(merchantBToken)}`,
      tokenMerchantA,
    );
    assert.equal(crossMerchantQr.status, 403, 'Merchant A must get 403 when scanning Merchant B QR token');

    // 4f. Driver A trying to query Driver B -> 403
    const crossDriverSummary = await httpRequest(
      port,
      'GET',
      `/api/driver/accounting/summary?driverId=${driverBProfileId.toString()}`,
      tokenDriverA,
    );
    assert.equal(crossDriverSummary.status, 403, 'Driver A must get 403 when querying Driver B');

    // 4g. Non-admin hitting admin accounting overview -> 403
    const merchantHitsAdmin = await httpRequest(port, 'GET', '/api/admin/accounting/overview', tokenMerchantA);
    assert.equal(merchantHitsAdmin.status, 403, 'Merchant must get 403 on admin accounting');

    // 4h. Admin printing any shipment -> 200
    const adminBatchPrint = await httpRequest(
      port,
      'GET',
      '/api/invoices/shipments?ids=TS-MXW7N3TM-7UOR,TS-MERCHANTB-99',
      tokenAdmin,
    );
    assert.equal(adminBatchPrint.status, 200);
    assert.equal(adminBatchPrint.json.data.items.length, 2);

    console.log('✓ Test 4 PASSED: Strict role & tenant authorization isolation (403 across merchants/drivers/admin)');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  // =========================================================================
  // TEST 5: Signed QR Token Security & Template Integrity
  // =========================================================================
  const rateTok = createInvoiceQrToken('rate', shipDeliveredId.toString(), 'TS-MXW7N3TM-7UOR');
  const merchTok = createInvoiceQrToken('merchant', shipDeliveredId.toString(), 'TS-MXW7N3TM-7UOR');

  assert.ok(!rateTok.includes('7712345678') && !rateTok.includes('50000'), 'Rate QR token must not leak phone or price');
  assert.ok(!merchTok.includes('7712345678') && !merchTok.includes('50000'), 'Merchant QR token must not leak phone or price');
  assert.equal(verifyInvoiceQrToken(rateTok, 'rate')?.trackingCode, 'TS-MXW7N3TM-7UOR');
  assert.equal(verifyInvoiceQrToken(rateTok, 'merchant'), null, 'Rate token must not validate as merchant token');
  assert.equal(verifyInvoiceQrToken(`${rateTok}tampered`, 'rate'), null, 'Tampered token must be rejected');

  const webRoot = path.resolve(process.cwd(), '../web/src/features/invoices/components');
  const thermalSrc = fs.readFileSync(path.join(webRoot, 'ThermalQrInvoice.tsx'), 'utf8');
  const brandedSrc = fs.readFileSync(path.join(webRoot, 'BrandedReceiptInvoice.tsx'), 'utf8');

  for (const forbidden of ['JsBarcode', 'react-barcode', 'CODE128', 'EAN13', 'EAN8']) {
    assert.ok(!thermalSrc.includes(forbidden), `ThermalQrInvoice must not include linear barcode (${forbidden})`);
    assert.ok(!brandedSrc.includes(forbidden), `BrandedReceiptInvoice must not include linear barcode (${forbidden})`);
  }
  assert.ok(!brandedSrc.includes('QRCodeSVG'), 'BrandedReceiptInvoice must not include QR codes');
  assert.ok(thermalSrc.includes('direction: "ltr"') && thermalSrc.includes('whiteSpace: "nowrap"'), 'ThermalQrInvoice must keep tracking No single-line LTR');
  assert.ok(brandedSrc.includes('printColorAdjust: "exact"'), 'BrandedReceiptInvoice must set exact print color adjust');

  console.log('✓ Test 5 PASSED: Signed QR token security & dual invoice template integrity (zero linear barcodes)');
  console.log('\nALL 5 VERIFICATION SUITES PASSED SUCCESSFULLY!');
}

main().catch((err) => {
  console.error('VERIFICATION FAILED:', err);
  process.exit(1);
});
