import { useCallback, useEffect, useState } from "react";
import posthog from "posthog-js";
import type { AddLog } from "./types";

const STORAGE_KEY = "posthog_pasture_person_props";

type Props = Record<string, unknown>;

/**
 * The person, and the properties sent for them. Pasture keeps its own copy of
 * those, because posthog-js sends `$set` events but doesn't store the values
 * where the page can read them.
 */
export function usePersonProperties(isInitialized: boolean, addLog: AddLog) {
  const [localPersonProperties, setLocalPersonProperties] = useState<Props>({});

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return;
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLocalPersonProperties(JSON.parse(saved));
    } catch {
      localStorage.removeItem(STORAGE_KEY);
    }
  }, []);

  const change = useCallback((update: (prev: Props) => Props) => {
    setLocalPersonProperties((prev) => {
      const next = update(prev);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const clearLocalPersonProperties = useCallback(() => {
    setLocalPersonProperties({});
    localStorage.removeItem(STORAGE_KEY);
  }, []);

  const identifyUser = useCallback(
    (userId: string, properties?: Props) => {
      if (!isInitialized) return;
      posthog.identify(userId, properties);
      if (properties && Object.keys(properties).length > 0) change((prev) => ({ ...prev, ...properties }));
    },
    [isInitialized, change]
  );

  const resetPerson = useCallback(() => {
    if (!isInitialized) return;
    posthog.reset();
    clearLocalPersonProperties();
    addLog({ type: "person", name: "Person Reset" });
  }, [isInitialized, addLog, clearLocalPersonProperties]);

  const setPersonProperties = useCallback(
    (properties: Props) => {
      if (!isInitialized) return;
      posthog.setPersonProperties(properties);
      change((prev) => ({ ...prev, ...properties }));
    },
    [isInitialized, change]
  );

  const unsetPersonProperties = useCallback(
    (names: string[]) => {
      if (!isInitialized || names.length === 0) return;
      posthog.unsetPersonProperties(names);
      change((prev) => Object.fromEntries(Object.entries(prev).filter(([name]) => !names.includes(name))));
      addLog({ type: "person", name: "Person Properties Unset", properties: { names } });
    },
    [isInitialized, addLog, change]
  );

  return { localPersonProperties, clearLocalPersonProperties, identifyUser, resetPerson, setPersonProperties, unsetPersonProperties };
}
