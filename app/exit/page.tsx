import { Suspense } from "react";
import { ExitView } from "@/components/ExitView";

export default function Page() {
  return (
    <Suspense>
      <ExitView />
    </Suspense>
  );
}
