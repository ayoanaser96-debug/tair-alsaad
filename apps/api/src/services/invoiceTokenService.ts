import crypto from 'node:crypto';

import { env } from '../config/env.js';

type TokenPurpose = 'rate' | 'merchant';

type SignedPayload = {
  p: TokenPurpose;
  sid: string;
  tc: string;
  exp: number;
};

function secret(): string {
  return env.JWT_ACCESS_SECRET;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf8');
}

function signData(data: string): string {
  return base64UrlEncode(crypto.createHmac('sha256', secret()).update(data).digest());
}

/**
 * Generates an opaque, tamper-proof HMAC-SHA256 token containing ONLY shipment ID,
 * tracking code, purpose (`rate` or `merchant`), and expiry — NEVER raw phone or price.
 */
export function createInvoiceQrToken(
  purpose: TokenPurpose,
  shipmentId: string,
  trackingCode: string,
  ttlDays = 90,
): string {
  const payload: SignedPayload = {
    p: purpose,
    sid: shipmentId,
    tc: trackingCode,
    exp: Math.floor(Date.now() / 1000) + ttlDays * 86_400,
  };
  const body = base64UrlEncode(JSON.stringify(payload));
  const sig = signData(body);
  return `${body}.${sig}`;
}

export function verifyInvoiceQrToken(
  token: string,
  expectedPurpose: TokenPurpose,
): { shipmentId: string; trackingCode: string } | null {
  const parts = String(token ?? '').trim().split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  const expectedSig = signData(body);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(body)) as SignedPayload;
    if (parsed.p !== expectedPurpose) return null;
    if (!parsed.sid || !parsed.tc) return null;
    if (typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return { shipmentId: parsed.sid, trackingCode: parsed.tc };
  } catch {
    return null;
  }
}
