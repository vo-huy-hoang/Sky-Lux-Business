const vndFormatter = new Intl.NumberFormat("vi-VN", {
  maximumFractionDigits: 0,
});

export function formatVND(num: number | string | undefined | null): string {
  if (num === undefined || num === null || num === "") return "-";
  if (typeof num === "number") {
    return vndFormatter.format(Math.round(num));
  }
  const clean = String(num).trim().replace(/\./g, "").replace(/,/g, ".");
  const parsed = Number(clean);
  if (!isNaN(parsed) && isFinite(parsed)) {
    return vndFormatter.format(Math.round(parsed));
  }
  return String(num);
}
