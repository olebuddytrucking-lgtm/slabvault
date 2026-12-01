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
    assert.match(page, /completed within 30 days/);
    assert.match(page, /1 hour on our current Hobby plan/);
    assert.match(page, /1 day on our current Free plan/);
    assert.match(page, /Auth audit logs: 24 hours/);
    assert.match(page, /Sentry does not store IP addresses/);
    assert.match(page, /Prevent storing of IP addresses/);
    assert.doesNotMatch(page, /unless their .{0,80}Prevent storing/);
    assert.match(page, /Delete individual items without deleting your account/);
    assert.match(page, /choose <em>Remove<\/em>/);
    assert.match(page, /choose <em>Delete note<\/em>/);
    assert.match(page, /keeps the slab/);
    assert.match(page, /Play tester waitlist/);
    assert.match(page, /Grade Check waitlist/);
    assert.match(page, /href="\/get"/);
    assert.doesNotMatch(page, /isTwaServer|useTwa|hidePurchase/);
    assert.doesNotMatch(page, /Server logs[^.]{0,80}30 days/);
    assert.doesNotMatch(page, /[Ss]ettings.{0,80}[Ww]aitlist/);
    assert.doesNotMatch(page, /no in-app way today to clear a note/);
    assert.doesNotMatch(page, /ask us to remove a note/);
    assert.match(privacy, /href="\/delete-account"/);
    assert.match(privacy, /play_testers_waitlist|Play tester waitlist/);
    assert.match(privacy, /cost basis/i);
    assert.match(privacy, /runtime logs are kept for 1 hour/);
    assert.match(privacy, /kept for 1 day on our current Free plan/);
    assert.match(privacy, /Auth audit logs are kept for 24 hours/);
    assert.match(privacy, /stores the IP address on your login session/);
    assert.match(privacy, /Sentry does not store IP addresses/);
    assert.match(privacy, /Prevent storing of IP addresses/);
    assert.doesNotMatch(privacy, /unless their .{0,80}Prevent storing/);
    assert.match(privacy, /choose <em>Delete note<\/em>/);
    assert.match(privacy, /without deleting your account/);
    assert.doesNotMatch(privacy, /no in-app way today to clear a note/);
    assert.doesNotMatch(privacy, /ask us to remove a note/);
    assert.doesNotMatch(privacy, /kept for 30 days and then deleted/);
    assert.match(footer, /\/delete-account/);
  });
});
