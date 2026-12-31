export const APP_LOCK_PIN_KEY = "leggero_app_lock_pin_hash";
export const APP_LOCK_UNLOCKED_KEY = "leggero_app_lock_unlocked";
export const APP_LOCK_DEVICE_KEY = "leggero_app_lock_device_id";
export const DEFAULT_APP_PIN = "993995";

export function getAppLockDeviceId(): string {
  const existing = window.localStorage.getItem(APP_LOCK_DEVICE_KEY);
  if (existing) return existing;

  const generated =
    typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  window.localStorage.setItem(APP_LOCK_DEVICE_KEY, generated);
  return generated;
}

export async function hashAppPin(pin: string): Promise<string> {
  const bytes = new TextEncoder().encode(pin);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
