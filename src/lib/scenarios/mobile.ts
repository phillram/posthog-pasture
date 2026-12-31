import { chance, pick, pickWeighted, randInt } from "../random";
import { randomPurchaseProps } from "../purchase";
import { Session } from "./session";
import { releaseAt } from "./story";
import type { Scenario } from "./types";

const PHONES = [
  { $lib: "posthog-ios", $os: "iOS", $os_version: "26.1", $os_name: "iOS", $device_model: "iPhone18,1", $device_name: "iPhone", $device_manufacturer: "Apple", $screen_width: 402, $screen_height: 874 },
  { $lib: "posthog-android", $os: "Android", $os_version: "16", $os_name: "Android", $device_model: "Pixel 10", $device_name: "frankel", $device_manufacturer: "Google", $screen_width: 412, $screen_height: 915 },
  { $lib: "posthog-react-native", $os: "Android", $os_version: "15", $os_name: "Android", $device_model: "SM-S931B", $device_name: "Galaxy S25", $device_manufacturer: "Samsung", $screen_width: 360, $screen_height: 780 },
];

export const mobile: Scenario = {
  id: "mobile",
  label: "Mobile app",
  emoji: "📱",
  description: "People install the shop's iOS and Android apps, open them, and move between screens.",
  sends: [
    "App installed, opened, updated and backgrounded events",
    "Screen views, notification opens and in-app purchases",
    "App versions, device models and network types",
  ],
  destinations: [{ label: "Activity", path: "/activity/explore" }, { label: "Web analytics", path: "/web" }],
  options: [
    { id: "installPct", type: "number", label: "New installs", help: "The rest already had the app.", min: 0, max: 100, unit: "%", presets: [10, 30, 100], default: 30 },
  ],
  defaultUsers: 40,
  maxUsers: 300,
  daily: { users: 40 },
  returning: { from: "regulars", pct: 50 },
  build(ctx) {
    // The app gets a new version with every other release, and people update slowly.
    const latest = 4 + Math.floor(releaseAt(ctx.now).number / 2);
    const events = ctx.users.flatMap((user, index) => {
      const minor = pickWeighted([[latest, 6], [latest - 1, 3], [latest - 2, 1]] as const);
      const version = `3.${minor}.0`;
      const app = {
        ...pick(PHONES), $device_type: "Mobile", $app_name: "Hedgehog Shop", $app_namespace: "test.pasture.shop", $app_version: version,
        $app_build: version.replaceAll(".", ""), $network_wifi: chance(60), $network_cellular: chance(60),
      };
      const session = new Session(ctx, user, { index, common: app });
      if (!user.returning && chance(Number(ctx.options.installPct))) session.add("Application Installed", { version });
      else if (chance(20)) session.add("Application Updated", { previous_version: `3.${minor - 1}.0`, version });
      session.add("Application Opened", { from_background: chance(40), version });
      if (chance(20)) session.add("pasture_notification_opened", { campaign: pick(["restock", "winter_sale"]) });

      const screens = ["Home", ...Array.from({ length: randInt(1, 5) }, () => pick(["Search", "Product", "Cart", "Profile"]))];
      for (const screen of screens) session.add("$screen", { $screen_name: screen });
      if (chance(18)) {
        session.add("$screen", { $screen_name: "Checkout" });
        session.add("pasture_purchase", randomPurchaseProps());
      }
      session.add("Application Backgrounded");
      return session.build();
    });
    return { events };
  },
};
