import { Suspense } from "react";
import Shop from "@/components/Shop";

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense>
      <Shop />
      {children}
    </Suspense>
  );
}
