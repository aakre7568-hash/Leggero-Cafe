"use client";

import { api } from "./api";
import { getStoredJson, setStoredJson } from "./offlineStore";

export interface BlockedPhone {
  id?: string;
  phone: string;
  reason: string;
  blockedAt: string;
}

interface StoredBlockedPhone {
  phone: string;
  reason?: string;
  blockedAt?: string;
}

const STORAGE_KEY = "leggero:blockedPhones";

export function normalizePhone(raw: string): string {
  return raw.replace(/\D/g, "");
}

function isValidPhone(phone: string): boolean {
  return /^\d{7,15}$/.test(phone);
}

export function getLocalBlockedPhones(): BlockedPhone[] {
  const stored = getStoredJson<StoredBlockedPhone[]>(STORAGE_KEY, []);
  if (!Array.isArray(stored)) return [];
  return stored
    .map((entry) => ({
      phone: normalizePhone(String(entry.phone || "")),
      reason: String(entry.reason || "Blocked by administrator"),
      blockedAt: String(entry.blockedAt || ""),
    }))
    .filter((entry) => entry.phone);
}

export function saveLocalBlockedPhones(list: BlockedPhone[]) {
  setStoredJson(STORAGE_KEY, list);
}

export interface BlockedPhoneSnapshot {
  phones: BlockedPhone[];
  offline: boolean;
}

function toBlockedPhone(row: Record<string, unknown>): BlockedPhone {
  return {
    id: row.id ? String(row.id) : undefined,
    phone: normalizePhone(String(row.phone ?? "")),
    reason: String(row.reason ?? "Blocked by administrator"),
    blockedAt: String(row.created_at ?? row.blockedAt ?? ""),
  };
}

export async function getBlockedPhoneSnapshot(): Promise<BlockedPhoneSnapshot> {
  const response = await api.list("blocked_phones", {
    limit: 500,
    orderBy: "created_at",
    order: "desc",
  });
  const serverRows = response.data.map(toBlockedPhone).filter((entry) => entry.phone);
  const serverPhones = new Set(serverRows.map((entry) => entry.phone));
  const legacyRows = getLocalBlockedPhones().filter((entry) => !serverPhones.has(entry.phone));
  return { phones: [...serverRows, ...legacyRows], offline: Boolean(response.offline) };
}

export async function getBlockedPhones(): Promise<BlockedPhone[]> {
  const snapshot = await getBlockedPhoneSnapshot();
  return snapshot.phones;
}

export async function findBlockedPhone(rawPhone: string): Promise<BlockedPhone | undefined> {
  const phone = normalizePhone(rawPhone);
  if (!isValidPhone(phone)) {
    throw new Error("Enter a valid phone number with 7 to 15 digits.");
  }

  const response = await api.list("blocked_phones", {
    limit: 500,
    orderBy: "created_at",
    order: "desc",
  });
  if (response.offline) {
    throw new Error("Reconnect to verify global phone blocks before creating a delivery order.");
  }

  const rows = response.data.map(toBlockedPhone);
  const serverEntry = rows.find((entry) => entry.phone === phone);
  if (serverEntry) return serverEntry;
  return getLocalBlockedPhones().find((entry) => entry.phone === phone);
}

export async function migrateLegacyBlockedPhones(): Promise<void> {
  const legacy = getLocalBlockedPhones();
  if (legacy.length === 0) return;

  const response = await api.list("blocked_phones", {
    limit: 500,
    orderBy: "created_at",
    order: "desc",
  });
  if (response.offline) return;

  const serverPhones = new Set(
    response.data.map((row) => normalizePhone(String(row.phone ?? "")))
  );
  for (const entry of legacy) {
    if (!isValidPhone(entry.phone)) {
      throw new Error(`Cannot migrate invalid legacy phone number "${entry.phone}".`);
    }
    if (serverPhones.has(entry.phone)) continue;
    await api.blockPhone({ phone: entry.phone, reason: entry.reason });
    serverPhones.add(entry.phone);
  }

  saveLocalBlockedPhones([]);
}

export async function blockPhoneWithAudit(
  rawPhone: string,
  reason: string
): Promise<BlockedPhone[]> {
  const phone = normalizePhone(rawPhone);
  if (!isValidPhone(phone)) {
    throw new Error("Enter a valid phone number with 7 to 15 digits.");
  }

  await api.blockPhone({
    phone,
    reason: reason.trim() || "Blocked by administrator",
  });
  return getBlockedPhones();
}

export async function unblockPhoneWithAudit(rawPhone: string): Promise<BlockedPhone[]> {
  const phone = normalizePhone(rawPhone);
  await migrateLegacyBlockedPhones();
  const response = await api.list("blocked_phones", {
    limit: 500,
    orderBy: "created_at",
    order: "desc",
  });
  if (response.offline) {
    throw new Error("Reconnect to unblock a phone number globally.");
  }

  const row = response.data.find(
    (entry) => normalizePhone(String(entry.phone ?? "")) === phone
  );
  if (!row?.id) throw new Error("This blocked phone could not be found on the server.");

  await api.unblockPhone(String(row.id), row);
  return getBlockedPhones();
}
