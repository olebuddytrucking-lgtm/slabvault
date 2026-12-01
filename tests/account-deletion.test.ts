import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  EMAIL_WAITLIST_TABLES,
  deleteWaitlistRowsForAccount,
  type WaitlistAdmin,
} from "../lib/services/account-deletion-shared";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

type Call = { table: string; column: string; value: string };

function mockAdmin(opts?: { errorFor?: { table: string; message: string } }): { admin: WaitlistAdmin; calls: Call[] } {
  const calls: Call[] = [];
  const admin: WaitlistAdmin = {
    from(table: string) {
      return {
        delete() {
          return {
            eq(column: string, value: string) {
              calls.push({ table, column, value });
              if (opts?.errorFor && opts.errorFor.table === table) {
                return Promise.resolve({ error: { message: opts.errorFor.message } });
              }
              return Promise.resolve({ error: null });
            },
          };
        },
      };
    },
  };
  return { admin, calls };
}

describe("deleteWaitlistRowsForAccount", () => {
  it("clears Grade Check rows by user id and both waitlists by email", async () => {
    const { admin, calls } = mockAdmin();
    await deleteWaitlistRowsForAccount(admin, { userId: "user-1", email: "  Ava@Example.COM " });
    assert.deepEqual(calls, [
      { table: "grade_check_waitlist", column: "user_id", value: "user-1" },
      { table: "grade_check_waitlist", column: "email", value: "ava@example.com" },
      { table: "play_testers_waitlist", column: "email", value: "ava@example.com" },
    ]);
    assert.deepEqual([...EMAIL_WAITLIST_TABLES], ["grade_check_waitlist", "play_testers_waitlist"]);
  });

  it("still removes Grade Check rows by user id when the account has no email", async () => {
    const { admin, calls } = mockAdmin();
    await deleteWaitlistRowsForAccount(admin, { userId: "user-2", email: "  " });
    assert.deepEqual(calls, [{ table: "grade_check_waitlist", column: "user_id", value: "user-2" }]);
  });

  it("ignores a waitlist table that has not been migrated yet", async () => {
    const { admin, calls } = mockAdmin({
      errorFor: { table: "play_testers_waitlist", message: "Could not find the table 'public.play_testers_waitlist' in the schema cache" },
    });
    await deleteWaitlistRowsForAccount(admin, { userId: "user-3", email: "tester@example.com" });
    assert.equal(calls.length, 3);
  });

  it("throws when a waitlist delete fails for another reason", async () => {
    const { admin } = mockAdmin({ errorFor: { table: "grade_check_waitlist", message: "permission denied" } });
    await assert.rejects(
      () => deleteWaitlistRowsForAccount(admin, { userId: "user-4", email: "tester@example.com" }),
      /Couldn't delete waitlist entry: permission denied/,
    );
  });
});

describe("deletion docs and public page", () => {
  it("tells privacy@ handlers to remove the same waitlist rows", () => {
    const shared = readFileSync(join(root, "lib/services/account-deletion-shared.ts"), "utf8");
    const readme = readFileSync(join(root, "README.md"), "utf8");
    assert.match(shared, /privacy@getslabvault.com/);
    assert.match(shared, /play_testers_waitlist/);
    assert.match(readme, /privacy@/);
    assert.match(readme, /play_testers_waitlist/);
    assert.match(readme, /grade_check_waitlist/);
  });

  it("publishes a signed-out /delete-account page and links it from privacy and the footer", () => {
    const page = readFileSync(join(root, "app/delete-account/page.tsx"), "utf8");
    const privacy = readFileSync(join(root, "app/privacy/page.tsx"), "utf8");
    const footer = readFileSync(join(root, "components/home/Footer.tsx"), "utf8");
    assert.match(page, /Delete my account/);
    assert.match(page, /PRIVACY_EMAIL/);
    assert.match(page, /30 days/);
    assert.doesNotMatch(page, /isTwaServer|useTwa|hidePurchase/);
    assert.match(privacy, /href="\/delete-account"/);
    assert.match(privacy, /play_testers_waitlist|Play tester waitlist/);
    assert.match(privacy, /cost basis/i);
    assert.match(footer, /\/delete-account/);
  });
});
