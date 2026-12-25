export type PosMode = "retail" | "restaurant" | "cafe";

export function posModeFromBusinessMode(mode?: string): PosMode {
  if (mode === "restaurant") return "restaurant";
  if (mode === "cafe") return "cafe";
  return "retail";
}

export const POS_MODE_ROUTE: Record<PosMode, string> = {
  retail: "/pos/retail",
  restaurant: "/pos/restaurant",
  cafe: "/pos/cafe",
};