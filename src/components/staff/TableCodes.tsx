"use client";

/** Printable codes for the tables and the counter. A phone that scans one opens that table's ordering page. */

import Link from "next/link";
import { create as createCode } from "qrcode";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { api, problemMessage } from "@/lib/api";
import type { Settings } from "@/lib/settings";
import { StaffFrame } from "./StaffGate";

const groups: { letter: string; name: (seat: number) => string }[] = [
  { letter: "b", name: (seat) => `Booth ${seat}` },
  { letter: "t", name: (seat) => `Table ${seat}` },
  { letter: "c", name: (seat) => `Table C${seat}` },
  { letter: "o", name: (seat) => `Outside ${seat}` },
];

interface Place {
  id: string;
  name: string;
  path: string;
  line: string;
}

const places: Place[] = [
  ...groups.flatMap((group) =>
    [1, 2, 3, 4].map((seat) => ({ id: `${group.letter}${seat}`, name: group.name(seat), path: `/t/${group.letter}${seat}`, line: "Scan to order" })),
  ),
  { id: "counter", name: "Counter", path: "/counter", line: "Scan to order" },
];

const noChange = () => () => {};

/** The square code as one drawing that stays sharp at any size. */
function Code({ text }: { text: string }) {
  const drawing = useMemo(() => {
    const { modules } = createCode(text, { errorCorrectionLevel: "M" });
    let path = "";
    for (let row = 0; row < modules.size; row += 1) {
      for (let column = 0; column < modules.size; column += 1) {
        if (modules.data[row * modules.size + column]) path += `M${column} ${row}h1v1h-1z`;
      }
    }
    return { size: modules.size, path };
  }, [text]);
  const quiet = 2;
  return (
    <svg
      className="code"
      viewBox={`${-quiet} ${-quiet} ${drawing.size + quiet * 2} ${drawing.size + quiet * 2}`}
      role="img"
      aria-label={`Code for ${text}`}
      shapeRendering="crispEdges"
    >
      <rect x={-quiet} y={-quiet} width={drawing.size + quiet * 2} height={drawing.size + quiet * 2} fill="#fff" />
      <path d={drawing.path} fill="#000" />
    </svg>
  );
}

export default function TableCodes() {
  // The address of this site as the browser sees it, so the codes work on the practice site and the live one.
  const origin = useSyncExternalStore(
    noChange,
    () => window.location.origin,
    () => "",
  );
  const [settings, setSettings] = useState<Settings | null>(null);
  // Each code carries a key, so only someone who scanned it can order for that table.
  const [keys, setKeys] = useState<Record<string, string> | null>(null);
  const [problem, setProblem] = useState("");
  const [renewing, setRenewing] = useState(false);

  useEffect(() => {
    let alive = true;
    api<{ settings: Settings }>("/api/staff/settings")
      .then((data) => alive && setSettings(data.settings))
      .catch(() => {});
    api<{ keys: Record<string, string> }>("/api/staff/tables")
      .then((data) => alive && setKeys(data.keys))
      .catch((error) => alive && setProblem(problemMessage(error)));
    return () => {
      alive = false;
    };
  }, []);

  async function renew() {
    if (!window.confirm("Make new codes? Every code already printed stops working, so all of them must be printed and put out again.")) return;
    setRenewing(true);
    setProblem("");
    try {
      setKeys((await api<{ keys: Record<string, string> }>("/api/staff/tables", { action: "renew" })).keys);
    } catch (error) {
      setProblem(problemMessage(error));
    } finally {
      setRenewing(false);
    }
  }

  return (
    <StaffFrame>
      <div className="page codes-page">
        <div className="inner">
          <div className="card no-print">
            <h2>Table codes</h2>
            <p className="help">
              One code for each of the 16 tables and one for the counter. Print them, cut them out and put each on its table. A guest who scans one with their
              phone camera gets the menu for that table.
            </p>
            {settings && (
              <p className={settings.dineInPhoneOrdering && settings.walkInPhoneOrdering ? "ok" : "locked"}>
                Phone ordering at tables is switched <b>{settings.dineInPhoneOrdering ? "on" : "off"}</b>, and at the counter it is switched{" "}
                <b>{settings.walkInPhoneOrdering ? "on" : "off"}</b>.{" "}
                {(!settings.dineInPhoneOrdering || !settings.walkInPhoneOrdering) && "While it is off, a guest who scans a code is asked to order with staff. "}
                <Link href="/staff/settings#switches">Change this in Settings</Link>
              </p>
            )}
            <div className="actions">
              <button type="button" className="btn primary" onClick={() => window.print()} disabled={!origin || !keys}>
                Print the codes
              </button>
              <span className="muted">Six to a page. The codes point at {origin ? origin.replace(/^https?:\/\//, "") : "this site"}.</span>
            </div>
            <p className="help">
              Each code holds its own key, so orders can only come from a phone that scanned it. If the codes are ever copied or misused, make new ones: the
              old ones stop working at once.
            </p>
            {problem && <p className="locked">{problem}</p>}
            <div className="actions">
              <button type="button" className="btn" onClick={() => void renew()} disabled={renewing || !keys}>
                {renewing ? "Making new codes…" : "Make new codes"}
              </button>
            </div>
          </div>
          <div className="codes">
            {origin &&
              keys &&
              places.map((place) => (
                <div className="code-card" key={place.id}>
                  <div className="code-shop">Mack&apos;s Pizza</div>
                  <div className="code-name">{place.name}</div>
                  <Code text={`${origin}${place.path}?k=${keys[place.id] ?? ""}`} />
                  <div className="code-line">{place.line}</div>
                </div>
              ))}
          </div>
        </div>
      </div>
    </StaffFrame>
  );
}
