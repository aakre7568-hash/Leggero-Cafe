import { StockAccountingWorkspace } from "@/components/StockAccountingWorkspace";

export default function StockPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">Stock Accounting</h1>
        <p className="mt-1 text-sm text-[var(--sidebar-muted)]">
          Stock items, movements, weighted-average cost and inventory valuation.
        </p>
      </div>
      <StockAccountingWorkspace />
    </div>
  );
}
