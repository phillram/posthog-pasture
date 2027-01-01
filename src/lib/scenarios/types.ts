import type { FlagValue } from "../posthogIngest";
import type { TimingMode } from "../timing";

export type CaptureEvent = {
  /** Set here only when another tour or day has to send the same event. Every event gets an ID before it's sent. */
  uuid?: string;
  event: string;
  distinct_id: string;
  timestamp: string;
  properties: Record<string, unknown>;
};

export interface SimUser {
  distinctId: string;
  personProps: Record<string, unknown>;
  /** Flag values PostHog assigned. Empty unless the scenario sets `needsFlags`. */
  flags: Record<string, FlagValue>;
  /** Set for someone other tours and other days know too. Their details never change. */
  returning?: boolean;
}

export type OptionValue = number | string | boolean | string[];

/** One extra question a tour asks before it runs. */
export type ScenarioOption = { id: string; label: string; help: string } & (
  | { type: "number"; min: number; max: number; unit?: string; presets: number[]; default: number }
  | { type: "select"; choices: { value: string; label: string }[]; default: string }
  | { type: "toggle"; default: boolean }
  /** Pick any number of choices, but at least one. */
  | { type: "multi"; choices: { value: string; label: string; help: string }[]; default: string[] }
  /** Pick one of the project's flags, or one of `choices`. Flag keys can't contain "*", so choices start with it. */
  | { type: "flag"; choices: { value: string; label: string }[]; default: string }
);

export interface RemoteSurvey {
  id: string;
  name: string;
  type: string;
  start_date: string | null;
  end_date: string | null;
  current_iteration?: number | null;
  current_iteration_start_date?: string | null;
  questions: {
    id?: string;
    type: string;
    question: string;
    scale?: number;
    choices?: string[];
  }[];
}

export interface RemoteEarlyAccessFeature {
  name: string;
  flagKey: string | null;
  stage: string;
}

/** Things that exist in the PostHog project and that some data must refer to. */
export interface RemoteConfig {
  surveys: RemoteSurvey[];
  earlyAccessFeatures: RemoteEarlyAccessFeature[];
  /** Lets a visitor open a support ticket. Null when the project has support turned off. */
  supportToken: string | null;
}

export interface ScenarioContext {
  now: number;
  timingMode: TimingMode;
  users: SimUser[];
  options: Record<string, OptionValue>;
  remote: RemoteConfig;
  /** Origin the simulated web traffic claims to come from. No trailing slash. */
  siteUrl: string;
  /** Properties stamped on every event, such as the tour that sent it. */
  tags: Record<string, unknown>;
}

export interface OtlpPayload {
  /** `resourceLogs` array of an OTLP/JSON export. */
  logs: unknown[];
  /** `resourceSpans` array of an OTLP/JSON export. */
  spans: unknown[];
  /** `resourceMetrics` array of an OTLP/JSON export. */
  metrics: unknown[];
  counts: { logs: number; spans: number; metrics: number };
}

export interface SupportTicket {
  distinctId: string;
  /** Who may add to the ticket. PostHog gives each visitor's browser its own. */
  widgetSessionId: string;
  sessionId: string;
  name: string;
  email: string;
  url: string;
  /** The first opens the ticket. The rest are added to it in order. */
  messages: string[];
}

/** A table for the results page. */
export interface ResultTable {
  title: string;
  columns: string[];
  rows: (string | number)[][];
}

export interface ScenarioOutput {
  events: CaptureEvent[];
  tables?: ResultTable[];
  otlp?: OtlpPayload;
  support?: { token: string; tickets: SupportTicket[] };
  /** Set when the project lacks something this scenario needs. */
  skipped?: string;
}

export interface Scenario {
  id: string;
  label: string;
  emoji: string;
  /** One sentence on what the tour shows. */
  description: string;
  /** What arrives in PostHog, one line per kind of data. */
  sends: string[];
  /** PostHog app paths, relative to the app host, where the data shows up. */
  destinations: { label: string; path: string }[];
  options: ScenarioOption[];
  defaultUsers: number;
  maxUsers: number;
  /**
   * How the daily cron runs it, on an ordinary day. Options left out keep their
   * defaults. Quiet and busy days change the number of people, unless `steady`.
   */
  daily: { users: number; options?: Record<string, OptionValue>; steady?: boolean };
  /**
   * Who some of the people are. The rest are new. `regulars` are the people
   * from the "Returning users" tour, so one person shows up across products.
   * `visitors` joined an experiment in the past two weeks, in the daily job only.
   */
  returning?: { from: "regulars" | "visitors"; pct: number };
  /**
   * PostHog dates this data by when it arrives, and can't merge a repeat. The
   * daily job sends it for the present only.
   */
  liveOnly?: boolean;
  /** Set when the scenario picks its own dates. Shown instead of the timing question. */
  timingNote?: string;
  needsFlags?: boolean;
  needsRemote?: keyof RemoteConfig;
  build: (ctx: ScenarioContext) => ScenarioOutput;
}
