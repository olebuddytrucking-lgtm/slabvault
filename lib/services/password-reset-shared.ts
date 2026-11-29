/** Shared, isomorphic helpers for the password-reset flow (safe to import from tests). */

export const RESET_TOKEN_TTL_MINUTES = 60;

export function appUrlFrom(raw: string | undefined) {
  return (raw ?? "http://localhost:3000").replace(/\/$/, "");
}
export const GENERIC_RESET_MESSAGE =
  "If an account exists for that email, you'll get a reset link shortly.";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_NEXT = new Set(["/", "/reset-password"]);

export function normalizeEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) return null;
  return email;
}

export function safeNext(raw: string | null): string {
  if (!raw) return "/";
  try {
    const [path = "/", query] = raw.split("?");
    if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return "/";
    // The pricing page sends new sign-ups on to checkout for the plan they picked.
    if (path === "/checkout" && (query === "plan=pro" || query === "plan=flipper")) return `${path}?${query}`;
    return ALLOWED_NEXT.has(path) ? path : "/";
  } catch {
    return "/";
  }
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function renderResetEmail(resetUrl: string, ttlMinutes = RESET_TOKEN_TTL_MINUTES) {
  const subject = "Reset your SlabVault password";
  const html = `<!doctype html><html><body style="margin:0;background:#020617;font-family:Arial,Helvetica,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#020617;padding:24px 12px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
        <tr><td style="padding:0 0 16px 0;font-size:18px;font-weight:700;color:#10b981">SlabVault</td></tr>
        <tr><td style="padding:0 0 16px 0;font-size:14px;color:#cbd5e1;line-height:1.6">
          We received a request to reset the password for this email. The link below expires in ${ttlMinutes} minutes and can only be used once.
        </td></tr>
        <tr><td style="padding:0 0 20px 0">
          <a href="${esc(resetUrl)}" style="display:inline-block;background:#10b981;color:#022c22;padding:11px 18px;border-radius:8px;text-decoration:none;font-weight:700;font-size:14px">Set a new password</a>
        </td></tr>
        <tr><td style="padding:0;font-size:11px;color:#64748b;line-height:1.6">
          If you didn't ask for this, you can ignore this email. Your password will stay the same.
        </td></tr>
      </table>
    </td></tr>
  </table></body></html>`;
  const text = [
    "We received a request to reset the password for this email.",
    `This link expires in ${ttlMinutes} minutes and can only be used once:`,
    resetUrl,
    "",
    "If you didn't ask for this, you can ignore this email. Your password will stay the same.",
  ].join("\n");
  return { subject, html, text };
}
