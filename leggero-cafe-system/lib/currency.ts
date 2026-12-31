export const CURRENCY_CODE = "IQD";
export const CURRENCY_LABEL = "IQD";

export function formatMoney(value: unknown): string {
  const num = Number(value) || 0;
  const formatted = num.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: Number.isInteger(num) ? 0 : 2,
  });
  return `${formatted} ${CURRENCY_LABEL}`;
}
