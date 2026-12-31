"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Boxes, PackagePlus, Scale, TrendingDown, TrendingUp } from "lucide-react";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/currency";

type Row = Record<string, unknown>;

const MOVEMENT_TYPES = [
  "opening", "purchase_in", "sale_out", "waste_out", "adjustment_in",
  "adjustment_out", "transfer_in", "transfer_out", "return_in",
] as const;

export function StockAccountingWorkspace() {
  const [items, setItems] = useState<Row[]>([]);
  const [movements, setMovements] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [itemName, setItemName] = useState("");
  const [sku, setSku] = useState("");
  const [unit, setUnit] = useState("piece");
  const [category, setCategory] = useState("");
  const [openingQty, setOpeningQty] = useState("0");
  const [openingCost, setOpeningCost] = useState("0");
  const [movementItemId, setMovementItemId] = useState("");
  const [movementType, setMovementType] = useState<(typeof MOVEMENT_TYPES)[number]>("purchase_in");
  const [movementQty, setMovementQty] = useState("");
  const [movementCost, setMovementCost] = useState("");
  const [movementNotes, setMovementNotes] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [itemRes, movementRes] = await Promise.all([
        api.list("stock_items", { limit: 500, orderBy: "name", order: "asc" }),
        api.list("stock_movements", { limit: 500, orderBy: "created_at", order: "desc" }),
      ]);
      setItems(itemRes.data || []);
      setMovements(movementRes.data || []);
      setMovementItemId((current) => {
        if (current) return current;
        const first = (itemRes.data || [])[0];
        return first ? String(first.id) : "";
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load stock");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const totals = useMemo(() => {
    const quantity = items.reduce((sum, item) => sum + (Number(item.quantity_on_hand) || 0), 0);
    const value = items.reduce(
      (sum, item) => sum + (Number(item.quantity_on_hand) || 0) * (Number(item.average_unit_cost) || 0),
      0
    );
    return { quantity, value };
  }, [items]);

  async function addItem(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setSaved("");
    if (!itemName.trim() || !sku.trim()) {
      setError("Item name and SKU are required.");
      return;
    }
    try {
      const created = await api.create("stock_items", {
        sku: sku.trim(),
        name: itemName.trim(),
        category: category.trim() || null,
        unit: unit.trim() || "piece",
        quantity_on_hand: 0,
        average_unit_cost: 0,
        reorder_level: 0,
        is_active: true,
      });
      const quantity = Number(openingQty) || 0;
      const cost = Number(openingCost) || 0;
      if (quantity > 0) {
        await api.create("stock_movements", {
          movement_number: `OP-${Date.now()}`,
          stock_item_id: created.data.id,
          movement_type: "opening",
          quantity,
          unit_cost: cost,
          notes: "Opening stock",
        });
      }
      setItemName("");
      setSku("");
      setCategory("");
      setOpeningQty("0");
      setOpeningCost("0");
      setSaved("Stock item saved.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add stock item");
    }
  }

  async function addMovement(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setSaved("");
    const quantity = Number(movementQty);
    if (!movementItemId || !Number.isFinite(quantity) || quantity <= 0) {
      setError("Select an item and enter a quantity greater than zero.");
      return;
    }
    try {
      await api.create("stock_movements", {
        movement_number: `SM-${Date.now()}`,
        stock_item_id: movementItemId,
        movement_type: movementType,
        quantity,
        unit_cost: movementCost === "" ? null : Number(movementCost),
        notes: movementNotes.trim() || null,
      });
      setMovementQty("");
      setMovementCost("");
      setMovementNotes("");
      setSaved("Stock movement saved.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save stock movement");
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-[var(--sidebar-muted)]"><Boxes className="h-4 w-4" /> Items</div>
          <div className="mt-2 text-2xl font-black text-[var(--foreground)]">{items.length}</div>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-[var(--sidebar-muted)]"><Scale className="h-4 w-4" /> Quantity on hand</div>
          <div className="mt-2 text-2xl font-black text-[var(--foreground)]">{totals.quantity.toLocaleString()}</div>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-[var(--sidebar-muted)]"><TrendingUp className="h-4 w-4" /> Stock value</div>
          <div className="mt-2 text-2xl font-black text-[var(--accent)]">{formatMoney(totals.value)}</div>
        </div>
      </div>

      {error && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{error}</div>}
      {saved && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">{saved}</div>}

      <div className="grid gap-5 lg:grid-cols-2">
        <form onSubmit={addItem} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <h2 className="flex items-center gap-2 text-base font-bold text-[var(--foreground)]"><PackagePlus className="h-4 w-4" /> Add stock item</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <input required value={itemName} onChange={(e) => setItemName(e.target.value)} placeholder="Item name" className="rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm" />
            <input required value={sku} onChange={(e) => setSku(e.target.value)} placeholder="SKU" className="rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm" />
            <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Category" className="rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm" />
            <input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="Unit" className="rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm" />
            <input type="number" min="0" step="0.001" value={openingQty} onChange={(e) => setOpeningQty(e.target.value)} placeholder="Opening quantity" className="rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm" />
            <input type="number" min="0" step="0.0001" value={openingCost} onChange={(e) => setOpeningCost(e.target.value)} placeholder="Opening unit cost IQD" className="rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm" />
          </div>
          <button type="submit" className="rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white">Save item</button>
        </form>

        <form onSubmit={addMovement} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <h2 className="flex items-center gap-2 text-base font-bold text-[var(--foreground)]"><TrendingDown className="h-4 w-4" /> Record stock movement</h2>
          <select value={movementItemId} onChange={(e) => setMovementItemId(e.target.value)} className="w-full rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm">
            <option value="">Select item</option>
            {items.map((item) => <option key={String(item.id)} value={String(item.id)}>{String(item.name)} ({String(item.sku)})</option>)}
          </select>
          <div className="grid gap-3 sm:grid-cols-3">
            <select value={movementType} onChange={(e) => setMovementType(e.target.value as (typeof MOVEMENT_TYPES)[number])} className="rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm">
              {MOVEMENT_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
            <input required type="number" min="0.001" step="0.001" value={movementQty} onChange={(e) => setMovementQty(e.target.value)} placeholder="Quantity" className="rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm" />
            <input type="number" min="0" step="0.0001" value={movementCost} onChange={(e) => setMovementCost(e.target.value)} placeholder="Unit cost (incoming)" className="rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm" />
          </div>
          <input value={movementNotes} onChange={(e) => setMovementNotes(e.target.value)} placeholder="Reference / notes" className="w-full rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm" />
          <button type="submit" className="rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white">Save movement</button>
        </form>
      </div>

      <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[var(--surface-muted)] text-[11px] uppercase text-[var(--sidebar-muted)]">
              <tr><th className="px-4 py-3 text-start">Item</th><th className="px-4 py-3 text-start">SKU</th><th className="px-4 py-3 text-end">On hand</th><th className="px-4 py-3 text-end">Avg cost</th><th className="px-4 py-3 text-end">Value</th></tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {loading ? <tr><td colSpan={5} className="px-4 py-8 text-center text-xs">Loading...</td></tr> : items.map((item) => {
                const quantity = Number(item.quantity_on_hand) || 0;
                const cost = Number(item.average_unit_cost) || 0;
                return <tr key={String(item.id)}><td className="px-4 py-3 font-bold">{String(item.name)}</td><td className="px-4 py-3">{String(item.sku)}</td><td className="px-4 py-3 text-end">{quantity.toLocaleString()} {String(item.unit)}</td><td className="px-4 py-3 text-end">{formatMoney(cost)}</td><td className="px-4 py-3 text-end font-bold">{formatMoney(quantity * cost)}</td></tr>;
              })}
            </tbody>
          </table>
        </div>
      </section>

      {movements.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <h2 className="mb-3 text-base font-bold text-[var(--foreground)]">Recent movements</h2>
          <div className="space-y-2">
            {movements.slice(0, 12).map((movement) => (
              <div key={String(movement.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] px-3 py-2 text-xs">
                <span className="font-mono">{String(movement.movement_number)}</span>
                <span className="font-bold">{String(movement.movement_type)}</span>
                <span>{String(movement.quantity)} @ {formatMoney(movement.unit_cost)}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
