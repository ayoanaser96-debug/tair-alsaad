import { unwrap } from "@/lib/api/adapters";
import { apiRequestUnchecked } from "@/lib/api/client";

export interface PrintableInvoiceShipment {
  id: string;
  trackingCode: string;
  labelCode: string | null;
  status: string;
  createdAt: string;
  merchantName: string;
  merchantPhone: string;
  customerName: string;
  customerPhone: string;
  customerCityAr: string;
  customerArea: string;
  customerFullAddress: string;
  driverName: string;
  driverCode: string;
  driverPhone: string;
  totalAmountIqd: number;
  paymentStatus: string;
  isPaid: boolean;
  notes: string;
  ratingToken: string;
  merchantToken: string;
}

export interface MerchantSignedShipment {
  id: string;
  trackingCode: string;
  labelCode: string | null;
  status: string;
  createdAt: string;
  merchantName: string;
  customerName: string;
  customerPhone: string;
  customerCityAr: string;
  customerArea: string;
  customerStreet: string;
  driverName: string | null;
  driverPhone: string | null;
  totalAmountIqd: number;
  paymentStatus: string;
  notes: string;
}

export interface PublicRateShipmentInfo {
  trackingCode: string;
  status: string;
  driverFirstName: string | null;
  alreadyRated: boolean;
  existingStars: number | null;
}

export async function fetchInvoiceShipmentsApi(
  ids: string[],
): Promise<{ items: PrintableInvoiceShipment[]; total: number }> {
  const qs = new URLSearchParams({ ids: ids.join(",") }).toString();
  const res = await apiRequestUnchecked<unknown>({
    method: "GET",
    url: `/invoices/shipments?${qs}`,
  });
  return unwrap<{ items: PrintableInvoiceShipment[]; total: number }>(res);
}

export async function fetchMerchantSignedShipmentApi(token: string): Promise<MerchantSignedShipment> {
  const res = await apiRequestUnchecked<unknown>({
    method: "GET",
    url: `/invoices/merchant-token/${encodeURIComponent(token)}`,
  });
  return unwrap<MerchantSignedShipment>(res);
}

export async function fetchPublicRateApi(token: string): Promise<PublicRateShipmentInfo> {
  const res = await apiRequestUnchecked<unknown>({
    method: "GET",
    url: `/public/rate/${encodeURIComponent(token)}`,
  });
  return unwrap<PublicRateShipmentInfo>(res);
}

export async function submitPublicRateApi(
  token: string,
  stars: number,
  comment?: string,
): Promise<{ rated: boolean; stars: number }> {
  const res = await apiRequestUnchecked<unknown>({
    method: "POST",
    url: `/public/rate/${encodeURIComponent(token)}`,
    data: { stars, comment: comment?.trim() || undefined },
  });
  return unwrap<{ rated: boolean; stars: number }>(res);
}
