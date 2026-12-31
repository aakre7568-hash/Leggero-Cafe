"use client";

import { useState } from "react";
import { Armchair, Database } from "lucide-react";
import { getModuleById } from "@/lib/tables";
import { translateModule, useLanguage } from "@/lib/i18n";
import { FloorView } from "@/components/FloorView";
import { DataTableManager } from "@/components/DataTableManager";
import { TablesReservationsWorkspace } from "@/components/TablesReservationsWorkspace";

export default function TablesPage() {
  const mod = getModuleById("tables");
  const { lang, t } = useLanguage();
  const [view, setView] = useState<"floor" | "reservations" | "sessions" | "history" | "tables">("floor");

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">
            {translateModule(lang, mod.id, "title", mod.title)}
          </h1>
          <p className="mt-1 text-sm text-[var(--foreground-muted)]">
            {translateModule(lang, mod.id, "description", mod.description)}
          </p>
        </div>

        <div className="inline-flex w-fit rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 shadow-sm">
          <button
            type="button"
            onClick={() => setView("floor")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
              view === "floor"
              ? "bg-[var(--accent)] text-white"
              : "text-[var(--foreground)] hover:bg-[var(--surface-muted)]"
            }`}
          >
            <Armchair className="h-3.5 w-3.5" />
            {t("floor.view")}
          </button>
          <button
            type="button"
            onClick={() => setView("tables")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
              view === "tables"
              ? "bg-[var(--accent)] text-white"
              : "text-[var(--foreground)] hover:bg-[var(--surface-muted)]"
            }`}
          >
            <Database className="h-3.5 w-3.5" />
            {t("common.manageTables")} ({mod.tables.length})
          </button>
          <button
            type="button"
            onClick={() => setView("reservations")}
            className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${view === "reservations" ? "bg-[var(--accent)] text-white" : "text-[var(--foreground)] hover:bg-[var(--surface-muted)]"}`}
          >
            Reservations
          </button>
          <button
            type="button"
            onClick={() => setView("sessions")}
            className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${view === "sessions" ? "bg-[var(--accent)] text-white" : "text-[var(--foreground)] hover:bg-[var(--surface-muted)]"}`}
          >
            Sessions
          </button>
          <button
            type="button"
            onClick={() => setView("history")}
            className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${view === "history" ? "bg-[var(--accent)] text-white" : "text-[var(--foreground)] hover:bg-[var(--surface-muted)]"}`}
          >
            Status History
          </button>
        </div>
      </div>

      {view === "floor" && <FloorView />}
      {(view === "reservations" || view === "sessions" || view === "history") && (
        <TablesReservationsWorkspace initialTab={view} />
      )}
      {view === "tables" && <DataTableManager tables={mod.tables} />}
    </div>
  );
}
