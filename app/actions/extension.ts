"use server";

import { z } from "zod";
import { requireSession } from "@/lib/data";
import { generateExtensionToken } from "@/lib/extension-auth";
import { errorMessage } from "@/lib/utils";
import type { ActionResult, ExtensionToken } from "@/types/database";

const MAX_TOKENS = 5;

export async function listExtensionTokens(): Promise<ActionResult<ExtensionToken[]>> {
  try {
    const { store, userId } = await requireSession();
    return { ok: true, data: await store.listExtensionTokens(userId) };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/** Returns the plaintext token ONCE. Only its SHA-256 hash is stored. */
export async function createExtensionToken(label?: string): Promise<ActionResult<{ token: string; record: ExtensionToken }>> {
  const parsed = z.string().trim().min(1).max(60).optional().safeParse(label);
  if (!parsed.success) return { ok: false, error: "Label must be 1–60 characters." };
  try {
    const { store, userId } = await requireSession();
    const existing = await store.listExtensionTokens(userId);
    if (existing.length >= MAX_TOKENS) return { ok: false, error: `You can have ${MAX_TOKENS} active tokens. Revoke one first.` };
    const { token, hash, hint } = generateExtensionToken();
    const record = await store.createExtensionToken(userId, hash, hint, parsed.data ?? "Chrome extension");
    return { ok: true, data: { token, record } };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function revokeExtensionToken(tokenId: string): Promise<ActionResult<{ revoked: boolean }>> {
  if (!z.string().uuid().safeParse(tokenId).success) return { ok: false, error: "Invalid token id" };
  try {
    const { store, userId } = await requireSession();
    const revoked = await store.revokeExtensionToken(userId, tokenId);
    return revoked ? { ok: true, data: { revoked } } : { ok: false, error: "Token not found" };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
