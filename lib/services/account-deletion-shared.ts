/**
 * Waitlist cleanup used by self-serve account deletion and by manual
 * privacy@getslabvault.com requests (subject: "Delete my account").
 *
 * There is no separate admin helper. When handling a privacy@ request,
 * delete the same waitlist rows for the account email (and, if known,
 * grade_check_waitlist rows for the user id) as deleteWaitlistRowsForAccount.
 *
 * play_testers_waitlist (migration 007) is email-only.
 * grade_check_waitlist (migration 006) has user_id and email.
 */

export const EMAIL_WAITLIST_TABLES = ["grade_check_waitlist", "play_testers_waitlist"] as const;

const MISSING_TABLE = /does not exist|schema cache/i;

export interface WaitlistAdmin {
  from: (table: string) => {
    delete: () => {
      eq: (column: string, value: string) => PromiseLike<{ error: { message: string } | null }>;
    };
  };
}

/**
 * Removes Grade Check and Play tester waitlist rows for this account.
 * Missing tables (migration not applied yet) are ignored.
 */
export async function deleteWaitlistRowsForAccount(
  admin: WaitlistAdmin,
  opts: { userId: string; email?: string | null },
): Promise<void> {
  const email = opts.email?.trim().toLowerCase() ?? "";

  {
    const { error } = await admin.from("grade_check_waitlist").delete().eq("user_id", opts.userId);
    if (error && !MISSING_TABLE.test(error.message)) {
      throw new Error(`Couldn't delete waitlist entry: ${error.message}`);
    }
  }

  if (!email) return;

  for (const table of EMAIL_WAITLIST_TABLES) {
    const { error } = await admin.from(table).delete().eq("email", email);
    if (error && !MISSING_TABLE.test(error.message)) {
      throw new Error(`Couldn't delete waitlist entry: ${error.message}`);
    }
  }
}
