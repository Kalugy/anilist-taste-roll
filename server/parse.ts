const USERNAME_RE = /^[A-Za-z0-9_-]{2,20}$/;

export function parseAnilistUsername(raw: string): string {
  const input = raw.trim();
  if (!input) {
    throw Object.assign(new Error("Paste an AniList profile URL or username."), {
      status: 400,
      code: "EMPTY_INPUT",
    });
  }

  let candidate = input;

  try {
    const withProtocol = /^https?:\/\//i.test(input) ? input : `https://${input}`;
    const url = new URL(withProtocol);
    if (/(^|\.)anilist\.co$/i.test(url.hostname)) {
      const parts = url.pathname.split("/").filter(Boolean);
      const userIndex = parts.findIndex((part) => part.toLowerCase() === "user");
      if (userIndex >= 0 && parts[userIndex + 1]) {
        candidate = decodeURIComponent(parts[userIndex + 1]);
      }
    }
  } catch {
    // Bare usernames are not URLs; fall through.
  }

  candidate = candidate.replace(/^@/, "").replace(/\/+$/, "").trim();

  if (!USERNAME_RE.test(candidate)) {
    throw Object.assign(
      new Error("That does not look like an AniList username or profile URL."),
      { status: 400, code: "INVALID_INPUT" },
    );
  }

  return candidate;
}
