/**
 * The answers the customer pages get from our own `/api` routes. The shapes
 * come from the server code, so the two cannot drift apart.
 */

import type { CustomerOrder, PickupDay, PlacedOrder } from "@/server/orders";
import type { PaymentConfig, PaymentMode } from "@/server/payments";

export type { CustomerOrder, PaymentConfig, PaymentMode, PickupDay, PlacedOrder };

export interface CustomerInfo {
  name: string;
  email: string;
  phone?: string;
}

/** `GET /api/order/config` */
export interface OrderConfig {
  practice: boolean;
  onlineOrdering: boolean;
  closedMessage?: string;
  tipPercents: number[];
  maxPies: number;
  preorderDays: number;
  cancelCutoffMinutes: number;
  soldOut: string[];
  payment: PaymentConfig;
  customer: CustomerInfo | null;
}

/** `GET /api/table/config?mode=` */
export interface TableConfig {
  open: boolean;
  message?: string;
  payOnPhone: boolean;
  payLater: boolean;
  practice: boolean;
  tipPercents: number[];
  soldOut: string[];
  payment: PaymentConfig;
}

/** `GET /api/order/times?pies=` */
export interface PickupTimes {
  now?: number;
  open: boolean;
  message?: string;
  days: PickupDay[];
}

/** `GET /api/account` */
export interface Account {
  /** Restaurant day when signed in, including during Practice Night. */
  today?: string;
  customer: CustomerInfo | null;
  orders: CustomerOrder[];
}
