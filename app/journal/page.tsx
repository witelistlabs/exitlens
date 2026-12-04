import { Suspense } from "react";
import { JournalView } from "@/components/JournalView";

export default function Page() {
  return (
    <Suspense>
      <JournalView />
    </Suspense>
  );
}
