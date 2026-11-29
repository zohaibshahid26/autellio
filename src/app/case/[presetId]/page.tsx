import { notFound } from "next/navigation";
import { CaseWorkspace } from "@/components/case/CaseWorkspace";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { findPreset, loadPresets, snapshotDate } from "@/lib/data/snapshots";
import { vehicleLabel } from "@/lib/defectMath/types";
import { COMPONENT_GROUP_NAMES } from "@/lib/ingest/components";
import { loadReplay } from "@/lib/replay/store";
import { storyFor } from "@/lib/data/stories";

// Cache Components: prerender the shipped presets; unknown ids get notFound().
export function generateStaticParams() {
  return loadPresets().map((p) => ({ presetId: p.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ presetId: string }> }) {
  const { presetId } = await params;
  const p = findPreset(presetId);
  return { title: p ? `${vehicleLabel(p.vehicle)}, ${COMPONENT_GROUP_NAMES[p.focusComponent].toLowerCase()} — Autellio.ai` : "Case not found — Autellio.ai" };
}

export default async function CasePage({ params }: { params: Promise<{ presetId: string }> }) {
  const { presetId } = await params;
  const preset = findPreset(presetId);
  if (!preset) notFound();
  const replay = loadReplay(preset.id);
  const date = snapshotDate(preset.vehicle);
  return (
    <>
      <SiteHeader />
      <CaseWorkspace
        presetId={preset.id}
        vehicle={vehicleLabel(preset.vehicle)}
        group={COMPONENT_GROUP_NAMES[preset.focusComponent]}
        question={storyFor(preset.story)}
        dataSnapshotDate={date}
        recordedAt={replay.ok ? replay.replay.recordedAt : null}
        recordedCostUsd={replay.ok ? replay.replay.recordedCostUsd : null}
      />
      <SiteFooter dataSnapshotDate={date} />
    </>
  );
}
