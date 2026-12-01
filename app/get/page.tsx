import type { Metadata } from "next";
import { headers } from "next/headers";
import { GetApp } from "@/components/get-app";
import { detectKind, type DeviceKind } from "@/lib/device";

export const metadata: Metadata = {
  title: "Get the app",
  description: "Install SlabVault on an Android phone, or add it to the home screen in your browser.",
  alternates: { canonical: "/get" },
};

export default async function GetPage() {
  const agent = (await headers()).get("user-agent") ?? "";
  const initialKind: DeviceKind = detectKind(agent);
  return <GetApp initialKind={initialKind} />;
}
