export function displayTitle(title: {
  english?: string | null;
  romaji?: string | null;
}): string {
  return (title.english || title.romaji || "Untitled").trim();
}

export function stripHtml(input: string | null | undefined): string {
  if (!input) return "";
  return input
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#039;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

export function clipSynopsis(text: string, max = 280): string {
  if (text.length <= max) return text;
  const sliced = text.slice(0, max);
  const lastStop = Math.max(sliced.lastIndexOf(". "), sliced.lastIndexOf("! "), sliced.lastIndexOf("? "));
  if (lastStop > 140) return sliced.slice(0, lastStop + 1).trim();
  return `${sliced.replace(/\s+\S*$/, "").trim()}…`;
}

export function formatLabel(format: string | null | undefined): string {
  switch (format) {
    case "TV":
      return "TV";
    case "TV_SHORT":
      return "TV short";
    case "MOVIE":
      return "Movie";
    case "SPECIAL":
      return "Special";
    case "OVA":
      return "OVA";
    case "ONA":
      return "ONA";
    case "MUSIC":
      return "Music";
    default:
      return format ? format.replaceAll("_", " ") : "Anime";
  }
}

export function normalizeUserScore(score: number, format: string): number {
  if (!score) return 0;
  switch (format) {
    case "POINT_100":
      return score;
    case "POINT_10_DECIMAL":
    case "POINT_10":
      return score * 10;
    case "POINT_5":
      return score * 20;
    case "POINT_3":
      return score === 3 ? 85 : score === 2 ? 60 : 35;
    default:
      return score <= 10 ? score * 10 : score;
  }
}
