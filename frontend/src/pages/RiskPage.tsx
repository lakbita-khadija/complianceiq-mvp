import { Network } from "lucide-react";

import { PlaceholderPage } from "@/components/layout";

export function RiskPage() {
  return (
    <PlaceholderPage
      title="Risk & Attack Paths"
      description="How individual findings chain together into exploitable attack paths."
      icon={<Network className="size-6" aria-hidden="true" />}
    />
  );
}
