"use client";

import { getModuleById } from "@/lib/tables";
import { translateModule, useLanguage } from "@/lib/i18n";
import { DataTableManager } from "./DataTableManager";

export function ModulePageClient({ moduleId }: { moduleId: string }) {
  const mod = getModuleById(moduleId);
  const { lang } = useLanguage();

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">
          {translateModule(lang, mod.id, "title", mod.title)}
        </h1>
        <p className="mt-1 text-sm text-[#6c5848]">
          {translateModule(lang, mod.id, "description", mod.description)}
        </p>
      </div>

      <DataTableManager tables={mod.tables} />
    </div>
  );
}
