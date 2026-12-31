"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import {
  Plus,
  RefreshCw,
  Search,
  Pencil,
  Trash2,
  X,
  AlertCircle,
  CheckCircle2,
  Download,
  Printer,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  Copy,
  Upload,
} from "lucide-react";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/currency";
import { pushNotification } from "@/lib/notifications";
import { translateTableLabel, useLanguage } from "@/lib/i18n";
import { FIELD_RELATIONS, formatRelationLabel, slugify } from "@/lib/relations";
import { compressImageToAvifDataUrl } from "@/lib/image";
import type { FieldDef, TableDef } from "@/lib/tables";
import { ProfessionalLoadingScreen } from "@/components/ProfessionalLoadingScreen";
import { lockPageScroll } from "@/lib/scrollLock";

type Row = Record<string, unknown>;
type RelationOption = { value: string; label: string };

const HIDDEN_AUTO_COLUMNS = new Set(["password_hash", "pin_code_hash"]);
const CAFE_LOGO_URL =
  "https://talabat.dhmedia.io/image/talabat/restaurants/2639191957098386148.jpg?width=180";

type PrintReport = {
  tableLabel: string;
  columns: string[];
  rows: Row[];
  generatedAt: string;
  search: string;
  offline: boolean;
};

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value
  );
}

function getRowKey(row: Row, primaryKey: string | string[], fallbackIdx: number): string {
  if (Array.isArray(primaryKey)) {
    return primaryKey.map((k) => String(row[k] ?? "")).join("::") || String(fallbackIdx);
  }
  return String(row[primaryKey] ?? fallbackIdx);
}

function statusPillClass(val: string): string {
  const s = val.toLowerCase();
  if (
    ["active", "paid", "completed", "ready", "served", "present", "available", "approved", "received", "open", "confirmed"].includes(s)
  ) {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (
    ["pending", "preparing", "reserved", "partial", "partially_received", "in_transit", "late", "scheduled", "draft", "cleaning", "warning"].includes(s)
  ) {
    return "bg-amber-50 text-amber-700 border-amber-200";
  }
  if (
    ["cancelled", "voided", "refunded", "failed", "rejected", "absent", "terminated", "inactive", "overdue", "error", "no_show"].includes(s)
  ) {
    return "bg-rose-50 text-rose-700 border-rose-200";
  }
  return "bg-[#f3ede3] text-[#4a372a] border-[#e5dccf]";
}

function buildInitialForm(table: TableDef, row: Row | null): Record<string, string | boolean> {
  const values: Record<string, string | boolean> = {};
  for (const field of table.fields) {
    if (HIDDEN_AUTO_COLUMNS.has(field.name)) {
      values[field.name] = "";
      continue;
    }
    if (row && field.name in row && row[field.name] !== null && row[field.name] !== undefined) {
      if (field.type === "boolean") {
        values[field.name] = Boolean(row[field.name]);
      } else if (field.type === "json" && typeof row[field.name] === "object") {
        values[field.name] = JSON.stringify(row[field.name], null, 2);
      } else if (field.type === "date") {
        values[field.name] = String(row[field.name]).slice(0, 10);
      } else if (field.type === "datetime") {
        const d = new Date(String(row[field.name]));
        values[field.name] = Number.isNaN(d.getTime())
          ? String(row[field.name])
          : d.toISOString().slice(0, 16);
      } else {
        values[field.name] = String(row[field.name]);
      }
    } else if (field.type === "boolean") {
      values[field.name] = Boolean(field.defaultValue ?? false);
    } else {
      values[field.name] =
        field.defaultValue !== undefined ? String(field.defaultValue) : "";
    }
  }
  return values;
}

function parseFormPayload(
  fields: FieldDef[],
  formValues: Record<string, string | boolean>
): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const field of fields) {
    const raw = formValues[field.name];
    if (field.type === "boolean") {
      payload[field.name] = Boolean(raw);
      continue;
    }
    const str = String(raw ?? "").trim();
    if (str === "") continue;
    if (field.type === "number") {
      const num = Number(str);
      if (Number.isNaN(num)) throw new Error(`"${field.label}" must be a valid number.`);
      payload[field.name] = num;
    } else if (field.type === "json") {
      try {
        payload[field.name] = JSON.parse(str);
      } catch {
        throw new Error(`"${field.label}" must be a valid value.`);
      }
    } else if (field.type === "datetime") {
      const d = new Date(str);
      payload[field.name] = Number.isNaN(d.getTime()) ? str : d.toISOString();
    } else {
      payload[field.name] = str;
    }
  }
  return payload;
}

function exportCsv(filename: string, columns: string[], rows: Row[]) {
  const escape = (val: unknown) => {
    const str =
      val === null || val === undefined
        ? ""
        : typeof val === "object"
        ? JSON.stringify(val)
        : String(val);
    return `"${str.replace(/"/g, '""')}"`;
  };
  const header = columns.map(escape).join(",");
  const lines = rows.map((r) => columns.map((c) => escape(r[c])).join(","));
  const csv = [header, ...lines].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${filename}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export function DataTableManager({ tables }: { tables: TableDef[] }) {
  const { lang, t } = useLanguage();
  const [activeTableName, setActiveTableName] = useState(tables[0]?.name ?? "");
  const activeTable = useMemo(
    () => tables.find((t) => t.name === activeTableName) ?? tables[0],
    [tables, activeTableName]
  );

  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [isOfflineData, setIsOfflineData] = useState(false);
  const [page, setPage] = useState<number>(0);
  const [pageSize, setPageSize] = useState<number>(25);
  const [sortCol, setSortCol] = useState<string>("");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [printingReport, setPrintingReport] = useState(false);
  const [printReport, setPrintReport] = useState<PrintReport | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [toast, setToast] = useState<{ type: "success" | "error"; message: string } | null>(
    null
  );

  const [relations, setRelations] = useState<Record<string, RelationOption[]>>({});
  const [relationErrors, setRelationErrors] = useState<Record<string, string>>({});
  const [loadingRelations, setLoadingRelations] = useState(false);

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<Row | null>(null);
  const [formValues, setFormValues] = useState<Record<string, string | boolean>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Delete confirmation state
  const [deletingRow, setDeletingRow] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState(false);

  const showToast = useCallback((type: "success" | "error", message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 3200);
  }, []);

  function switchTable(name: string) {
    if (name === activeTableName) return;
    setSearch("");
    setPage(0);
    setSortCol("");
    setLoading(true);
    setError(null);
    setActiveTableName(name);
  }

  useEffect(() => {
    if (!activeTable) return;
    let active = true;
    const params: Record<string, string | number> = {
      limit: pageSize,
      offset: page * pageSize,
    };
    if (sortCol) {
      params.orderBy = sortCol;
      params.order = sortDir;
    }

    api
      .list(activeTable.name, params)
      .then((res) => {
        if (!active) return;
        const loadedRows = res.data || [];
        setRows(
          activeTable.name === "sales"
            ? loadedRows.filter((row) => {
                const status = String(row.status ?? "").toLowerCase();
                const paymentStatus = String(row.payment_status ?? "").toLowerCase();
                const saleNumber = String(row.sale_number ?? "").toUpperCase();
                if (status === "voided") return false;
                if (paymentStatus === "refunded" && !saleNumber.startsWith("REFUND-")) return false;
                return true;
              })
            : loadedRows
        );
        setTotal(res.meta?.total ?? res.data?.length ?? 0);
        setIsOfflineData(Boolean(res.offline));
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load records");
        setRows([]);
        setTotal(0);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [activeTable, page, pageSize, sortCol, sortDir, refreshTick]);

  // Preload foreign-key dropdown options when opening modal
  useEffect(() => {
    if (!modalOpen || !activeTable) return;
    let active = true;
    const fkFields = activeTable.fields.filter((f) => f.name in FIELD_RELATIONS);
    if (fkFields.length === 0) return;

    Promise.all(
      fkFields.map(async (field) => {
        const rel = FIELD_RELATIONS[field.name];
        const valueKey = rel.valueKey || "id";
        try {
          const res = await api.listAll(rel.table);
          const options: RelationOption[] = (res.data || []).map((r) => ({
            value: String(r[valueKey] ?? ""),
            label: formatRelationLabel(r, rel.labelKeys),
          }));
          return { fieldName: field.name, options, error: null };
        } catch (err) {
          return {
            fieldName: field.name,
            options: [] as RelationOption[],
            error: err instanceof Error ? err.message : "Could not load related records",
          };
        }
      })
    ).then((entries) => {
      if (!active) return;
      const next: Record<string, RelationOption[]> = {};
      const errors: Record<string, string> = {};
      for (const entry of entries) {
        next[entry.fieldName] = entry.options;
        if (entry.error) errors[entry.fieldName] = entry.error;
      }
      setRelations(next);
      setRelationErrors(errors);
    }).finally(() => {
      if (active) setLoadingRelations(false);
    });

    return () => {
      active = false;
    };
  }, [modalOpen, activeTable]);

  useEffect(() => {
    if (!modalOpen && !deletingRow) return;
    return lockPageScroll();
  }, [modalOpen, deletingRow]);

  const columns = useMemo(() => {
    if (rows.length > 0) {
      return Object.keys(rows[0]).filter((c) => !HIDDEN_AUTO_COLUMNS.has(c));
    }
    return ["id", ...activeTable.fields.map((f) => f.name)].slice(0, 7);
  }, [rows, activeTable]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) =>
      Object.values(row).some((v) => String(v ?? "").toLowerCase().includes(q))
    );
  }, [rows, search]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasSlugField = useMemo(
    () => activeTable.fields.some((f) => f.name === "slug"),
    [activeTable]
  );

  function triggerRefresh() {
    setLoading(true);
    setRefreshTick((t) => t + 1);
  }

  async function printOrderBill(row: Row) {
    const orderId = String(row.id ?? "");
    if (!orderId) {
      showToast("error", "Order ID is unavailable.");
      return;
    }
    try {
      const [itemsResult, salesResult] = await Promise.all([
        api.listAll("order_items", { order_id: orderId }),
        api.listAll("sales", { order_id: orderId }),
      ]);
      const printWindow = window.open("about:blank", "_blank");
      if (!printWindow) {
        showToast("error", "Allow pop-ups to print the bill.");
        return;
      }
      printWindow.opener = null;
      const escapeHtml = (value: unknown) =>
        String(value ?? "")
          .replaceAll("&", "&amp;")
          .replaceAll("<", "&lt;")
          .replaceAll(">", "&gt;")
          .replaceAll('"', "&quot;");
      const items = (itemsResult.data || [])
        .filter((item) => String(item.status ?? "").toLowerCase() !== "cancelled")
        .map(
          (item) =>
            `<tr><td>${escapeHtml(item.quantity)} × ${escapeHtml(item.product_name)}</td><td>${escapeHtml(formatMoney(Number(item.total_price) || 0))}</td></tr>`
        )
        .join("");
      const sales = salesResult.data || [];
      const saleNumber = String(sales[0]?.sale_number ?? "");
      const paidAmount = sales.reduce(
        (sum, sale) => sum + (Number(sale.paid_amount) || 0),
        0
      );
      const orderNumber = String(row.order_number ?? "");
      printWindow.document.write(`<!doctype html><html><head><title>Bill ${escapeHtml(orderNumber)}</title><style>
        body{font-family:Arial,sans-serif;margin:0;padding:20px;color:#1a120d}.bill{max-width:420px;margin:auto}
        h1{font-size:22px;margin:0 0 5px}.muted{color:#64564d;font-size:12px}
        .meta{border-top:1px dashed #d4c3b3;border-bottom:1px dashed #d4c3b3;padding:10px 0;margin:14px 0}
        table{width:100%;border-collapse:collapse}td{padding:8px 0;border-bottom:1px solid #eee5dc}
        td:last-child{text-align:right;white-space:nowrap}.total{font-size:18px;font-weight:bold;margin-top:14px;
        display:flex;justify-content:space-between;border-top:2px solid #1a120d;padding-top:10px}
        .footer{text-align:center;margin-top:18px;color:#64564d;font-size:12px}
        @media print{@page{size:80mm auto;margin:3mm}body{padding:0}.bill{max-width:none}}
      </style></head><body><div class="bill"><h1>Leggero Cafe</h1>
        <div class="muted">Reprinted bill · ${escapeHtml(new Date().toLocaleString())}</div>
        <div class="meta"><div><b>Order:</b> ${escapeHtml(orderNumber)}</div>
        ${saleNumber ? `<div><b>Sale:</b> ${escapeHtml(saleNumber)}</div>` : ""}
        <div><b>Status:</b> ${escapeHtml(String(row.status ?? "").replaceAll("_", " "))}</div></div>
        <table>${items}</table><div class="total"><span>Total</span><span>${escapeHtml(formatMoney(Number(row.total_amount) || 0))}</span></div>
        <div class="muted" style="margin-top:8px">Paid: ${escapeHtml(formatMoney(paidAmount))}</div>
        <div class="footer">Thank you for choosing Leggero Cafe.</div></div>
        <script>window.onload=()=>{window.print();window.onafterprint=()=>window.close();};<\/script></body></html>`);
      printWindow.document.close();
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Could not load bill");
    }
  }

  async function handlePrintReport() {
    if (!activeTable || printingReport) return;
    setPrintingReport(true);
    try {
      const result = await api.listAll(activeTable.name, {
        ...(sortCol ? { orderBy: sortCol, order: sortDir } : {}),
      });
      const query = search.trim().toLowerCase();
      const visibleResultRows =
        activeTable.name === "sales"
          ? result.data.filter((row) => {
              const status = String(row.status ?? "").toLowerCase();
              const paymentStatus = String(row.payment_status ?? "").toLowerCase();
              const saleNumber = String(row.sale_number ?? "").toUpperCase();
              if (status === "voided") return false;
              if (paymentStatus === "refunded" && !saleNumber.startsWith("REFUND-")) return false;
              return true;
            })
          : result.data;
      const reportRows = query
        ? visibleResultRows.filter((row) =>
            Object.values(row).some((value) =>
              String(value ?? "").toLowerCase().includes(query)
            )
          )
        : visibleResultRows;

      if (reportRows.length === 0) {
        showToast("error", t("reports.noRows"));
        return;
      }

      const reportColumns = Object.keys(reportRows[0]).filter((column) => {
        if (HIDDEN_AUTO_COLUMNS.has(column)) return false;
        const printColumnName = column.toLowerCase();
        return printColumnName !== "desc" && printColumnName !== "description";
      });
      flushSync(() => {
        setPrintReport({
          tableLabel: translateTableLabel(lang, activeTable.name, activeTable.label),
          columns: reportColumns,
          rows: reportRows,
          generatedAt: new Date().toLocaleString(),
          search,
          offline: Boolean(result.offline),
        });
      });

      document.body.classList.add("printing-data-report");
      const printPageStyle = document.createElement("style");
      printPageStyle.textContent =
        "@media print { @page { size: A4 landscape; margin: 12mm; } }";
      document.head.appendChild(printPageStyle);
      const cleanup = () => {
        document.body.classList.remove("printing-data-report");
        printPageStyle.remove();
        setPrintReport(null);
        window.removeEventListener("afterprint", cleanup);
      };
      window.addEventListener("afterprint", cleanup);
      window.print();
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : t("reports.printFailed"));
    } finally {
      setPrintingReport(false);
    }
  }

  function handleSort(col: string) {
    setLoading(true);
    if (sortCol === col) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortCol(col);
      setSortDir("asc");
    }
    setPage(0);
  }

  function copyId(val: string) {
    navigator.clipboard?.writeText(val);
    showToast("success", "ID copied to clipboard");
  }

  function formatCellValue(col: string, val: unknown) {
    if (val === null || val === undefined || val === "") {
      return <span className="text-[#b5a799]">&mdash;</span>;
    }
    if (typeof val === "boolean") {
      return (
        <span
          className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${
            val
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border-[#e5dccf] bg-[#f3ede3] text-[#7c6a5c]"
          }`}
        >
          {val ? "Yes" : "No"}
        </span>
      );
    }
    if (typeof val === "object") {
      const str = JSON.stringify(val);
      return (
        <span className="font-mono text-xs text-[#6c5848]" title={str}>
          {str.length > 36 ? `${str.slice(0, 36)}…` : str}
        </span>
      );
    }
    const str = String(val);
    if (
      col === "image_url" &&
      (str.startsWith("http://") ||
        str.startsWith("https://") ||
        str.startsWith("data:image/"))
    ) {
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={str}
          alt="Item picture"
          className="h-11 w-11 rounded-xl border border-[#e3d8c9] object-cover shadow-sm"
        />
      );
    }
    if (col === "status" || col === "payment_status" || col === "employment_status") {
      return (
        <span
          className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${statusPillClass(
            str
          )}`}
        >
          {str.replace(/_/g, " ")}
        </span>
      );
    }
    if (isUuid(str)) {
      return (
        <button
          type="button"
          onClick={() => copyId(str)}
          className="inline-flex items-center gap-1 rounded-md bg-[#f3ede3]/80 px-1.5 py-0.5 font-mono text-[11px] text-[#6c5848] hover:bg-[#e5dccf] hover:text-[#1a120d]"
          title={`Click to copy: ${str}`}
        >
          {str.slice(0, 8)}…
          <Copy className="h-2.5 w-2.5 opacity-60" />
        </button>
      );
    }
    if (col.endsWith("_at") && !Number.isNaN(Date.parse(str))) {
      return (
        <span className="whitespace-nowrap text-xs text-[#6c5848]">
          {new Date(str).toLocaleString()}
        </span>
      );
    }
    return (
      <span className="block max-w-[240px] truncate" title={str}>
        {str}
      </span>
    );
  }

  function openCreate() {
    setEditingRow(null);
    setSaveError(null);
    setRelations({});
    setRelationErrors({});
    setLoadingRelations(activeTable.fields.some((field) => field.name in FIELD_RELATIONS));
    setFormValues(buildInitialForm(activeTable, null));
    setModalOpen(true);
  }

  function openEdit(row: Row) {
    setEditingRow(row);
    setSaveError(null);
    setRelations({});
    setRelationErrors({});
    setLoadingRelations(activeTable.fields.some((field) => field.name in FIELD_RELATIONS));
    setFormValues(buildInitialForm(activeTable, row));
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaveError(null);
    try {
      const payload = parseFormPayload(activeTable.fields, formValues);
      if (Object.keys(payload).length === 0) {
        throw new Error("Please fill in at least one field.");
      }

      if (editingRow) {
        let res;
        try {
          res = await api.update(activeTable.name, activeTable.primaryKey, editingRow, payload);
        } catch (err) {
          const msg = err instanceof Error ? err.message : "";
          if (
            activeTable.name === "products" &&
            "image_url" in payload &&
            msg.toLowerCase().includes("image_url")
          ) {
            const imgUrl = String(payload.image_url ?? "");
            const rest = { ...payload };
            delete rest.image_url;
            res = await api.update(activeTable.name, activeTable.primaryKey, editingRow, rest);
            if (imgUrl && editingRow.id) {
              await api.create("product_images", {
                product_id: String(editingRow.id),
                image_url: imgUrl,
                is_primary: true,
                alt_text: String(rest.name ?? editingRow.name ?? "Product"),
              });
            }
          } else {
            throw err;
          }
        }
        showToast(
          "success",
          res.offline
            ? `Saved offline update for ${activeTable.label}`
            : `Updated ${activeTable.label} successfully`
        );
        pushNotification(
          `Updated ${activeTable.label}`,
          `Saved changes in ${activeTable.label}.`,
          activeTable.name === "dining_tables" ? "table" : activeTable.name === "products" ? "item" : "record"
        );
      } else {
        let res;
        try {
          res = await api.create(activeTable.name, payload);
        } catch (err) {
          const msg = err instanceof Error ? err.message : "";
          if (
            activeTable.name === "products" &&
            "image_url" in payload &&
            msg.toLowerCase().includes("image_url")
          ) {
            const imgUrl = String(payload.image_url ?? "");
            const rest = { ...payload };
            delete rest.image_url;
            res = await api.create(activeTable.name, rest);
            if (imgUrl && res.data?.id) {
              await api.create("product_images", {
                product_id: String(res.data.id),
                image_url: imgUrl,
                is_primary: true,
                alt_text: String(rest.name ?? "Product"),
              });
            }
          } else {
            throw err;
          }
        }
        showToast(
          "success",
          res.offline
            ? `Saved offline in ${activeTable.label} (queued to sync)`
            : `Added new record to ${activeTable.label}`
        );
        pushNotification(
          `New ${activeTable.label}`,
          `Added a new record to ${activeTable.label}.`,
          activeTable.name === "dining_tables" ? "table" : activeTable.name === "products" ? "item" : "record"
        );
      }

      if (!editingRow) {
        setSearch("");
        setPage(0);
      }
      setModalOpen(false);
      setSaveError(null);
      triggerRefresh();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deletingRow) return;
    setDeleting(true);
    try {
      const res = await api.remove(activeTable.name, activeTable.primaryKey, deletingRow);
      showToast(
        "success",
        res.offline
          ? `Deleted offline from ${activeTable.label}`
          : `Deleted record from ${activeTable.label}`
      );
      pushNotification(
        `Deleted from ${activeTable.label}`,
        `Removed a record from ${activeTable.label}.`,
        "warning"
      );
      setDeletingRow(null);
      triggerRefresh();
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium shadow-lg ${
            toast.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          {toast.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Table tabs */}
      <div className="flex flex-wrap gap-2">
        {tables.map((t) => {
          const isActive = t.name === activeTable.name;
          return (
            <button
              key={t.name}
              type="button"
              onClick={() => switchTable(t.name)}
              className={`shrink-0 rounded-xl border px-3.5 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? "border-[var(--accent)] bg-[var(--accent)] text-white shadow-sm"
                  : "border-[var(--border)] bg-white text-[#4a372a] hover:bg-[var(--accent-soft)]"
              }`}
            >
              {translateTableLabel(lang, t.name, t.label)}
            </button>
          );
        })}
      </div>

      {/* Main data card */}
      <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-white shadow-sm">
        {/* Toolbar */}
        <div className="flex flex-col gap-3 border-b border-[var(--border)] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-[#1a120d]">
                {translateTableLabel(lang, activeTable.name, activeTable.label)}
              </h2>
              <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--accent)]">
                {total} {total === 1 ? t("common.row") : t("common.rows")}
              </span>
              {isOfflineData && (
                <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
                  {t("common.offlineCache")}
                </span>
              )}
            </div>
            <p className="text-xs text-[#7c6a5c]">{activeTable.description}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-initial">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9a897a]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("common.searchRows")}
                className="w-full rounded-xl border border-[#e3d8c9] bg-[#f6f1ea] py-2 pl-9 pr-3 text-sm outline-none focus:border-[#6f4e37] sm:w-52"
              />
            </div>

            <button
              type="button"
              onClick={() => exportCsv(activeTable.name, columns, filteredRows)}
              disabled={filteredRows.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#e3d8c9] bg-white px-3 py-2 text-sm font-medium text-[#4a372a] hover:bg-[#efe8dd] disabled:opacity-40"
              title="Export visible rows to CSV"
            >
              <Download className="h-4 w-4" />
              <span className="hidden md:inline">CSV</span>
            </button>

            <button
              type="button"
              onClick={() => void handlePrintReport()}
              disabled={printingReport || total === 0 || loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#e3d8c9] bg-white px-3 py-2 text-sm font-medium text-[#4a372a] hover:bg-[#efe8dd] disabled:opacity-40"
              title={t("reports.printAllMatching")}
            >
              <Printer className="h-4 w-4" />
              <span className="hidden md:inline">
                {printingReport ? t("common.loading") : t("common.printReport")}
              </span>
            </button>

            <button
              type="button"
              onClick={triggerRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#e3d8c9] bg-white px-3 py-2 text-sm font-medium text-[#4a372a] hover:bg-[#efe8dd] disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              <span className="hidden md:inline">{t("common.refresh")}</span>
            </button>

            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[var(--accent-hover)]"
            >
              <Plus className="h-4 w-4" />
              <span>{t("common.addNew")}</span>
            </button>
          </div>
        </div>

        {/* Error state */}
        {error && (
          <div className="m-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--accent-soft)]/55">
                {columns.map((col) => (
                  <th
                    key={col}
                    className="whitespace-nowrap px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-[#5a4a3f]"
                  >
                    <button
                      type="button"
                      onClick={() => handleSort(col)}
                      className="inline-flex items-center gap-1 hover:text-[var(--foreground)]"
                    >
                      <span>{col.replace(/_/g, " ")}</span>
                      <ArrowUpDown
                        className={`h-3 w-3 ${
                          sortCol === col ? "text-[var(--accent)]" : "opacity-40"
                        }`}
                      />
                    </button>
                  </th>
                ))}
                <th className="sticky right-0 bg-[var(--accent-soft)]/95 px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-wider text-[#5a4a3f]">
                  {t("common.actions")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f0e9df]">
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={columns.length + 1} className="p-0">
                    <ProfessionalLoadingScreen message={`Loading ${activeTable.label.toLowerCase()}`} />
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={columns.length + 1} className="px-4 py-14 text-center">
                    <p className="text-sm font-medium text-[#1a120d]">
                      {search ? "No matching records found." : `No ${activeTable.label.toLowerCase()} yet`}
                    </p>
                    {!search && (
                      <button
                        type="button"
                        onClick={openCreate}
                        className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[#6f4e37] px-4 py-2 text-xs font-semibold text-white hover:bg-[#573c29]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add First Record
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filteredRows.map((row, idx) => (
                  <tr
                    key={getRowKey(row, activeTable.primaryKey, idx)}
                    className="group transition-colors hover:bg-[#fcfaf6]"
                  >
                    {columns.map((col) => (
                      <td key={col} className="px-4 py-3 text-[#2d221c]">
                        {formatCellValue(col, row[col])}
                      </td>
                    ))}
                    <td className="sticky right-0 bg-white px-4 py-3 text-right transition-colors group-hover:bg-[#fcfaf6]">
                      <div className="inline-flex items-center gap-1">
                        {activeTable.name === "orders" && (
                          <button
                            type="button"
                            onClick={() => void printOrderBill(row)}
                            className="rounded-lg p-1.5 text-[#6c5848] hover:bg-[#efe8dd] hover:text-[#1a120d]"
                            title="Print bill again"
                          >
                            <Printer className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(row)}
                          className="rounded-lg p-1.5 text-[#6c5848] hover:bg-[#efe8dd] hover:text-[#1a120d]"
                          title="Edit"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingRow(row)}
                          className="rounded-lg p-1.5 text-[#6c5848] hover:bg-rose-50 hover:text-rose-600"
                          title="Delete"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e3d8c9] bg-[#f8f4ee] px-4 py-3 text-xs text-[#6c5848]">
          <div className="flex items-center gap-2">
            <span>{t("common.rowsPerPage")}</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setLoading(true);
                setPageSize(Number(e.target.value));
                setPage(0);
              }}
              className="rounded-lg border border-[#e3d8c9] bg-white px-2 py-1 text-xs outline-none focus:border-[#6f4e37]"
            >
              {[10, 25, 50, 100].map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-3">
            <span>
              {t("common.pageOf")} {page + 1} {t("common.of")} {totalPages}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={page === 0 || loading}
                onClick={() => {
                  setLoading(true);
                  setPage((p) => Math.max(0, p - 1));
                }}
                className="rounded-lg border border-[#e3d8c9] bg-white p-1 hover:bg-[#efe8dd] disabled:opacity-40"
                aria-label="Previous page"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={page + 1 >= totalPages || loading}
                onClick={() => {
                  setLoading(true);
                  setPage((p) => p + 1);
                }}
                className="rounded-lg border border-[#e3d8c9] bg-white p-1 hover:bg-[#efe8dd] disabled:opacity-40"
                aria-label="Next page"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Create / Edit Modal (Clean Form Only) */}
      {modalOpen && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#e3d8c9] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#e3d8c9] bg-[#f8f4ee] px-6 py-4">
              <div>
                <h3 className="text-base font-semibold text-[#1a120d]">
                  {editingRow ? `Edit ${activeTable.label}` : `Add New ${activeTable.label}`}
                </h3>
                <p className="text-xs text-[#7c6a5c]">{activeTable.description}</p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-[#7c6a5c] hover:bg-[#e5dccf]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="flex min-h-0 flex-1 flex-col">
              <div className="grid flex-1 gap-4 overflow-y-auto p-6 sm:grid-cols-2">
                {activeTable.fields.map((field) => {
                  const value = formValues[field.name];
                  const relation = FIELD_RELATIONS[field.name];
                  const fkOptions = relations[field.name] ?? [];
                  const isWide =
                    field.type === "textarea" ||
                    field.type === "json" ||
                    field.name === "image_url";

                  if (field.type === "boolean") {
                    return (
                      <label
                        key={field.name}
                        className="flex cursor-pointer items-center justify-between rounded-xl border border-[#e3d8c9] bg-[#f6f1ea] px-4 py-3"
                      >
                        <span className="text-sm font-medium text-[#2d221c]">
                          {field.label}
                        </span>
                        <input
                          type="checkbox"
                          checked={Boolean(value)}
                          onChange={(e) =>
                            setFormValues((prev) => ({
                              ...prev,
                              [field.name]: e.target.checked,
                            }))
                          }
                          className="h-4 w-4 accent-[#6f4e37]"
                        />
                      </label>
                    );
                  }

                  if (relation) {
                    return (
                      <div key={field.name}>
                        <label className="mb-1.5 block text-xs font-semibold text-[#4a372a]">
                          {field.label}
                          {field.required && (
                            <span className="ml-0.5 text-rose-500">*</span>
                          )}
                        </label>
                        <select
                          required={field.required && !editingRow}
                          disabled={loadingRelations}
                          value={String(value ?? "")}
                          onChange={(e) =>
                            setFormValues((prev) => ({
                              ...prev,
                              [field.name]: e.target.value,
                            }))
                          }
                          className="w-full appearance-auto rounded-xl border border-[#e3d8c9] bg-[#f6f1ea] px-3 py-2.5 text-sm outline-none focus:border-[#6f4e37]"
                        >
                          <option value="">
                            {loadingRelations
                              ? "Loading options..."
                              : fkOptions.length > 0
                              ? `— Select ${field.label.replace(/ ID$/i, "")} —`
                              : `No ${field.label.replace(/ ID$/i, "")} records available`}
                          </option>
                          {fkOptions.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        {relationErrors[field.name] && (
                          <p role="alert" className="mt-1.5 text-xs text-rose-700">
                            Could not load options: {relationErrors[field.name]}
                          </p>
                        )}
                        {!loadingRelations &&
                          !relationErrors[field.name] &&
                          fkOptions.length === 0 && (
                            <p className="mt-1.5 text-xs text-amber-700">
                              Add a {field.label.replace(/ ID$/i, "")} record first.
                            </p>
                          )}
                      </div>
                    );
                  }

                  if (field.name === "image_url") {
                    return (
                      <div key={field.name} className="sm:col-span-2">
                        <label className="mb-1.5 block text-xs font-semibold text-[#4a372a]">
                          {field.label}
                          {field.required && (
                            <span className="ml-0.5 text-rose-500">*</span>
                          )}
                        </label>
                        <div className="flex flex-col gap-3 rounded-xl border border-[#e3d8c9] bg-[#f6f1ea] p-4 sm:flex-row sm:items-center">
                          {Boolean(value) ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={String(value)}
                              alt="Item preview"
                              className="h-24 w-24 shrink-0 rounded-xl border border-[#e3d8c9] object-cover shadow-sm"
                            />
                          ) : (
                            <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-xl border border-dashed border-[#c9b7a2] bg-white text-[11px] text-[#9a897a]">
                              No Picture
                            </div>
                          )}
                          <div className="flex-1 space-y-2.5">
                            <input
                              type="text"
                              required={field.required && !editingRow}
                              value={String(value ?? "")}
                              placeholder="Paste image URL (https://...) or upload below"
                              onChange={(e) =>
                                setFormValues((prev) => ({
                                  ...prev,
                                  [field.name]: e.target.value,
                                }))
                              }
                              className="w-full rounded-xl border border-[#e3d8c9] bg-white px-3 py-2 text-sm outline-none focus:border-[#6f4e37]"
                            />
                            <div className="flex flex-wrap items-center gap-2">
                              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#6f4e37] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#573c29]">
                                <Upload className="h-3.5 w-3.5" />
                                <span>Upload Picture</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    if (!file) return;
                                    try {
                                      const compressed = await compressImageToAvifDataUrl(file);
                                      setFormValues((prev) => ({
                                        ...prev,
                                        [field.name]: compressed,
                                      }));
                                      showToast("success", "Picture ready to save");
                                    } catch (err) {
                                      showToast(
                                        "error",
                                        err instanceof Error ? err.message : "Could not process image file"
                                      );
                                    }
                                  }}
                                />
                              </label>
                              {Boolean(value) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setFormValues((prev) => ({ ...prev, [field.name]: "" }))
                                  }
                                  className="rounded-xl border border-[#e3d8c9] bg-white px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50"
                                >
                                  Remove
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div key={field.name} className={isWide ? "sm:col-span-2" : ""}>
                      <label className="mb-1.5 block text-xs font-semibold text-[#4a372a]">
                        {field.label}
                        {field.required && <span className="ml-0.5 text-rose-500">*</span>}
                      </label>
                      {field.type === "select" ? (
                        <select
                          required={field.required && !editingRow}
                          value={String(value ?? "")}
                          onChange={(e) =>
                            setFormValues((prev) => ({
                              ...prev,
                              [field.name]: e.target.value,
                            }))
                          }
                          className="w-full rounded-xl border border-[#e3d8c9] bg-[#f6f1ea] px-3 py-2.5 text-sm outline-none focus:border-[#6f4e37]"
                        >
                          {field.options?.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt.replace(/_/g, " ")}
                            </option>
                          ))}
                        </select>
                      ) : field.type === "textarea" || field.type === "json" ? (
                        <textarea
                          rows={3}
                          required={field.required && !editingRow}
                          value={String(value ?? "")}
                          placeholder={field.placeholder}
                          onChange={(e) =>
                            setFormValues((prev) => ({
                              ...prev,
                              [field.name]: e.target.value,
                            }))
                          }
                          className="w-full rounded-xl border border-[#e3d8c9] bg-[#f6f1ea] px-3 py-2 text-sm outline-none focus:border-[#6f4e37]"
                        />
                      ) : (
                        <input
                          type={
                            field.name === "password_hash"
                              ? "password"
                              : field.type === "number"
                              ? "number"
                              : field.type === "date"
                              ? "date"
                              : field.type === "datetime"
                              ? "datetime-local"
                              : "text"
                          }
                          step={field.type === "number" ? "any" : undefined}
                          required={field.required && !editingRow}
                          value={String(value ?? "")}
                          placeholder={field.placeholder}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            setFormValues((prev) => {
                              const updated = { ...prev, [field.name]: nextVal };
                              if (
                                !editingRow &&
                                field.name === "name" &&
                                hasSlugField &&
                                (!prev.slug || prev.slug === slugify(String(prev.name ?? "")))
                              ) {
                                updated.slug = slugify(nextVal);
                              }
                              return updated;
                            });
                          }}
                          className="w-full rounded-xl border border-[#e3d8c9] bg-[#f6f1ea] px-3 py-2.5 text-sm outline-none focus:border-[#6f4e37]"
                        />
                      )}
                    </div>
                  );
                })}
              </div>

              {saveError && (
                <div
                  role="alert"
                  className="mx-6 mb-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{saveError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-[#e3d8c9] bg-[#f8f4ee] px-6 py-3.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-[#e3d8c9] bg-white px-4 py-2 text-sm font-medium text-[#4a372a] hover:bg-[#efe8dd]"
                >
                  {t("common.cancel")}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-gradient-to-r from-[#7c563b] to-[#5e3f2a] px-5 py-2 text-sm font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-50"
                >
                  {saving ? t("common.saving") : editingRow ? t("common.save") : t("common.create")}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Delete Confirmation Modal */}
      {deletingRow && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-sm rounded-2xl border border-[#e3d8c9] bg-white p-6 shadow-2xl">
            <h3 className="text-base font-semibold text-[#1a120d]">
              {t("common.deleteConfirmTitle")}
            </h3>
            <p className="mt-1.5 text-sm text-[#6c5848]">
              {t("common.deleteConfirmBody")}{" "}
              <strong className="text-[#1a120d]">
                {translateTableLabel(lang, activeTable.name, activeTable.label)}
              </strong>.
            </p>
            {activeTable.name === "orders" && (
              <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
                {t("orders.deleteWarning")}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingRow(null)}
                className="rounded-xl border border-[#e3d8c9] bg-white px-4 py-2 text-sm font-medium text-[#4a372a] hover:bg-[#efe8dd]"
              >
                {t("common.cancel")}
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {deleting ? t("common.deleting") : t("common.delete")}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {printReport &&
        createPortal(
          <div className="data-table-print-root" dir={lang === "en" ? "ltr" : "rtl"}>
            <header className="data-table-print-header">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={CAFE_LOGO_URL} alt="" />
              <div className="data-table-print-brand">
                <span>{t("app.name")}</span>
                <h1>{printReport.tableLabel}</h1>
                <p>{t("reports.title")}</p>
              </div>
              <div className="data-table-print-generated">
                <span>{t("reports.generated")}</span>
                <strong>{printReport.generatedAt}</strong>
              </div>
            </header>
            <div className="data-table-print-summary">
              <div className="data-table-print-count">
                <strong>{printReport.rows.length.toLocaleString()}</strong>
                <span>{t("reports.records")}</span>
              </div>
              {printReport.search.trim() && (
                <div className="data-table-print-filter">
                  <span>{t("reports.filter")}</span>
                  <strong>{printReport.search.trim()}</strong>
                </div>
              )}
              {printReport.offline && (
                <span className="data-table-print-offline">{t("common.offlineCache")}</span>
              )}
            </div>
            <table>
              <thead>
                <tr>
                  <th className="data-table-print-number">#</th>
                  {printReport.columns.map((column) => (
                    <th key={column}>{column.replace(/_/g, " ")}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {printReport.rows.map((row, index) => (
                  <tr key={getRowKey(row, activeTable.primaryKey, index)}>
                    <td className="data-table-print-number">{index + 1}</td>
                    {printReport.columns.map((column) => {
                      const value = row[column];
                      return (
                        <td key={column}>
                          {value === null || value === undefined
                            ? "—"
                            : typeof value === "object"
                              ? JSON.stringify(value)
                              : String(value)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <footer>
              <span>{t("app.name")} · {printReport.tableLabel}</span>
              <span>
                {t("reports.records")}: {printReport.rows.length.toLocaleString()}
              </span>
            </footer>
          </div>,
          document.body
        )}
    </div>
  );
}
