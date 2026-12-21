import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Signed decimal degrees -> the DMS-ish form an operator reads off a chart. */
export function formatCoord(lat: number, lon: number): string {
  const fmt = (v: number, pos: string, neg: string) =>
    `${Math.abs(v).toFixed(4)}°${v >= 0 ? pos : neg}`;
  return `${fmt(lat, "N", "S")} ${fmt(lon, "E", "W")}`;
}

/**
 * Observation times are UTC. Sentinel-2 acquisitions and run windows are
 * exported without a zone suffix and GFW times with "+00:00"; JavaScript reads
 * the first kind as browser-local time, which made a 10:00 UTC radar pass and
 * a 15:36 UTC optical scene look six minutes apart. Every observation time is
 * therefore parsed and shown in UTC.
 */
export function parseUtc(iso: string): Date {
  const zoned = /(Z|[+-]\d{2}:?\d{2})$/i.test(iso) || !iso.includes("T");
  return new Date(zoned ? iso : `${iso}Z`);
}

/** An observation time, in UTC and labelled as such. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = parseUtc(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  })} UTC`;
}

/** An observation date (UTC calendar day). */
export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = parseUtc(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    timeZone: "UTC",
  });
}

/**
 * When a run was exported: a workstation event, shown on the viewer's local
 * calendar as the docs and release notes record it.
 */
export function formatExportDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "2-digit" });
}

/** Turn a snake_case component key into a human label. */
export function humanise(key: string): string {
  return key
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace(/\bMpa\b/i, "MPA")
    .replace(/\bFdi\b/i, "FDI")
    .replace(/\bNdvi\b/i, "NDVI")
    .replace(/\bAis\b/i, "AIS")
    .replace(/\bSwir\b/i, "SWIR");
}
