import { FileBarChart2 } from "lucide-react";

import { PlaceholderPage } from "@/components/layout";

export function ReportsPage() {
  return (
    <PlaceholderPage
      title="Reports & History"
      description="Scan history and exportable compliance reports."
      icon={<FileBarChart2 className="size-6" aria-hidden="true" />}
    />
  );
}
