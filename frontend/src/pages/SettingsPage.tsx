import { Settings as SettingsIcon } from "lucide-react";

import { PlaceholderPage } from "@/components/layout";

export function SettingsPage() {
  return (
    <PlaceholderPage
      title="Settings"
      description="Account, API keys, organization and role management."
      icon={<SettingsIcon className="size-6" aria-hidden="true" />}
    />
  );
}
