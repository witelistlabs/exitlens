import { Suspense } from "react";
import { DiscoverView } from "@/components/DiscoverView";

export default function Page() {
  return (
    <Suspense>
      <DiscoverView />
    </Suspense>
  );
}
