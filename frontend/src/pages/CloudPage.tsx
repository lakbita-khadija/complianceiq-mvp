import { Cloud } from "lucide-react";

import { PlaceholderPage } from "@/components/layout";

export function CloudPage() {
  return (
    <PlaceholderPage
      title="Cloud"
      description="The resource inventory collected across your connected cloud accounts."
      icon={<Cloud className="size-6" aria-hidden="true" />}
    />
  );
}
