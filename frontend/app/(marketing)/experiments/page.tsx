import type { Metadata } from "next";
import { ExperimentLibraryClient } from "@/components/experiments/ExperimentLibraryClient";

export const metadata: Metadata = {
  title: "OS Experiment Library",
};

export default function ExperimentsPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <ExperimentLibraryClient />
    </div>
  );
}
