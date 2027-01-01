export interface PosthogConfig {
  apiKey: string;
  apiHost: string;
  autocapture: boolean;
  capturePageview: boolean;
  capturePageleave: boolean;
  disableSessionRecording: boolean;
}

export interface EventLogEntry {
  id: string;
  timestamp: Date;
  type: "event" | "identify" | "pageview" | "group" | "error" | "config" | "person" | "flag" | "recording" | "tour";
  name: string;
  properties?: Record<string, unknown>;
}

export type AddLog = (entry: Omit<EventLogEntry, "id" | "timestamp">) => void;

export interface RequestError {
  status: number;
  message: string;
  at: number;
}

/** What `usePosthog()` returns. */
export interface PosthogContextType {
  config: PosthogConfig;
  isInitialized: boolean;
  eventLog: EventLogEntry[];
  localPersonProperties: Record<string, unknown>;
  initPosthog: (apiKey: string, apiHost?: string, redirectTo?: string) => void;
  updateConfig: (updates: Partial<PosthogConfig>) => void;
  resetConfig: () => void;
  captureEvent: (eventName: string, properties?: Record<string, unknown>) => void;
  captureException: (opts: {
    message: string;
    type?: string;
    source?: string;
    lineno?: number;
    stackTrace?: string;
  }) => void;
  identifyUser: (userId: string, properties?: Record<string, unknown>) => void;
  resetPerson: () => void;
  setPersonProperties: (properties: Record<string, unknown>) => void;
  groupIdentify: (groupType: string, groupKey: string, properties?: Record<string, unknown>) => void;
  capturePageview: (url?: string) => void;
  registerSuperProperties: (properties: Record<string, unknown>) => void;
  unregisterSuperProperty: (key: string) => void;
  registerForSession: (properties: Record<string, unknown>) => void;
  unregisterForSession: (key: string) => void;
  setPersonPropertiesForFlags: (properties: Record<string, unknown>) => void;
  unsetPersonProperties: (names: string[]) => void;
  resetGroups: () => void;
  optIn: () => void;
  optOut: () => void;
  isOptedOut: boolean;
  /** PostHog's own consent record: granted, denied, or pending. */
  consentStatus: "granted" | "denied" | "pending";
  featureFlags: Record<string, boolean | string>;
  flagsReady: boolean;
  flagsFailed: boolean;
  /** JSON payload attached to a flag in PostHog, or undefined if it has none. */
  getFlagPayload: (key: string) => unknown;
  reloadFeatureFlags: () => void;
  reloadFeatureFlagsAndCapture: () => void;
  armFlagsReadyLog: () => void;
  flagOverrides: Record<string, boolean | string>;
  setFlagOverride: (key: string, value: boolean | string) => void;
  clearFlagOverrides: () => void;
  startSessionRecording: () => void;
  stopSessionRecording: () => void;
  isRecording: boolean;
  /** Deep link to the current session in PostHog, or null before one starts. */
  getSessionReplayUrl: () => string | null;
  exceptionAutocapture: boolean;
  setExceptionAutocapture: (enabled: boolean) => void;
  addLog: AddLog;
  clearEventLog: () => void;
  lastRequestError: RequestError | null;
  clearRequestError: () => void;
}
