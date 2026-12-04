import { Suspense } from "react";
import { PlanView } from "@/components/PlanView";

export default function Page() {
  return (
    <Suspense>
      <PlanView />
    </Suspense>
  );
}
