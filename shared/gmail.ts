/**
 * Gmail answers https://mail.google.com/mail/u/<email>/#… with "Temporary Error (404)". It still
 * accepts the account as `?authuser=<email>`, then switches accounts and redirects to /mail/u/<n>/.
 * The numeric /mail/u/<n>/ form also works but is left alone; its index shifts as accounts change.
 */
const EMAIL_PATH = /^https?:\/\/mail\.google\.com\/mail\/u\/([^/?#]+)\/?(\?[^#]*)?(#.*)?$/i;

/** Rewrites an email-in-path Gmail link to the authuser form. Every other URL comes back unchanged. */
export function normalizeGmailUrl(url: string): string {
  const match = EMAIL_PATH.exec(url);
  if (!match) return url;
  let account: string;
  try {
    account = decodeURIComponent(match[1]!);
  } catch {
    return url;
  }
  if (!account.includes("@")) return url;
  const params = new URLSearchParams(match[2] ?? "");
  params.set("authuser", account);
  return `https://mail.google.com/mail/?${params.toString()}${match[3] ?? ""}`;
}
