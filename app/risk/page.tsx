import { Suspense } from "react";
import { RiskView } from "@/components/RiskView";

export default function Page() {
  return (
    <Suspense>
      <RiskView />
    </Suspense>
  );
}
