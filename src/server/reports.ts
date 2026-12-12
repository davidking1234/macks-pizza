import type { Db } from "./db";

export interface DaySales {
  date: string;
  orders: number;
  pies: number;
  /** Ticket value including unpaid orders and tips, less refunds. */
  sales: number;
  tips: number;
  refunds: number;
  online: number;
  cancelled: number;
}

export interface SalesReport {
  from: string;
  to: string;
  days: DaySales[];
  totals: Omit<DaySales, "date">;
  /** The most ordered board lines, such as "P pep". */
  topItems: { text: string; count: number }[];
  /** Pies by hour of the day, to see when the rush is. */
  byHour: { hour: number; pies: number }[];
}

/** Sales by day. Cancelled orders are counted separately and add no money. */
export async function salesReport(sql: Db, from: string, to: string): Promise<SalesReport> {
  const rows = await sql<(DaySales & { date: string })[]>`
    select o.service_date::text as date,
      count(*) filter (where o.status <> 'cancelled')::int as orders,
      coalesce(sum(p.pies) filter (where o.status <> 'cancelled'), 0)::int as pies,
      coalesce(sum(o.total_cents - o.refunded_cents) filter (where o.status <> 'cancelled'), 0)::int as sales,
      coalesce(sum(o.tip_cents) filter (where o.status <> 'cancelled'), 0)::int as tips,
      coalesce(sum(o.refunded_cents), 0)::int as refunds,
      count(*) filter (where o.status <> 'cancelled' and o.source = 'online')::int as online,
      count(*) filter (where o.status = 'cancelled')::int as cancelled
    from orders o
    left join (select order_id, sum(pies) as pies from order_items group by order_id) p on p.order_id = o.id
    where o.service_date between ${from} and ${to} and o.status <> 'pending'
    group by o.service_date order by o.service_date`;

  const totals = { orders: 0, pies: 0, sales: 0, tips: 0, refunds: 0, online: 0, cancelled: 0 };
  for (const row of rows) {
    for (const key of Object.keys(totals) as (keyof typeof totals)[]) totals[key] += row[key];
  }

  const topItems = await sql<{ text: string; count: number }[]>`
    select i.text, count(*)::int as count
    from order_items i join orders o on o.id = i.order_id
    where o.service_date between ${from} and ${to} and o.status in ('open', 'done')
    group by i.text order by count desc, i.text limit 15`;

  const byHour = await sql<{ hour: number; pies: number }[]>`
    select (o.time_min / 60)::int as hour, coalesce(sum(i.pies), 0)::int as pies
    from orders o join order_items i on i.order_id = o.id
    where o.service_date between ${from} and ${to} and o.status in ('open', 'done')
    group by 1 order by 1`;

  return { from, to, days: [...rows], totals, topItems: [...topItems], byHour: [...byHour] };
}
