"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { usePosthog } from "@/contexts/PosthogContext";
import { productForPath, productStyle } from "@/lib/productColors";
import { TRY_PAGES } from "@/lib/tryPages";

interface NavItem {
  href: string;
  label: string;
}

const TRY_ITEMS: NavItem[] = TRY_PAGES.map(({ href, emoji, label }) => ({ href, label: `${emoji} ${label}` }));

function linkColor(active: boolean): string {
  return active ? "text-foreground" : "text-muted hover:text-foreground";
}

function NavLink({ item, onClick }: { item: NavItem; onClick?: () => void }) {
  const pathname = usePathname();
  const isPage = pathname === item.href;
  const active = isPage || pathname.startsWith(`${item.href}/`);
  const product = productForPath(item.href);
  const color = product ? (active ? "text-product" : "text-muted hover:text-product") : linkColor(active);
  return (
    <Link href={item.href} onClick={onClick} aria-current={isPage ? "page" : active ? "true" : undefined} style={productStyle(product)} className={`${color} whitespace-nowrap transition-colors`}>
      {item.label}
    </Link>
  );
}

function NavGroup({ label, items }: { label: string; items: NavItem[] }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const active = items.some((item) => pathname === item.href);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={`${linkColor(active || open)} whitespace-nowrap transition-colors cursor-pointer`}>
        {label} <span aria-hidden className="text-xs">▾</span>
      </button>
      {open && (
        <div className="absolute left-0 top-full mt-3 z-50 flex flex-col gap-3 bg-card border border-border rounded-lg p-4 shadow-lg">
          {items.map((item) => <NavLink key={item.href} item={item} onClick={() => setOpen(false)} />)}
        </div>
      )}
    </div>
  );
}

export default function Navbar() {
  const { user, isAuthenticated, logout } = useAuth();
  const { isRecording } = usePosthog();

  return (
    <nav className="bg-card border-b border-border px-6 py-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <Link href="/dashboard" className="flex items-center gap-2 text-lg font-bold text-primary hover:text-primary-hover transition-colors">
          <span className="text-2xl">🦔</span>
          <span className="whitespace-nowrap">PostHog Pasture</span>
        </Link>
        {isAuthenticated && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
            <NavLink item={{ href: "/dashboard", label: "Home" }} />
            <NavLink item={{ href: "/tours", label: "Tours" }} />
            <NavGroup label="Try it yourself" items={TRY_ITEMS} />
            <NavLink item={{ href: "/event-log", label: "Event log" }} />
            <NavLink item={{ href: "/config", label: "Config" }} />
          </div>
        )}
      </div>
      <div className="flex items-center gap-4">
        {isRecording && (
          <div className="flex items-center gap-1.5 text-xs text-error font-medium" title="Session recording is active">
            <span className="w-2 h-2 bg-error rounded-full animate-pulse" />
            REC
          </div>
        )}
        {isAuthenticated && (
          <>
            <span className="text-sm text-muted">{user?.isGuest ? "Guest" : user?.name}</span>
            <button onClick={logout} className="text-sm text-error hover:text-error-hover transition-colors">
              Logout
            </button>
          </>
        )}
      </div>
    </nav>
  );
}
