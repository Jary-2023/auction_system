import type { AuctionStatus } from './common';

export interface Order {
  id: string;
  orderNo: string;
  lotTitle: string;
  buyer: string;
  amount: string;
  status: AuctionStatus;
  createdAt: string;
  paymentStatus?: string;
  shippingStatus?: string;
  receiverName?: string;
  receiverPhone?: string;
  receiverAddress?: string;
  paymentOrder?: {
    id: number;
    status: string;
    paymentChannel: string;
    externalPaymentNo: string;
    paidAt?: string | null;
  } | null;
  shipment?: {
    id: number;
    courierCompany: string;
    trackingNo: string;
    status: string;
    shippedAt?: string | null;
    deliveredAt?: string | null;
  } | null;
  afterSaleRequests?: Array<{
    id: number;
    type: string;
    reason: string;
    status: string;
    resolution?: string | null;
  }>;
}
