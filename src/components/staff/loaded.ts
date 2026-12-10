"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { keepSeen, lastSeen } from "./seen";
import { explain } from "./shared";
import { useStaff } from "./StaffGate";

export interface Loaded<T> {
  /** The answer to show. Null until the first one arrives. */
  data: T | null;
  /** True while `data` is the answer to an earlier address and the new one is still loading. */
  stale: boolean;
  problem: string;
  /** Puts an answer in place, for when a save sends back the new list. */
  set: (data: T) => void;
  /** Asks again. */
  again: () => void;
}

/**
 * Loads one of our `/api/staff` addresses. An empty address waits. The last
 * answer for the same address is shown at once while the new one loads.
 */
export function useLoaded<T>(path: string): Loaded<T> {
  const { reload } = useStaff();
  const [got, setGot] = useState<{ path: string; data: T } | null>(() => {
    const data = path ? lastSeen<T>(path) : null;
    return data ? { path, data } : null;
  });
  const [problem, setProblem] = useState("");
  const [asked, setAsked] = useState(0);

  useEffect(() => {
    if (!path) return;
    let alive = true;
    api<T>(path)
      .then((data) => {
        if (!alive) return;
        setGot({ path, data: keepSeen(path, data) });
        setProblem("");
      })
      .catch((error) => alive && setProblem(explain(error, reload)));
    return () => {
      alive = false;
    };
  }, [path, asked, reload]);

  const set = useCallback((data: T) => setGot({ path, data: keepSeen(path, data) }), [path]);
  const again = useCallback(() => setAsked((count) => count + 1), []);

  const mine = got?.path === path ? got.data : path ? lastSeen<T>(path) : null;
  return { data: mine ?? got?.data ?? null, stale: path !== "" && mine === null && !problem, problem, set, again };
}
