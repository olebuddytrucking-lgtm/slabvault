import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { clearUserSlabNote } from "../lib/services/slab-notes";
import type { SlabPatch, DataStore } from "../lib/data/store";
import type { UserSlab } from "../types/database";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function slab(overrides: Partial<UserSlab> & { id: string; user_id: string }): UserSlab {
  return {
    cert_number: "123",
    grader: "PSA",
    title: "Demo",
    vault_location: "physical",
    cost_basis: 100,
    acquired_date: null,
    notes: "Keep this?",
    my_value: 150,
    card_spec_id: "spec-1",
    front_image_url: null,
    back_image_url: null,
    created_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  } as UserSlab;
}

function mockStore(rows: UserSlab[]) {
  const calls: { userId: string; slabId: string; patch: SlabPatch }[] = [];
  const store: Pick<DataStore, "updateUserSlab"> = {
    async updateUserSlab(userId, slabId, patch) {
      calls.push({ userId, slabId, patch });
      const row = rows.find((r) => r.id === slabId && r.user_id === userId);
      if (!row) return null;
      Object.assign(row, patch);
      return { ...row };
    },
  };
  return { store, calls, rows };
}

describe("clearUserSlabNote", () => {
  it("clears only the notes field on the owner's slab and keeps the slab", async () => {
    const mine = slab({ id: "s1", user_id: "user-1", notes: "Pulled from a show", cost_basis: 42, my_value: 90 });
    const { store, calls, rows } = mockStore([mine]);
    const result = await clearUserSlabNote(store, "user-1", "s1");
    assert.deepEqual(result, { cleared: true });
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], { userId: "user-1", slabId: "s1", patch: { notes: null } });
    assert.equal(rows.length, 1);
    assert.equal(rows[0]!.notes, null);
    assert.equal(rows[0]!.cost_basis, 42);
    assert.equal(rows[0]!.my_value, 90);
    assert.equal(rows[0]!.id, "s1");
  });

  it("does not change another user's slab", async () => {
    const other = slab({ id: "s2", user_id: "user-2", notes: "Someone else's note" });
    const { store, calls, rows } = mockStore([other]);
    const result = await clearUserSlabNote(store, "user-1", "s2");
    assert.deepEqual(result, { cleared: false });
    assert.equal(calls[0]?.userId, "user-1");
    assert.equal(rows[0]!.notes, "Someone else's note");
  });
});

describe("note deletion is wired into the drawer and the delete-note action", () => {
  it("exposes a confirm + Delete note control that calls deleteSlabNote", () => {
    const drawer = readFileSync(join(root, "components/dashboard/SlabDetailDrawer.tsx"), "utf8");
    const actions = readFileSync(join(root, "app/actions/slabs.ts"), "utf8");
    assert.match(drawer, /deleteSlabNote/);
    assert.match(drawer, /Delete note/);
    assert.match(drawer, /Delete this note\? The slab will stay in your collection/);
    assert.match(drawer, /run\(\(\) => deleteSlabNote\(slab\.id\)/);
    assert.match(actions, /export async function deleteSlabNote/);
    assert.match(actions, /clearUserSlabNote\(store, userId, parsed\.data\)/);
    assert.doesNotMatch(actions, /deleteUserSlab\(userId, parsed\.data\).{0,80}deleteSlabNote|deleteSlabNote[\s\S]*deleteUserSlab/);
  });
});
