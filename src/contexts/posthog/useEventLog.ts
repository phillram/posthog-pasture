import { useCallback, useEffect, useState } from "react";
import type { AddLog, EventLogEntry } from "./types";

const MAX_LOG_ENTRIES = 100;
const STORAGE_KEY = "posthog_pasture_event_log";

/** The local Event Log. It survives navigation and reloads in the same tab. */
export function useEventLog() {
  const [eventLog, setEventLog] = useState<EventLogEntry[]>([]);

  useEffect(() => {
    const saved = sessionStorage.getItem(STORAGE_KEY);
    if (!saved) return;
    try {
      const parsed = JSON.parse(saved) as Array<Omit<EventLogEntry, "timestamp"> & { timestamp: string }>;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setEventLog(parsed.map((e) => ({ ...e, timestamp: new Date(e.timestamp) })));
    } catch {
      sessionStorage.removeItem(STORAGE_KEY);
    }
  }, []);

  const addLog = useCallback<AddLog>((entry) => {
    setEventLog((prev) => {
      const next = [{ ...entry, id: crypto.randomUUID(), timestamp: new Date() }, ...prev.slice(0, MAX_LOG_ENTRIES - 1)];
      try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore quota / disabled-storage errors — in-memory state is still the source of truth
      }
      return next;
    });
  }, []);

  const clearEventLog = useCallback(() => {
    setEventLog([]);
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore quota / disabled-storage errors — in-memory state is still cleared
    }
  }, []);

  return { eventLog, addLog, clearEventLog };
}
