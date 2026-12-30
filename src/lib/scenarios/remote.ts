import type { PosthogTarget } from "../posthogIngest";
import type { RemoteConfig, RemoteEarlyAccessFeature } from "./types";

/**
 * Read what a tour needs from the project, such as its surveys or product tours,
 * from the same public endpoints posthog-js uses. Survey answers sent to an ID
 * that doesn't exist would never show up anywhere.
 */
export async function fetchRemote(kind: keyof RemoteConfig, target: PosthogTarget): Promise<Partial<RemoteConfig>> {
  const host = target.apiHost.replace(/\/+$/, "");
  const token = encodeURIComponent(target.apiKey);
  const get = async (path: string): Promise<Record<string, unknown>> => {
    const res = await fetch(`${host}${path}`);
    if (!res.ok) throw new Error(`PostHog returned HTTP ${res.status} for ${path.split("?")[0]}`);
    return res.json();
  };

  if (kind === "surveys") {
    const body = await get(`/api/surveys/?token=${token}`);
    return { surveys: (body.surveys as RemoteConfig["surveys"]) ?? [] };
  }
  if (kind === "tours") {
    const body = await get(`/api/product_tours/?token=${token}`);
    const tours = (body.product_tours as RemoteConfig["tours"]) ?? [];
    return { tours: tours.map((tour) => ({ ...tour, steps: tour.steps ?? [] })) };
  }
  if (kind === "supportToken") {
    const body = await get(`/array/${token}/config`);
    const conversations = body.conversations as { enabled?: boolean; token?: string } | false | undefined;
    return { supportToken: (conversations && conversations.enabled && conversations.token) || null };
  }
  const query = ["concept", "alpha", "beta"].map((stage) => `&stage=${stage}`).join("");
  const body = await get(`/api/early_access_features/?token=${token}${query}`);
  const features = (body.earlyAccessFeatures as RemoteEarlyAccessFeature[]) ?? [];
  return { earlyAccessFeatures: features };
}
