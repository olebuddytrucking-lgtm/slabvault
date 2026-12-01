export type DeviceKind = "android" | "ios" | "desktop";

export function detectKind(agent: string, touchPoints?: number, platform?: string): DeviceKind {
  const appleMobile = /iPad|iPhone|iPod/.test(agent);
  const ipadDesktop = platform === "MacIntel" && (touchPoints ?? 0) > 1;
  if (appleMobile || ipadDesktop) return "ios";
  if (/Android/i.test(agent)) return "android";
  return "desktop";
}
