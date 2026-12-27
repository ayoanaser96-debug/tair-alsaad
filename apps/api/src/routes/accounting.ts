import { Router } from 'express';
import { z } from 'zod';

import * as AccountingController from '../controllers/accounting.controller.js';
import * as InvoicesController from '../controllers/invoices.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireRole } from '../middleware/requireRole.js';
import { validate } from '../middleware/validate.js';
import { LEDGER_BUCKETS, LEDGER_DIRECTIONS, LEDGER_OWNER_TYPES } from '../models/LedgerEntry.js';
import { SETTLEMENT_KINDS, SETTLEMENT_METHODS } from '../models/Settlement.js';

const createSettlementBodySchema = z.object({
  ownerType: z.enum(LEDGER_OWNER_TYPES),
  ownerId: z.string().regex(/^[a-f\d]{24}$/i),
  kind: z.enum(SETTLEMENT_KINDS),
  totalAmountIqd: z.coerce.number().int().positive(),
  method: z.enum(SETTLEMENT_METHODS),
  referenceCode: z.string().trim().max(120).optional(),
  proofImageUrl: z.string().url().optional(),
  note: z.string().trim().max(500).optional(),
});

const createAdjustmentBodySchema = z
  .object({
    entryType: z.enum(['adjustment', 'reversal']),
    ownerType: z.enum(LEDGER_OWNER_TYPES).optional(),
    ownerId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
    bucket: z.enum(LEDGER_BUCKETS).optional(),
    direction: z.enum(LEDGER_DIRECTIONS).optional(),
    amountIqd: z.coerce.number().int().positive().optional(),
    reversedEntryId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
    note: z.string().trim().min(3, 'Note is required for adjustments and reversals').max(500),
  })
  .superRefine((val, ctx) => {
    if (val.entryType === 'reversal' && !val.reversedEntryId) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['reversedEntryId'], message: 'required' });
    }
    if (val.entryType === 'adjustment') {
      if (!val.ownerType) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['ownerType'], message: 'required' });
      if (!val.ownerId) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['ownerId'], message: 'required' });
      if (!val.bucket) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['bucket'], message: 'required' });
      if (!val.direction) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['direction'], message: 'required' });
      if (!val.amountIqd) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['amountIqd'], message: 'required' });
    }
  });

export function buildAccountingRoutes(): Router {
  const router = Router();

  // --- Merchant Accounting (strictly authenticated sender/merchant own data) ---
  router.get(
    '/merchant/accounting/summary',
    authenticate,
    requireRole('sender'),
    AccountingController.merchantAccountingSummaryController,
  );
  router.get(
    '/merchant/accounting/entries',
    authenticate,
    requireRole('sender'),
    AccountingController.merchantAccountingEntriesController,
  );
  router.get(
    '/merchant/accounting/settlements',
    authenticate,
    requireRole('sender'),
    AccountingController.merchantAccountingSettlementsController,
  );

  // --- Driver Accounting (strictly authenticated driver own data) ---
  router.get(
    '/driver/accounting/summary',
    authenticate,
    requireRole('driver'),
    AccountingController.driverAccountingSummaryController,
  );
  router.get(
    '/driver/accounting/entries',
    authenticate,
    requireRole('driver'),
    AccountingController.driverAccountingEntriesController,
  );
  router.get(
    '/driver/accounting/settlements',
    authenticate,
    requireRole('driver'),
    AccountingController.driverAccountingSettlementsController,
  );

  // --- Admin Accounting ---
  router.get(
    '/admin/accounting/overview',
    authenticate,
    requireRole('admin'),
    AccountingController.adminAccountingOverviewController,
  );
  router.get(
    '/admin/accounting/merchants',
    authenticate,
    requireRole('admin'),
    AccountingController.adminAccountingMerchantsController,
  );
  router.get(
    '/admin/accounting/merchants/:id',
    authenticate,
    requireRole('admin'),
    AccountingController.adminAccountingMerchantDetailController,
  );
  router.get(
    '/admin/accounting/drivers',
    authenticate,
    requireRole('admin'),
    AccountingController.adminAccountingDriversController,
  );
  router.get(
    '/admin/accounting/drivers/:id',
    authenticate,
    requireRole('admin'),
    AccountingController.adminAccountingDriverDetailController,
  );
  router.post(
    '/admin/settlements',
    authenticate,
    requireRole('admin'),
    validate('body', createSettlementBodySchema),
    AccountingController.adminCreateSettlementController,
  );
  router.post(
    '/admin/ledger/adjustments',
    authenticate,
    requireRole('admin'),
    validate('body', createAdjustmentBodySchema),
    AccountingController.adminCreateLedgerAdjustmentController,
  );

  // --- Dual Invoices & Signed QR Endpoints ---
  router.get('/invoices/shipments', authenticate, InvoicesController.getInvoiceShipmentsController);
  router.get('/invoices/merchant-token/:token', authenticate, InvoicesController.getMerchantSignedShipmentController);
  router.get('/public/rate/:token', InvoicesController.getPublicRateShipmentController);
  router.post('/public/rate/:token', InvoicesController.postPublicRateShipmentController);

  return router;
}
