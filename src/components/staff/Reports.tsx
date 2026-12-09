"use client";

/** Sales for a range of days: totals, each day, the rush by hour and the favourite items. */

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/pricing";
import { addDays, formatClock, formatDayShort, isDay } from "@/lib/time";
import { explain, useRestaurantNow } from "./shared";
import { StaffFrame, useStaff } from "./StaffGate";

interface DaySales {
  date: string;
  orders: number;
  pies: number;
  sales: number;
  tips: number;
  refunds: number;
  online: number;
  cancelled: number;
}

interface Report {
  from: string;
  to: string;
  days: DaySales[];
  totals: Omit<DaySales, "date">;
  topItems: { text: string; count: number }[];
  byHour: { hour: number; pies: number }[];
}

type Pick = "today" | "week" | "month" | "custom";
const pickNames: Record<Pick, string> = { today: "Today", week: "Last 7 days", month: "Last 30 days", custom: "Choose dates" };

function share(part: number, whole: number): string {
  return whole > 0 ? `${Math.round((part / whole) * 100)}%` : "0%";
}

export default function Reports() {
  const { reload } = useStaff();
  const now = useRestaurantNow();
  const [pick, setPick] = useState<Pick>("week");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [problem, setProblem] = useState("");

  const today = now?.date;
  let from: string | undefined;
  let to: string | undefined;
  if (today) {
    if (pick === "custom") {
      from = customFrom || addDays(today, -6);
      to = customTo || today;
    } else {
      to = today;
      from = pick === "today" ? today : addDays(today, pick === "week" ? -6 : -29);
    }
  }
  const backwards = Boolean(from && to && from > to);
  const wanted = from && to && isDay(from) && isDay(to) && !backwards ? `from=${from}&to=${to}` : "";

  useEffect(() => {
    if (!wanted) return;
    let alive = true;
    api<Report>(`/api/staff/reports?${wanted}`)
      .then((data) => {
        if (!alive) return;
        setReport(data);
        setProblem("");
      })
      .catch((error) => alive && setProblem(explain(error, reload)));
    return () => {
      alive = false;
    };
  }, [wanted, reload]);

  const fresh = report && wanted === `from=${report.from}&to=${report.to}` ? report : null;
  const totals = report?.totals;
  const busiest = report ? Math.max(1, ...report.byHour.map((entry) => entry.pies)) : 1;
  const favourite = report ? Math.max(1, ...report.topItems.map((entry) => entry.count)) : 1;

  return (
    <StaffFrame>
      <div className="page">
        <div className="inner">
          <div className="card">
            <h2>Reports</h2>
            <div className="actions picks" role="group" aria-label="Which days">
              {(Object.keys(pickNames) as Pick[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  className={pick === key ? "btn primary" : "btn"}
                  aria-pressed={pick === key}
                  onClick={() => {
                    if (key === "custom" && from && to) {
                      setCustomFrom(from);
                      setCustomTo(to);
                    }
                    setPick(key);
                  }}
                >
                  {pickNames[key]}
                </button>
              ))}
            </div>
            {pick === "custom" && (
              <div className="fields two" style={{ marginTop: 10 }}>
                <label className="field">
                  From
                  <input type="date" className="input date" value={from ?? ""} max={to} onChange={(event) => setCustomFrom(event.target.value)} />
                </label>
                <label className="field">
                  To
                  <input type="date" className="input date" value={to ?? ""} min={from} onChange={(event) => setCustomTo(event.target.value)} />
                </label>
              </div>
            )}
            {backwards && <p className="error">The first day is after the last day.</p>}
            {report && (
              <p className="muted" style={{ margin: "10px 0 0" }} aria-live="polite">
                {report.from === report.to ? formatDayShort(report.from) : `${formatDayShort(report.from)} to ${formatDayShort(report.to)}`}
                {!fresh && !problem && " · loading…"}
              </p>
            )}
            {problem && (
              <p className="error" role="alert">
                {problem}
              </p>
            )}
            {!report && !problem && <p className="muted">Loading…</p>}
          </div>

          {report && totals && (
            <div className={fresh ? undefined : "stale"}>
              <div className="card">
                <div className="tiles">
                  <div className="tile">
                    <b>{totals.orders}</b>orders
                  </div>
                  <div className="tile">
                    <b>{totals.pies}</b>pies
                  </div>
                  <div className="tile">
                    <b>{formatMoney(totals.sales)}</b>sales
                  </div>
                  <div className="tile">
                    <b>{formatMoney(totals.tips)}</b>tips
                  </div>
                  <div className="tile">
                    <b>{formatMoney(totals.refunds)}</b>refunded
                  </div>
                  <div className="tile">
                    <b>{share(totals.online, totals.orders)}</b>ordered online
                  </div>
                  <div className="tile">
                    <b>{totals.cancelled}</b>cancelled
                  </div>
                </div>
                <p className="help" style={{ margin: "10px 0 0" }}>
                  Sales are the money taken, tips included, after refunds. Cancelled orders are counted on their own and add no money.
                </p>
              </div>

              <div className="card">
                <h2>By day</h2>
                {report.days.length === 0 ? (
                  <p className="muted">No orders in these days.</p>
                ) : (
                  <div className="scroll-x">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Day</th>
                          <th className="num">Orders</th>
                          <th className="num">Pies</th>
                          <th className="num">Sales</th>
                          <th className="num">Tips</th>
                          <th className="num">Refunded</th>
                          <th className="num">Online</th>
                          <th className="num">Cancelled</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.days.map((day) => (
                          <tr key={day.date}>
                            <td style={{ whiteSpace: "nowrap" }}>{formatDayShort(day.date)}</td>
                            <td className="num">{day.orders}</td>
                            <td className="num">{day.pies}</td>
                            <td className="num">{formatMoney(day.sales)}</td>
                            <td className="num">{formatMoney(day.tips)}</td>
                            <td className="num">{formatMoney(day.refunds)}</td>
                            <td className="num">{share(day.online, day.orders)}</td>
                            <td className="num">{day.cancelled}</td>
                          </tr>
                        ))}
                      </tbody>
                      {report.days.length > 1 && (
                        <tfoot>
                          <tr>
                            <td>Total</td>
                            <td className="num">{totals.orders}</td>
                            <td className="num">{totals.pies}</td>
                            <td className="num">{formatMoney(totals.sales)}</td>
                            <td className="num">{formatMoney(totals.tips)}</td>
                            <td className="num">{formatMoney(totals.refunds)}</td>
                            <td className="num">{share(totals.online, totals.orders)}</td>
                            <td className="num">{totals.cancelled}</td>
                          </tr>
                        </tfoot>
                      )}
                    </table>
                  </div>
                )}
              </div>

              <div className="two-cards">
                <div className="card">
                  <h2>Pies by hour</h2>
                  <p className="help">When the rush is. Each bar is the pies due in that hour, over all the days chosen.</p>
                  {report.byHour.length === 0 ? (
                    <p className="muted">No pies in these days.</p>
                  ) : (
                    <ul className="bars">
                      {report.byHour.map((entry) => (
                        <li key={entry.hour}>
                          <span className="bar-label">{formatClock(entry.hour * 60).replace(":00", "")}</span>
                          <span className="bar-track">
                            <span className="bar-fill" style={{ width: `${(entry.pies / busiest) * 100}%` }} />
                          </span>
                          <span className="bar-value">{entry.pies}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="card">
                  <h2>Most ordered</h2>
                  <p className="help">The lines that appear most often on the board.</p>
                  {report.topItems.length === 0 ? (
                    <p className="muted">Nothing ordered in these days.</p>
                  ) : (
                    <ul className="bars items">
                      {report.topItems.map((entry) => (
                        <li key={entry.text}>
                          <span className="bar-label">{entry.text}</span>
                          <span className="bar-track">
                            <span className="bar-fill" style={{ width: `${(entry.count / favourite) * 100}%` }} />
                          </span>
                          <span className="bar-value">{entry.count}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </StaffFrame>
  );
}
