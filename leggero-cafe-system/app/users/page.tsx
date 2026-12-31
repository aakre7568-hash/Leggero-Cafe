"use client";

import { useState } from "react";
import { Users, Database } from "lucide-react";
import { getModuleById } from "@/lib/tables";
import { translateModule, useLanguage } from "@/lib/i18n";
import { UsersWorkspace } from "@/components/UsersWorkspace";
import { DataTableManager } from "@/components/DataTableManager";

export default function UsersPage() {
  const mod = getModuleById("users");
  const { lang, t } = useLanguage();
  const [view, setView] = useState<"overview" | "tables">("overview");

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">
            {translateModule(lang, mod.id, "title", mod.title)}
          </h1>
          <p className="mt-1 text-sm text-[#6c5848]">
            {translateModule(lang, mod.id, "description", mod.description)}
          </p>
        </div>

        <div className="inline-flex w-fit rounded-xl border border-[var(--border)] bg-white p-1 shadow-sm">
          <button
            type="button"
            onClick={() => setView("overview")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              view === "overview"
                ? "bg-[var(--accent)] text-white"
                : "text-[#4a372a] hover:bg-[var(--accent-soft)]"
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            {translateModule(lang, mod.id, "shortTitle", mod.shortTitle)}
          </button>
          <button
            type="button"
            onClick={() => setView("tables")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              view === "tables"
                ? "bg-[var(--accent)] text-white"
                : "text-[#4a372a] hover:bg-[var(--accent-soft)]"
            }`}
          >
            <Database className="h-3.5 w-3.5" />
            {t("common.manageTables")} ({mod.tables.length})
          </button>
        </div>
      </div>

      {view === "overview" ? (
        <UsersWorkspace onOpenTables={() => setView("tables")} />
      ) : (
        <DataTableManager tables={mod.tables} />
      )}
    </div>
  );
}
