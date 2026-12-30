"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import posthog from "posthog-js";
import { usePosthog } from "@/contexts/PosthogContext";
import { playReplay } from "@/lib/playReplay";
import { findReplayScript } from "@/lib/replayScripts";
import { SHOP_PRODUCTS, findProduct } from "@/lib/shopCatalog";

const FAQ = [
  { q: "When will my order arrive?", a: "Most orders arrive within three days." },
  { q: "Can I return something?", a: "Yes, within 30 days of delivery." },
  { q: "Do you ship abroad?", a: "We ship anywhere a hedgehog could walk to." },
];

const REVIEWS = [
  { name: "Bramble", text: "Bought one for my burrow and one for the neighbor's." },
  { name: "Quillan", text: "Arrived in two days. No quills were harmed." },
  { name: "Hazel", text: "Smaller than I pictured, but so am I." },
];

const BUTTON = "px-5 py-2.5 rounded-lg bg-cyan hover:bg-cyan-hover text-black font-semibold text-sm transition-colors";
const FIELD = "w-full px-4 py-2.5 bg-input-bg border border-border rounded-lg text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-cyan";

type PlayState = "idle" | "playing" | "done" | "failed";

export default function Shop() {
  const { isInitialized, config, getSessionReplayUrl } = usePosthog();
  const router = useRouter();
  const path = usePathname().replace(/^\/shop\/?/, "");
  // Read once: moving to another page drops ?autoplay from the address.
  const searchParams = useSearchParams();
  const [script] = useState(() => findReplayScript(searchParams.get("autoplay")));

  const [cart, setCart] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [stock, setStock] = useState("");
  const [giftCard, setGiftCard] = useState("");
  const [buyer, setBuyer] = useState({ name: "", email: "" });
  const [ordered, setOrdered] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [feedback, setFeedback] = useState("");
  const [feedbackSent, setFeedbackSent] = useState<"" | "message" | "ticket">("");
  const [playState, setPlayState] = useState<PlayState>("idle");
  const cursorRef = useRef<HTMLDivElement>(null);
  const startedRef = useRef(false);

  // The SDK sends the first pageview itself, but not later in-page moves.
  const firstPath = useRef(path);
  useEffect(() => {
    if (!isInitialized || firstPath.current === path) return;
    firstPath.current = "";
    posthog.capture("$pageview");
  }, [path, isInitialized]);

  const productId = path.startsWith("product/") ? path.slice("product/".length) : null;
  const product = productId ? findProduct(productId) : undefined;

  useEffect(() => {
    if (!productId || !isInitialized) return;
    let stale = false;
    posthog.capture("pasture_product_viewed", { sku: productId, price: findProduct(productId)?.price });
    fetch("/api/shop/stock")
      .then(async (res) => {
        if (!res.ok) throw new Error(`Stock check failed with status ${res.status}`);
        const body = (await res.json()) as { left: number };
        console.info(`[shop] ${productId}: ${body.left} in stock`);
        if (!stale) setStock(`${body.left} in stock`);
      })
      .catch((err: Error) => {
        console.error("[shop]", err.message);
        if (!stale) setStock("Stock unknown");
      });
    return () => {
      stale = true;
    };
  }, [productId, isInitialized]);

  const moveCursor = useCallback((x: number, y: number) => {
    if (cursorRef.current) cursorRef.current.style.transform = `translate(${x}px, ${y}px)`;
  }, []);

  useEffect(() => {
    if (!script || !isInitialized || startedRef.current) return;
    startedRef.current = true;
    // A new visitor each time, so runs don't pile up in one long recording.
    posthog.reset(true);
    posthog.startSessionRecording();
    posthog.register({ pasture_replay_script: script.id });
    setPlayState("playing");
    playReplay(script, moveCursor, () => !startedRef.current)
      .then(() => setPlayState("done"))
      .catch((err: Error) => {
        console.error("[shop] visit stopped:", err.message);
        setPlayState("failed");
      });
  }, [script, isInitialized, moveCursor]);

  const total = cart.reduce((sum, id) => sum + (findProduct(id)?.price ?? 0), 0);

  const addToCart = (id: string) => {
    setCart((items) => [...items, id]);
    posthog.capture("pasture_add_to_cart", { sku: id, price: findProduct(id)?.price, qty: 1 });
  };

  // This bug is deliberate. It gives error tracking a real stack trace and
  // gives replays something to be frustrated by.
  const applyGiftCard = () => {
    const cards: Record<string, { discount: number }> = {};
    console.warn(`[shop] checking gift card ${giftCard || "(empty)"}`);
    const discount = cards[giftCard].discount;
    setGiftCard(String(discount));
  };

  const placeOrder = (event: React.FormEvent) => {
    event.preventDefault();
    if (buyer.email) posthog.identify(buyer.email, { name: buyer.name, email: buyer.email, pasture_simulated: true, pasture_tour: true });
    const price = Math.round(total * 100) / 100;
    posthog.capture("pasture_purchase", { item: cart.join(","), items: cart.length, price, currency: "USD", $revenue: price });
    setOrdered(true);
    setCart([]);
  };

  const sendFeedback = async () => {
    const message = feedback.trim();
    posthog.capture("pasture_form_submitted", { form_name: "shop_help" });
    setFeedback("");
    setFeedbackSent("message");
    if (!message || !posthog.conversations.isAvailable()) return;
    try {
      const ticket = await posthog.conversations.sendMessage(message, { name: buyer.name || undefined, email: buyer.email || undefined }, true);
      if (ticket) setFeedbackSent("ticket");
    } catch (err) {
      console.error("[shop] support ticket failed:", (err as Error).message);
    }
  };

  if (!config.apiKey) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center gap-4 text-center p-6">
        <p className="text-foreground">Connect a PostHog project to open the shop.</p>
        <Link href="/" className={BUTTON}>Set up</Link>
      </main>
    );
  }

  const replayUrl = playState === "done" ? getSessionReplayUrl() : null;
  const found = SHOP_PRODUCTS.filter((p) => p.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="min-h-screen bg-background" data-play-state={playState}>
      <header className="sticky top-0 z-40 border-b border-border bg-card px-6 py-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        <button data-attr="shop-nav-home" onClick={() => router.push("/shop")} className="font-bold text-cyan text-lg">🦔 Hedgehog shop</button>
        <button data-attr="shop-nav-help" onClick={() => router.push("/shop/help")} className="text-muted hover:text-foreground">Help</button>
        <button data-attr="shop-nav-checkout" onClick={() => { setOrdered(false); router.push("/shop/checkout"); posthog.capture("pasture_checkout_started", { cart_value: total }); }} className="text-muted hover:text-foreground">
          Cart ({cart.length})
        </button>
        <Link href="/tours/replays" className="ml-auto text-muted hover:text-foreground">Back to Pasture</Link>
      </header>

      {playState !== "idle" && (
        <div role="status" className="bg-cyan/10 border-b border-cyan/30 px-6 py-2 text-sm text-foreground flex flex-wrap items-center gap-3">
          {playState === "playing" && <span>Playing “{script?.label}”. Leave this tab open and in front.</span>}
          {playState === "failed" && <span>This visit stopped early. The browser console says why.</span>}
          {playState === "done" && <span>Visit finished. The recording takes a minute or two to appear.</span>}
          {replayUrl && <a href={replayUrl} target="_blank" rel="noopener noreferrer" className="text-cyan underline">Watch it in PostHog</a>}
        </div>
      )}

      <main className="max-w-4xl mx-auto p-6 min-h-screen">
        {path === "" && (
          <>
            <h1 className="text-2xl font-bold text-foreground mb-4">Things for hedgehog people</h1>
            <input data-attr="shop-search" aria-label="Search products" placeholder="Search products" value={search} onChange={(e) => setSearch(e.target.value)} className={`${FIELD} mb-6`} />
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {found.map((p) => (
                <button key={p.id} data-attr={`shop-product-${p.id}`} onClick={() => router.push(`/shop/product/${p.id}`)} className="bg-card hover:bg-card-hover border border-border rounded-xl p-5 text-left transition-colors">
                  <span className="text-4xl block mb-3">{p.emoji}</span>
                  <span className="block text-foreground font-medium">{p.name}</span>
                  <span className="block text-muted text-sm">${p.price.toFixed(2)}</span>
                </button>
              ))}
            </div>
            {found.length === 0 && <p className="text-muted">Nothing matches “{search}”.</p>}
          </>
        )}

        {productId && !product && <p className="text-foreground">We don&apos;t sell that one.</p>}
        {product && (
          <article className="space-y-4">
            <div className="text-8xl">{product.emoji}</div>
            <h1 className="text-2xl font-bold text-foreground">{product.name}</h1>
            <p className="text-muted">{product.blurb}</p>
            <p className="text-foreground text-lg">${product.price.toFixed(2)} <span className="text-muted text-sm">{stock}</span></p>
            <button data-attr="shop-add-to-cart" onClick={() => addToCart(product.id)} className={BUTTON}>Add to cart</button>
            {/* Does nothing on purpose, so PostHog records a dead click. */}
            <button data-attr="shop-size-guide" type="button" className="block text-cyan underline text-sm">Size guide</button>
            <h2 className="text-lg font-semibold text-foreground pt-10">What people say</h2>
            {REVIEWS.map((review) => (
              <blockquote key={review.name} className="bg-card border border-border rounded-xl p-5">
                <p className="text-foreground">{review.text}</p>
                <footer className="text-muted text-sm mt-2">{review.name}</footer>
              </blockquote>
            ))}
            <h2 className="text-lg font-semibold text-foreground pt-10">You might also like</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {SHOP_PRODUCTS.filter((p) => p.id !== product.id).slice(0, 3).map((p) => (
                <button key={p.id} data-attr={`shop-related-${p.id}`} onClick={() => router.push(`/shop/product/${p.id}`)} className="bg-card hover:bg-card-hover border border-border rounded-xl p-5 text-left transition-colors">
                  <span className="text-4xl block mb-3">{p.emoji}</span>
                  <span className="block text-foreground font-medium">{p.name}</span>
                </button>
              ))}
            </div>
          </article>
        )}

        {path === "checkout" && (ordered ? (
          <div className="py-12 text-center"><p className="text-5xl mb-4">🎉</p><h1 className="text-xl font-bold text-foreground">Order placed</h1><p className="text-muted">A hedgehog is on its way.</p></div>
        ) : (
          <form onSubmit={placeOrder} className="space-y-4 max-w-md">
            <h1 className="text-2xl font-bold text-foreground">Checkout</h1>
            <p className="text-muted">{cart.length} items, ${total.toFixed(2)}</p>
            <input data-attr="shop-name" aria-label="Name" placeholder="Name" value={buyer.name} onChange={(e) => setBuyer({ ...buyer, name: e.target.value })} className={FIELD} />
            <input data-attr="shop-email" aria-label="Email" placeholder="Email" type="email" value={buyer.email} onChange={(e) => setBuyer({ ...buyer, email: e.target.value })} className={FIELD} />
            <div className="flex gap-2">
              <input data-attr="shop-gift-card" aria-label="Gift card" placeholder="Gift card" value={giftCard} onChange={(e) => setGiftCard(e.target.value)} className={FIELD} />
              <button data-attr="shop-apply-gift-card" type="button" onClick={applyGiftCard} className="px-4 rounded-lg border border-border text-foreground text-sm">Apply</button>
            </div>
            <button data-attr="shop-place-order" type="submit" disabled={cart.length === 0} className={`${BUTTON} disabled:opacity-50`}>Place order</button>
          </form>
        ))}

        {path === "help" && (
          <div className="space-y-4 max-w-xl">
            <h1 className="text-2xl font-bold text-foreground">Help</h1>
            {FAQ.map((item, i) => (
              <div key={item.q} className="bg-card border border-border rounded-xl">
                <button data-attr={`shop-faq-${i}`} aria-expanded={openFaq === i} onClick={() => setOpenFaq(openFaq === i ? null : i)} className="w-full text-left p-4 text-foreground">{item.q}</button>
                {openFaq === i && <p className="px-4 pb-4 text-muted text-sm">{item.a}</p>}
              </div>
            ))}
            <textarea data-attr="shop-feedback" aria-label="Your message" placeholder="Tell us what went wrong" value={feedback} onChange={(e) => setFeedback(e.target.value)} className={FIELD} rows={3} />
            <input data-attr="shop-feedback-email" aria-label="Your email" placeholder="Your email" type="email" value={buyer.email} onChange={(e) => setBuyer({ ...buyer, email: e.target.value })} className={FIELD} />
            <button data-attr="shop-send-feedback" onClick={sendFeedback} className={BUTTON}>Send</button>
            {feedbackSent && <p className="text-success text-sm">{feedbackSent === "ticket" ? "Thanks, we opened a support ticket for you." : "Thanks, we got it."}</p>}
          </div>
        )}
      </main>

      {playState === "playing" && (
        <div ref={cursorRef} aria-hidden="true" className="ph-no-capture fixed left-0 top-0 z-50 w-5 h-5 -ml-2.5 -mt-2.5 rounded-full bg-cyan/70 border-2 border-white pointer-events-none" />
      )}
    </div>
  );
}
