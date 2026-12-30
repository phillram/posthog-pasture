"use client";

import { usePosthog } from "@/contexts/PosthogContext";
import { randomPurchaseProps } from "@/lib/purchase";

interface QuickEvent {
  label: string;
  event: string;
  /** Built on every click, so a purchase differs each time. */
  props: () => Record<string, unknown>;
}

const QUICK_EVENTS: QuickEvent[] = [
  { label: "Pageview", event: "$pageview", props: () => ({ $current_url: window.location.href }) },
  { label: "Button clicked", event: "pasture_button_clicked", props: () => ({ button_name: "cta", page: "events" }) },
  { label: "Feature used", event: "pasture_feature_used", props: () => ({ feature: "analytics", duration_ms: 1234 }) },
  { label: "Search", event: "pasture_search", props: () => ({ query: "hedgehog care", results_count: 42 }) },
  { label: "Sign-up started", event: "pasture_signup_started", props: () => ({ source: "landing_page", variant: "A" }) },
  { label: "Form submitted", event: "pasture_form_submitted", props: () => ({ form_name: "contact", fields_count: 5 }) },
  { label: "Purchase", event: "pasture_purchase", props: randomPurchaseProps },
];

export default function QuickEvents({ showToast }: { showToast: (message: string) => void }) {
  const { captureEvent, isInitialized } = usePosthog();
  return (
    <div className="bg-card border border-border rounded-xl p-6 mb-6">
      <h3 className="text-base font-semibold text-foreground">Quick events</h3>
      <p className="text-muted text-xs mt-1 mb-4">One click sends the event as you. Hover over a button to see the event&apos;s name.</p>
      <div className="flex flex-wrap gap-2">
        {QUICK_EVENTS.map(({ label, event, props }) => (
          <button
            key={event}
            title={event}
            disabled={!isInitialized}
            onClick={() => {
              captureEvent(event, props());
              showToast(`"${event}" sent`);
            }}
            className="py-2.5 px-4 bg-product/15 hover:bg-product/25 text-product font-medium rounded-lg transition-colors text-sm disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
