import type { ReactNode } from "react";
import Link from "next/link";
import { productForPath, productStyle } from "@/lib/productColors";

interface ProductCardProps {
  href: string;
  emoji: string;
  label: string;
  description: string;
  /** Heading level that fits the page around the card. */
  heading?: "h2" | "h3";
  children?: ReactNode;
}

/** A link to a tour or page, in its product's color. */
export default function ProductCard({ href, emoji, label, description, heading: Heading = "h3", children }: ProductCardProps) {
  return (
    <Link href={href} style={productStyle(productForPath(href))} className="bg-card hover:bg-card-hover border border-product/30 border-l-4 border-l-product rounded-xl p-5 transition-colors block">
      <Heading className="text-product font-semibold">{emoji} {label}</Heading>
      <p className="text-muted text-sm mt-1">{description}</p>
      {children}
    </Link>
  );
}
