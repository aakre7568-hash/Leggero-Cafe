import {
  applyOptimisticCreate,
  applyOptimisticDelete,
  applyOptimisticOrderDelete,
  applyOptimisticUpdate,
  enqueueMutation,
  getCachedTable,
  getOfflineQueue,
  removeQueuedMutation,
  setCachedTable,
} from "./offlineStore";
import { clearAuthSession, getAuthHeaders } from "./auth";

const configuredApiUrl =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:5000/api";

export const API_BASE_URL =
  typeof window !== "undefined"
    ? (() => {
        try {
          const apiUrl = new URL(configuredApiUrl);
          if (
            (apiUrl.hostname === "localhost" || apiUrl.hostname === "127.0.0.1") &&
            window.location.hostname !== "localhost" &&
            window.location.hostname !== "127.0.0.1"
          ) {
            apiUrl.hostname = window.location.hostname;
          }
          return apiUrl.toString().replace(/\/$/, "");
        } catch {
          return configuredApiUrl;
        }
      })()
    : configuredApiUrl;

export interface ApiListResponse<T = Record<string, unknown>> {
  success: boolean;
  table: string;
  data: T[];
  offline?: boolean;
  meta: {
    total: number | null;
    limit: number;
    offset: number;
  };
}

export interface ApiItemResponse<T = Record<string, unknown>> {
  success: boolean;
  table?: string;
  message?: string;
  offline?: boolean;
  data: T;
}

export interface HealthResponse {
  success: boolean;
  status: string;
  service: string;
  supabaseConfigured: boolean;
  timestamp: string;
  uptime: number;
}

class NetworkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NetworkError";
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new NetworkError("You are currently offline.");
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeaders(),
        ...options?.headers,
      },
      cache: "no-store",
    });
  } catch {
    throw new NetworkError(
      `Cannot connect to backend at ${API_BASE_URL}. Switched to local offline mode.`
    );
  }

  const body = await res.json().catch(() => null);

  if (
    res.status === 401 &&
    typeof body === "object" &&
    body !== null &&
    "message" in body &&
    String(body.message).toLowerCase().includes("invalid or expired authentication token") &&
    getAuthHeaders().Authorization
  ) {
    clearAuthSession();
    return request<T>(path, options);
  }

  if (!res.ok) {
    const message =
      (body && typeof body === "object" && "message" in body && String(body.message)) ||
      `Request failed with status ${res.status}`;
    throw new Error(message);
  }

  return body as T;
}

export function buildRecordPath(
  table: string,
  primaryKey: string | string[],
  row: Record<string, unknown>
): string {
  if (Array.isArray(primaryKey)) {
    const keyPath = primaryKey.map((k) => encodeURIComponent(String(row[k] ?? ""))).join("/");
    return `/${table}/${keyPath}`;
  }
  return `/${table}/${encodeURIComponent(String(row[primaryKey] ?? ""))}`;
}

export const api = {
  health() {
    return request<HealthResponse>("/health");
  },

  async list(
    table: string,
    params?: Record<string, string | number>
  ): Promise<ApiListResponse> {
    const qs = new URLSearchParams();
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        if (v !== "" && v !== undefined) qs.set(k, String(v));
      }
    }
    const query = qs.toString();
    try {
      const res = await request<ApiListResponse>(`/${table}${query ? `?${query}` : ""}`);
      if (Array.isArray(res.data)) {
        setCachedTable(table, res.data);
      }
      return res;
    } catch (err) {
      if (err instanceof NetworkError) {
        const cached = getCachedTable(table) ?? [];
        const offset = Number(params?.offset) || 0;
        const limit = Number(params?.limit) || cached.length || 50;
        return {
          success: true,
          table,
          offline: true,
          data: cached.slice(offset, offset + limit),
          meta: { total: cached.length, limit, offset },
        };
      }
      throw err;
    }
  },

  async listAll(
    table: string,
    params?: Record<string, string | number>
  ): Promise<ApiListResponse> {
    const limit = 500;
    const allRows: Record<string, unknown>[] = [];
    let offset = 0;
    let total: number | null = null;
    let offline = false;

    try {
      do {
        const qs = new URLSearchParams();
        for (const [key, value] of Object.entries(params || {})) {
          if (key !== "limit" && key !== "offset" && value !== "") {
            qs.set(key, String(value));
          }
        }
        qs.set("limit", String(limit));
        qs.set("offset", String(offset));
        const response = await request<ApiListResponse>(
          `/${table}?${qs.toString()}`
        );
        allRows.push(...(response.data || []));
        total = response.meta?.total ?? total;
        if (!response.data?.length || response.data.length < limit) break;
        offset += response.data.length;
      } while (total === null || offset < total);
    } catch (err) {
      if (!(err instanceof NetworkError)) throw err;
      offline = true;
      return {
        success: true,
        table,
        offline,
        data: getCachedTable(table) ?? [],
        meta: {
          total: getCachedTable(table)?.length ?? 0,
          limit,
          offset: 0,
        },
      };
    }

    return {
      success: true,
      table,
      offline,
      data: allRows,
      meta: { total: total ?? allRows.length, limit, offset: 0 },
    };
  },

  async create(table: string, payload: Record<string, unknown>): Promise<ApiItemResponse> {
    try {
      const res = await request<ApiItemResponse>(`/${table}`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (res.data) applyOptimisticCreate(table, res.data);
      return res;
    } catch (err) {
      if (err instanceof NetworkError) {
        const localRow: Record<string, unknown> = {
          id: `offline-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          ...payload,
          created_at: new Date().toISOString(),
        };
        applyOptimisticCreate(table, localRow);
        enqueueMutation({
          table,
          method: "POST",
          path: `/${table}`,
          primaryKey: "id",
          payload,
        });
        return {
          success: true,
          table,
          offline: true,
          message: "Saved offline (will sync when back online)",
          data: localRow,
        };
      }
      throw err;
    }
  },

  createOnline(table: string, payload: Record<string, unknown>): Promise<ApiItemResponse> {
    return request<ApiItemResponse>(`/${table}`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async blockPhone(payload: Record<string, unknown>): Promise<ApiItemResponse> {
    const res = await request<ApiItemResponse>("/blocked_phones", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    if (res.data) applyOptimisticCreate("blocked_phones", res.data);
    return res;
  },

  async unblockPhone(id: string, row: Record<string, unknown>): Promise<ApiItemResponse> {
    const res = await request<ApiItemResponse>(`/blocked_phones/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    applyOptimisticDelete("blocked_phones", "id", row);
    return res;
  },

  async blockIp(payload: Record<string, unknown>): Promise<ApiItemResponse> {
    const res = await request<ApiItemResponse>("/blocked_ips", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    if (res.data) applyOptimisticCreate("blocked_ips", res.data);
    return res;
  },

  async unblockIp(id: string, row: Record<string, unknown>): Promise<ApiItemResponse> {
    const res = await request<ApiItemResponse>(`/blocked_ips/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    applyOptimisticDelete("blocked_ips", "id", row);
    return res;
  },

  async update(
    table: string,
    primaryKey: string | string[],
    row: Record<string, unknown>,
    payload: Record<string, unknown>
  ): Promise<ApiItemResponse> {
    const path = buildRecordPath(table, primaryKey, row);
    try {
      const res = await request<ApiItemResponse>(path, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      applyOptimisticUpdate(table, primaryKey, row, res.data ?? payload);
      return res;
    } catch (err) {
      if (err instanceof NetworkError) {
        const merged = { ...row, ...payload, updated_at: new Date().toISOString() };
        applyOptimisticUpdate(table, primaryKey, row, merged);
        enqueueMutation({
          table,
          method: "PATCH",
          path,
          primaryKey,
          row,
          payload,
        });
        return {
          success: true,
          table,
          offline: true,
          message: "Updated offline (will sync when back online)",
          data: merged,
        };
      }
      throw err;
    }
  },

  async remove(
    table: string,
    primaryKey: string | string[],
    row: Record<string, unknown>
  ): Promise<ApiItemResponse> {
    const path = buildRecordPath(table, primaryKey, row);
    const removeCachedRow = () => {
      if (table === "orders") applyOptimisticOrderDelete(row);
      else applyOptimisticDelete(table, primaryKey, row);
    };
    try {
      const res = await request<ApiItemResponse>(path, {
        method: "DELETE",
      });
      removeCachedRow();
      return res;
    } catch (err) {
      if (err instanceof NetworkError) {
        removeCachedRow();
        enqueueMutation({
          table,
          method: "DELETE",
          path,
          primaryKey,
          row,
        });
        return {
          success: true,
          table,
          offline: true,
          message: "Deleted offline (will sync when back online)",
          data: row,
        };
      }
      throw err;
    }
  },

  async syncQueue(): Promise<{ synced: number; failed: number }> {
    const queue = getOfflineQueue();
    let synced = 0;
    let failed = 0;

    for (const item of queue) {
      try {
        await request(item.path, {
          method: item.method,
          body: item.payload ? JSON.stringify(item.payload) : undefined,
        });
        removeQueuedMutation(item.id);
        synced += 1;
      } catch (err) {
        if (err instanceof NetworkError) {
          failed += queue.length - synced - failed;
          break;
        }
        // Drop permanent 4xx errors so queue doesn't stall
        removeQueuedMutation(item.id);
        failed += 1;
      }
    }

    return { synced, failed };
  },
};
