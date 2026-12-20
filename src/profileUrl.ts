const USERNAME_RE = /^[A-Za-z0-9_-]{2,20}$/;

export function isAnilistProfileUrl(raw: string): boolean {
  const input = raw.trim();
  if (!input) return false;

  try {
    const withProtocol = /^https?:\/\//i.test(input) ? input : `https://${input}`;
    const url = new URL(withProtocol);
    if (!/(^|\.)anilist\.co$/i.test(url.hostname)) return false;
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts[0]?.toLowerCase() !== "user" || !parts[1]) return false;
    const username = decodeURIComponent(parts[1]).replace(/\/+$/, "").trim();
    return USERNAME_RE.test(username);
  } catch {
    return false;
  }
}
