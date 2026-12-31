import { chance, pick, pickWeighted, randInt } from "../random";
import { SHOP_PRODUCTS } from "../shopCatalog";
import { Session, anonymousVisitor, placeFor, deviceFor, webProps } from "./session";
import { recentIncident } from "./story";
import type { Scenario } from "./types";

type Props = Record<string, unknown>;

const SOURCES: readonly (readonly [Props, number])[] = [
  [{ $referrer: "$direct", $referring_domain: "$direct" }, 25],
  [{ $referrer: "https://www.google.com/", $referring_domain: "www.google.com" }, 25],
  [{ $referrer: "https://duckduckgo.com/", $referring_domain: "duckduckgo.com" }, 5],
  [{ $referrer: "https://news.ycombinator.com/", $referring_domain: "news.ycombinator.com" }, 7],
  [{ $referrer: "https://www.reddit.com/", $referring_domain: "www.reddit.com" }, 6],
  [{ $referrer: "https://chatgpt.com/", $referring_domain: "chatgpt.com" }, 7],
];

const CAMPAIGNS: Props[] = [
  { utm_source: "google", utm_medium: "cpc", utm_campaign: "winter_plushies", utm_term: "hedgehog plushie", gclid: "pasture-demo-click", $referrer: "https://www.google.com/", $referring_domain: "www.google.com" },
  { utm_source: "facebook", utm_medium: "paid_social", utm_campaign: "hoodie_launch", utm_content: "video_a", $referrer: "https://www.facebook.com/", $referring_domain: "www.facebook.com" },
  { utm_source: "newsletter", utm_medium: "email", utm_campaign: "weekly_quills", $referrer: "$direct", $referring_domain: "$direct" },
  { utm_source: "linkedin", utm_medium: "paid_social", utm_campaign: "team_merch", $referrer: "https://www.linkedin.com/", $referring_domain: "www.linkedin.com" },
  { utm_source: "hedgecast", utm_medium: "podcast", utm_campaign: "episode_42", $referrer: "$direct", $referring_domain: "$direct" },
];

/** PostHog counts a one-page visit as a bounce only when it lasts under 10 seconds. */
const BOUNCE_MS = 8_000;

const PAGES: { path: string; title: string }[] = [
  { path: "/shop", title: "Hedgehog shop" },
  { path: "/shop/checkout", title: "Checkout" },
  { path: "/shop/help", title: "Help" },
  ...SHOP_PRODUCTS.map((p) => ({ path: `/shop/product/${p.id}`, title: p.name })),
];

function clickElements(text: string, attr: string): Props[] {
  return [
    { tag_name: "button", $el_text: text, attr__class: "shop-button", "attr__data-attr": attr, nth_child: 1, nth_of_type: 1, order: 0 },
    { tag_name: "main", nth_child: 2, nth_of_type: 1, order: 1 },
    { tag_name: "body", nth_child: 2, nth_of_type: 1, order: 2 },
  ];
}

function heatmapPoints(url: string, width: number, height: number): Props {
  const points = Array.from({ length: randInt(3, 9) }, () => ({
    // Clicks gather around the middle, where the page's buttons are.
    x: Math.round(width * (0.5 + (Math.random() + Math.random() - 1) * 0.35)),
    y: Math.round(height * (0.45 + (Math.random() + Math.random() - 1) * 0.4)),
    target_fixed: false,
    type: pickWeighted([["click", 5], ["mousemove", 4], ["rageclick", 1]] as const),
  }));
  return { $heatmap_data: { [url]: points } };
}

export const webAnalytics: Scenario = {
  id: "web-analytics",
  label: "Web analytics",
  emoji: "🌐",
  description: "Visitors arrive from search, ads, social and email, browse the shop, and leave.",
  sends: [
    "Pageviews and pageleaves with referrers, UTM tags, browsers, devices and countries",
    "Scroll depth, bounces and time on page",
    "Autocaptured clicks, rage clicks and dead clicks",
    "Heatmap points and web vitals",
    "Mostly anonymous visitors, and some who are logged in",
  ],
  destinations: [
    { label: "Web analytics", path: "/web" },
    { label: "Heatmaps", path: "/heatmaps" },
  ],
  options: [
    { id: "campaignPct", type: "number", label: "Visitors from campaigns", help: "The rest come from search, social, AI chats or direct.", min: 0, max: 100, unit: "%", presets: [0, 25, 50, 100], default: 25 },
    { id: "bouncePct", type: "number", label: "Bounce rate", help: "Visitors who see one page and leave.", min: 0, max: 100, unit: "%", presets: [10, 35, 60], default: 35 },
    { id: "loggedInPct", type: "number", label: "Logged-in visitors", help: "The rest stay anonymous and get no person in PostHog.", min: 0, max: 100, unit: "%", presets: [0, 20, 50, 100], default: 20 },
    { id: "slowPct", type: "number", label: "Slow page loads", help: "Pages whose web vitals land in the poor range.", min: 0, max: 100, unit: "%", presets: [0, 15, 50], default: 15 },
  ],
  defaultUsers: 50,
  maxUsers: 500,
  daily: { users: 60 },
  returning: { from: "regulars", pct: 70 },
  build(ctx) {
    // Pages load slowly for much of the day when the database struggles.
    const slowPct = Number(ctx.options.slowPct) + (recentIncident(ctx.now, ctx.timingMode)?.kind === "database" ? 30 : 0);
    const events = ctx.users.flatMap((user, index) => {
      const device = deviceFor(user);
      const width = Number(device.$viewport_width);
      const height = Number(device.$viewport_height);
      const source = chance(Number(ctx.options.campaignPct)) ? pick(CAMPAIGNS) : pickWeighted(SOURCES);
      const visitor = chance(Number(ctx.options.loggedInPct)) ? undefined : anonymousVisitor();
      const bounced = chance(Number(ctx.options.bouncePct));
      const session = new Session(ctx, user, { index, ...visitor, common: { ...device, ...source, ...visitor?.common }, maxMs: bounced ? BOUNCE_MS : undefined });
      const visits = bounced ? [pick(PAGES)] : Array.from({ length: randInt(2, 6) }, () => pick(PAGES));
      let previous: Props = {};

      for (const page of visits) {
        const web = webProps(ctx.siteUrl, page.path, page.title);
        const url = String(web.$current_url);
        session.add("$pageview", { ...web, ...previous });

        const slow = chance(slowPct);
        const vitals = slow
          ? { $web_vitals_LCP_value: randInt(4100, 7500), $web_vitals_FCP_value: randInt(3100, 5000), $web_vitals_INP_value: randInt(510, 900), $web_vitals_CLS_value: 0.31 }
          : { $web_vitals_LCP_value: randInt(900, 2400), $web_vitals_FCP_value: randInt(500, 1700), $web_vitals_INP_value: randInt(40, 190), $web_vitals_CLS_value: 0.02 };
        session.add("$web_vitals", { ...web, ...vitals });

        if (!bounced) {
          session.add("$autocapture", {
            ...web,
            $event_type: "click",
            $elements: clickElements("Add to cart", "shop-add-to-cart"),
          });
          session.add("$$heatmap", { ...web, ...heatmapPoints(url, width, height) });
          if (chance(8)) {
            session.add("$rageclick", { ...web, $event_type: "click", $elements: clickElements("Apply", "shop-apply-gift-card") });
          }
          if (chance(8)) {
            session.add("$dead_click", {
              ...web,
              $event_type: "click",
              $dead_click_absolute_timeout: true,
              $dead_click_absolute_delay_ms: 2750,
              $elements: clickElements("Size guide", "shop-size-guide"),
            });
          }
        }

        const depth = bounced ? 0.3 : 0.4 + Math.random() * 0.6;
        const contentHeight = height * 2.5;
        previous = {
          $prev_pageview_pathname: page.path,
          $prev_pageview_last_scroll_percentage: depth,
          $prev_pageview_max_scroll_percentage: depth,
          $prev_pageview_max_scroll: Math.round(contentHeight * depth),
          $prev_pageview_last_content_percentage: depth,
          $prev_pageview_max_content_percentage: depth,
        };
      }

      const last = visits[visits.length - 1];
      session.add("$pageleave", { ...webProps(ctx.siteUrl, last.path, last.title), ...previous });

      // Time on page has to match the timestamps, which exist only now.
      let openedAt = 0;
      return session.build().map((event) => {
        if (event.event !== "$pageview" && event.event !== "$pageleave") return event;
        const at = Date.parse(event.timestamp);
        const seconds = (at - openedAt) / 1000;
        openedAt = at;
        return "$prev_pageview_pathname" in event.properties
          ? { ...event, properties: { ...event.properties, $prev_pageview_duration: seconds } }
          : event;
      });
    });
    return { events };
  },
};

export const identity: Scenario = {
  id: "identity",
  label: "People and identity",
  emoji: "🪪",
  description: "Anonymous visitors browse first, then sign up, and PostHog joins the two into one person.",
  sends: [
    "Anonymous events that join a person after sign-up",
    "Visitors who never sign up and get no person profile",
    "Aliases, consent changes and profile updates",
  ],
  destinations: [{ label: "People", path: "/persons" }],
  options: [
    { id: "signupPct", type: "number", label: "Visitors who sign up", help: "The rest stay anonymous.", min: 0, max: 100, unit: "%", presets: [20, 50, 100], default: 50 },
  ],
  defaultUsers: 20,
  maxUsers: 300,
  daily: { users: 20 },
  build(ctx) {
    const events = ctx.users.flatMap((user, index) => {
      const anonId = crypto.randomUUID();
      const common = { ...deviceFor(user), ...webProps(ctx.siteUrl, "/shop", "Hedgehog shop"), $device_id: anonId };
      const session = new Session(ctx, user, { index, common, anonymous: true, distinctId: anonId });
      const signsUp = chance(Number(ctx.options.signupPct));
      const profile = signsUp ? {} : { $process_person_profile: false };

      session.add("$pageview", profile);
      session.add("pasture_product_viewed", { ...profile, sku: pick(SHOP_PRODUCTS).id });
      if (!signsUp) return session.build();

      session.add("$identify", {
        $anon_distinct_id: anonId,
        $set: { ...user.personProps, country: placeFor(user.distinctId).$geoip_country_code, pasture_tour: true, $geoip_country_name: placeFor(user.distinctId).$geoip_country_name },
        $set_once: { first_seen_on: "shop" },
      });
      session.add("pasture_signup", { source: "organic" });
      if (index % 4 === 0) {
        session.add("$create_alias", { distinct_id: user.distinctId, alias: `crm_${user.distinctId}` });
      }
      session.add("$set", { $set: { newsletter: chance(40), favorite_product: pick(SHOP_PRODUCTS).name } });
      if (index % 5 === 0) session.add("$opt_in");

      // Everything from $identify on belongs to the new account.
      let identified = false;
      return session.build().map((event) => {
        if (event.event === "$identify") identified = true;
        return identified ? { ...event, distinct_id: user.distinctId } : event;
      });
    });
    return { events };
  },
};

const CSP_RULES = [
  { directive: "script-src-elem", blocked: "https://cdn.widgets.example/chat.js" },
  { directive: "img-src", blocked: "https://pixels.example/track.gif" },
  { directive: "connect-src", blocked: "https://api.unlisted.example/v1/ping" },
  { directive: "style-src-elem", blocked: "inline" },
];

export const csp: Scenario = {
  id: "csp",
  label: "CSP violations",
  emoji: "🛡️",
  description: "Browsers report resources that the shop's content security policy blocked.",
  sends: ["Content security policy reports for scripts, images, styles and requests"],
  destinations: [{ label: "Activity", path: "/activity/explore" }],
  options: [
    { id: "enforcedPct", type: "number", label: "Enforced", help: "The rest are report-only.", min: 0, max: 100, unit: "%", presets: [0, 50, 100], default: 50 },
  ],
  defaultUsers: 15,
  maxUsers: 200,
  daily: { users: 10 },
  build(ctx) {
    const events = ctx.users.flatMap((user, index) => {
      const page = pick(PAGES);
      const session = new Session(ctx, user, { index, anonymous: true, common: deviceFor(user) });
      const rule = pick(CSP_RULES);
      session.add("$csp_violation", {
        ...webProps(ctx.siteUrl, page.path, page.title),
        $process_person_profile: false,
        $csp_document_url: `${ctx.siteUrl}${page.path}`,
        $csp_violated_directive: rule.directive,
        $csp_effective_directive: rule.directive,
        $csp_blocked_url: rule.blocked,
        $csp_original_policy: "default-src 'self'; report-uri /report",
        $csp_disposition: chance(Number(ctx.options.enforcedPct)) ? "enforce" : "report",
        $csp_status_code: 200,
        $csp_report_type: "csp-violation",
        $csp_version: "1",
      });
      return session.build();
    });
    return { events };
  },
};
