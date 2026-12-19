import { useMemo, useState, type FormEvent } from "react";
import type { ProfileSummary, Recommendation, RecommendResponse } from "./types";

const EXAMPLE = "Karugy";

function formatLabel(format: string | null): string {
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

function metaLine(item: Recommendation): string {
  const parts = [
    item.meanScore != null ? `${item.meanScore}%` : null,
    item.year ? String(item.year) : null,
    formatLabel(item.format),
    item.format !== "MOVIE" && item.episodes
      ? `${item.episodes} ep${item.episodes === 1 ? "" : "s"}`
      : null,
  ].filter(Boolean);
  return parts.join("  ·  ");
}

export default function App() {
  const [input, setInput] = useState("");
  const [count, setCount] = useState<1 | 2>(2);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<ProfileSummary | null>(null);
  const [recs, setRecs] = useState<Recommendation[]>([]);
  const [seenIds, setSeenIds] = useState<number[]>([]);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [revealKey, setRevealKey] = useState(0);

  const canRoll = Boolean(profile) && !loading;
  const heading = useMemo(() => {
    if (!profile) return "Find the next anime that fits.";
    return `Tonight’s picks for ${profile.name}`;
  }, [profile]);

  async function roll(nextInput: string, excludeIds: number[], nextCount: 1 | 2) {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          input: nextInput,
          count: nextCount,
          excludeIds,
        }),
      });
      const payload = (await response.json()) as RecommendResponse & {
        error?: { message: string };
      };
      if (!response.ok) {
        throw new Error(payload.error?.message || "Could not load recommendations.");
      }
      setProfile(payload.profile);
      setRecs(payload.recommendations);
      setRemaining(payload.remaining);
      setSeenIds((prev) => [
        ...prev,
        ...payload.recommendations.map((item) => item.id),
      ]);
      setRevealKey((key) => key + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load recommendations.");
    } finally {
      setLoading(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const value = input.trim();
    if (!value) {
      setError("Paste an AniList profile URL or username.");
      return;
    }
    setSeenIds([]);
    setProfile(null);
    setRecs([]);
    void roll(value, [], count);
  }

  function onExample() {
    setInput(`https://anilist.co/user/${EXAMPLE}/`);
    setSeenIds([]);
    setProfile(null);
    setRecs([]);
    void roll(EXAMPLE, [], count);
  }

  function onRollAgain() {
    if (!profile) return;
    void roll(profile.name, seenIds, count);
  }

  return (
    <div className="page">
      <div className="grain" aria-hidden="true" />
      <header className="hero">
        <p className="eyebrow">AniList taste reader</p>
        <h1>Taste Roll</h1>
        <p className="lede">
          Paste a public AniList profile. We read the list, weigh the favorites,
          and deal one or two unseen titles that actually match.
        </p>
      </header>

      <form className="panel" onSubmit={onSubmit}>
        <label className="field-label" htmlFor="profile">
          Profile URL or username
        </label>
        <div className="input-row">
          <input
            id="profile"
            name="profile"
            autoComplete="off"
            spellCheck={false}
            placeholder="https://anilist.co/user/Karugy/"
            value={input}
            onChange={(event) => setInput(event.target.value)}
          />
          <button className="primary" type="submit" disabled={loading}>
            {loading ? "Reading list…" : "Recommend"}
          </button>
        </div>

        <div className="toolbar">
          <button className="chip" type="button" onClick={onExample} disabled={loading}>
            Try Karugy
          </button>
          <div className="count-toggle" role="group" aria-label="How many recommendations">
            <button
              type="button"
              className={count === 1 ? "on" : ""}
              onClick={() => setCount(1)}
            >
              1 pick
            </button>
            <button
              type="button"
              className={count === 2 ? "on" : ""}
              onClick={() => setCount(2)}
            >
              2 picks
            </button>
          </div>
        </div>
      </form>

      {error ? (
        <div className="banner error" role="alert">
          {error}
        </div>
      ) : null}

      {loading ? (
        <section className="status" aria-live="polite">
          <div className="pulse" />
          <p>Analyzing the profile, favorites, and full anime list…</p>
          <div className="skeleton-grid">
            <div className="skeleton-card" />
            {count === 2 ? <div className="skeleton-card" /> : null}
          </div>
        </section>
      ) : null}

      {profile && !loading ? (
        <section className="taste" aria-label="Taste summary">
          {profile.avatar ? (
            <img src={profile.avatar} alt="" className="avatar" />
          ) : (
            <div className="avatar fallback" />
          )}
          <div className="taste-copy">
            <a href={profile.siteUrl} target="_blank" rel="noreferrer">
              {profile.name}
            </a>
            <p>
              {profile.animeCount} anime
              {profile.meanScore != null ? ` · mean ${profile.meanScore}` : ""}
            </p>
          </div>
          <div className="pills">
            {profile.topGenres.map((genre) => (
              <span key={genre}>{genre}</span>
            ))}
          </div>
        </section>
      ) : null}

      {recs.length > 0 && !loading ? (
        <section className="results" key={revealKey}>
          <div className="results-head">
            <h2>{heading}</h2>
            <button
              className="roll"
              type="button"
              onClick={onRollAgain}
              disabled={!canRoll}
            >
              Roll Again
            </button>
          </div>
          <div className={`cards ${recs.length === 1 ? "single" : ""}`}>
            {recs.map((item, index) => (
              <article
                className="card"
                key={item.id}
                style={{
                  animationDelay: `${index * 90}ms`,
                  ["--accent" as string]: item.coverColor || "#d7b07a",
                }}
              >
                <div className="cover-wrap">
                  {item.coverImage ? (
                    <img src={item.coverImage} alt="" />
                  ) : (
                    <div className="cover-fallback" />
                  )}
                </div>
                <div className="card-body">
                  <p className="meta">{metaLine(item)}</p>
                  <h3>{item.title}</h3>
                  {item.romaji && item.english && item.romaji !== item.english ? (
                    <p className="romaji">{item.romaji}</p>
                  ) : null}
                  <div className="genres">
                    {item.genres.slice(0, 5).map((genre) => (
                      <span key={genre}>{genre}</span>
                    ))}
                  </div>
                  {item.synopsis ? <p className="synopsis">{item.synopsis}</p> : null}
                  <p className="why">
                    <span>Why this fits you</span>
                    {item.why}
                  </p>
                  <a
                    className="anilist-link"
                    href={item.siteUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View on AniList
                  </a>
                </div>
              </article>
            ))}
          </div>
          {remaining != null ? (
            <p className="footnote">
              {remaining} more unseen matches still in the pool for this profile.
            </p>
          ) : null}
        </section>
      ) : null}

      <footer>
        Data from the public AniList GraphQL API. Already-listed titles are left out.
      </footer>
    </div>
  );
}
