import { useMemo, useState, type FormEvent } from "react";
import SiteNav from "./SiteNav";
import type {
  PopularResponse,
  ProfileSummary,
  Recommendation,
  RecommendResponse,
} from "./types";

const EXAMPLE = "Karugy";
const CURRENT_YEAR = 2026;
const GENRES = [
  "Action",
  "Adventure",
  "Comedy",
  "Drama",
  "Fantasy",
  "Horror",
  "Mecha",
  "Music",
  "Mystery",
  "Psychological",
  "Romance",
  "Sci-Fi",
  "Slice of Life",
  "Sports",
  "Supernatural",
  "Thriller",
];
const TOPIC_CHIPS = ["Isekai", "Time Travel", "Martial Arts", "Historical"];
const YEARS = Array.from({ length: CURRENT_YEAR - 1939 }, (_, index) => CURRENT_YEAR - index);

type YearChoice = "any" | "recent" | `${number}`;
type ViewMode = "taste" | "random" | "popular";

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

function episodeOrAiring(item: Recommendation): string | null {
  if (item.airing) {
    if (item.format === "MOVIE" && /^\d+\s*eps?$/i.test(item.airing.trim())) {
      return null;
    }
    return item.airing;
  }
  if (item.format === "MOVIE" || !item.episodes) return null;
  return `${item.episodes} ep${item.episodes === 1 ? "" : "s"}`;
}

function metaLine(item: Recommendation): string {
  const parts = [
    item.meanScore != null ? `${item.meanScore}%` : null,
    item.year ? String(item.year) : null,
    formatLabel(item.format),
    episodeOrAiring(item),
  ].filter(Boolean);
  return parts.join("  ·  ");
}

function yearPayload(choice: YearChoice): string | number {
  if (choice === "any" || choice === "recent") return choice;
  return Number(choice);
}

function DiceIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="dice-icon">
      <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
      <circle cx="8.2" cy="8.2" r="1.15" />
      <circle cx="15.8" cy="8.2" r="1.15" />
      <circle cx="12" cy="12" r="1.15" />
      <circle cx="8.2" cy="15.8" r="1.15" />
      <circle cx="15.8" cy="15.8" r="1.15" />
    </svg>
  );
}

export default function App() {
  const [input, setInput] = useState("");
  const [count, setCount] = useState<1 | 2>(2);
  const [yearChoice, setYearChoice] = useState<YearChoice>("any");
  const [genres, setGenres] = useState<string[]>([]);
  const [topics, setTopics] = useState<string[]>([]);
  const [topicDraft, setTopicDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [diceRolling, setDiceRolling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emptyMessage, setEmptyMessage] = useState<string | null>(null);
  const [profile, setProfile] = useState<ProfileSummary | null>(null);
  const [recs, setRecs] = useState<Recommendation[]>([]);
  const [popular, setPopular] = useState<Recommendation[]>([]);
  const [seenIds, setSeenIds] = useState<number[]>([]);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [revealKey, setRevealKey] = useState(0);
  const [view, setView] = useState<ViewMode>("taste");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const specificYear = yearChoice !== "any" && yearChoice !== "recent";
  const filtersActive = yearChoice !== "any" || genres.length > 0 || topics.length > 0;

  const heading = useMemo(() => {
    if (view === "random") return "Random pick";
    if (view === "popular") return "Trending now";
    if (!profile) return "Tonight’s picks";
    return `Tonight’s picks for ${profile.name}`;
  }, [profile, view]);

  const filterSummary = useMemo(() => {
    const parts: string[] = [];
    if (yearChoice === "recent") parts.push("Last year");
    else if (specificYear) parts.push(yearChoice);
    if (genres.length > 0) parts.push(genres.join(" / "));
    if (topics.length > 0) parts.push(topics.join(" / "));
    return parts.join(" · ");
  }, [genres, specificYear, topics, yearChoice]);

  function resetRollMemory() {
    setSeenIds([]);
  }

  function toggleGenre(genre: string) {
    setGenres((current) =>
      current.includes(genre) ? current.filter((item) => item !== genre) : [...current, genre],
    );
    resetRollMemory();
  }

  function addTopic(raw: string) {
    const value = raw.trim();
    if (!value) return;
    setTopics((current) =>
      current.some((item) => item.toLowerCase() === value.toLowerCase())
        ? current
        : [...current, value].slice(0, 5),
    );
    setTopicDraft("");
    resetRollMemory();
  }

  async function roll(
    nextInput: string,
    excludeIds: number[],
    nextCount: 1 | 2,
    mode: "taste" | "random" = "taste",
  ) {
    setLoading(true);
    setError(null);
    setEmptyMessage(null);
    setPopular([]);
    setView(mode);
    try {
      const response = await fetch(mode === "random" ? "/api/random" : "/api/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          input: nextInput,
          count: nextCount,
          excludeIds,
          yearFilter: yearPayload(yearChoice),
          genres,
          topics,
          mode,
        }),
      });
      const payload = (await response.json()) as RecommendResponse & {
        error?: { message: string };
      };
      if (!response.ok) {
        throw new Error(payload.error?.message || "Could not load recommendations.");
      }
      setView(mode);
      setProfile(payload.profile);
      setRecs(payload.recommendations);
      setRemaining(payload.remaining);
      setEmptyMessage(
        payload.recommendations.length === 0
          ? payload.emptyMessage || "No unseen titles matched those filters."
          : null,
      );
      setSeenIds((prev) => [
        ...prev,
        ...payload.recommendations.map((item) => item.id),
      ]);
      setRevealKey((key) => key + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load recommendations.");
    } finally {
      setLoading(false);
      setDiceRolling(false);
    }
  }

  async function loadPopular() {
    setLoading(true);
    setError(null);
    setEmptyMessage(null);
    setRecs([]);
    setPopular([]);
    setView("popular");
    try {
      const response = await fetch("/api/popular", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          yearFilter: yearPayload(yearChoice),
          genres,
          topics,
        }),
      });
      const payload = (await response.json()) as PopularResponse & {
        error?: { message: string };
      };
      if (!response.ok) {
        throw new Error(payload.error?.message || "Could not load trending anime.");
      }
      setView("popular");
      setPopular(payload.items);
      setEmptyMessage(
        payload.items.length === 0
          ? "Nothing trending matched those filters. Try another genre or year."
          : null,
      );
      setRevealKey((key) => key + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load trending anime.");
    } finally {
      setLoading(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const value = input.trim();
    if (!value) {
      setError("Paste an AniList profile URL or username.");
      setEmptyMessage(null);
      setRecs([]);
      setPopular([]);
      setProfile(null);
      setView("taste");
      return;
    }
    setSeenIds([]);
    setProfile(null);
    setRecs([]);
    setEmptyMessage(null);
    void roll(value, [], count, "taste");
  }

  function onExample() {
    setInput(`https://anilist.co/user/${EXAMPLE}/`);
    setSeenIds([]);
    setProfile(null);
    setRecs([]);
    setEmptyMessage(null);
    void roll(EXAMPLE, [], count, "taste");
  }

  function onRollAgain() {
    if (view === "random") {
      void roll(input.trim(), seenIds, 1, "random");
      return;
    }
    if (!profile) return;
    void roll(profile.name, seenIds, count, "taste");
  }

  function onDice() {
    setDiceRolling(true);
    void roll(input.trim(), seenIds, 1, "random");
  }

  return (
    <div className="page">
      <div className="grain" aria-hidden="true" />
      <SiteNav />
      <header className="hero">
        <p className="eyebrow">AniList taste reader</p>
        <h1>Taste Roll</h1>
        <p className="lede">
          Paste a public AniList profile for a personal pick, roll the dice for
          something random, or see what people are watching now.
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
            {loading && view === "taste" ? "Reading list…" : "Recommend"}
          </button>
        </div>
        <div className="helper-row">
          <button className="chip example" type="button" onClick={onExample} disabled={loading}>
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

        <div className="mode-row">
          <button
            className={`mode-btn dice ${diceRolling ? "rolling" : ""} ${view === "random" ? "on" : ""}`}
            type="button"
            onClick={onDice}
            disabled={loading}
          >
            <DiceIcon />
            Random Dice
          </button>
          <button
            className={`mode-btn ${view === "popular" ? "on" : ""}`}
            type="button"
            onClick={() => void loadPopular()}
            disabled={loading}
          >
            Popular Now
          </button>
          <button
            className={`mode-btn ${filtersOpen || filtersActive ? "on" : ""}`}
            type="button"
            aria-expanded={filtersOpen}
            aria-controls="recommender-filters"
            onClick={() => setFiltersOpen((open) => !open)}
          >
            {filtersOpen ? "Hide filters" : "Filters"}
            {filtersActive ? " · on" : ""}
          </button>
        </div>

        {filtersOpen ? (
        <div className="filters" id="recommender-filters">
          <div className="filter-block">
            <div className="filter-head">
              <p className="field-label">Release year</p>
              {filtersActive ? <p className="filter-summary">{filterSummary}</p> : null}
            </div>
            <div className="year-row">
              <div className="count-toggle" role="group" aria-label="Release year">
                <button
                  type="button"
                  className={yearChoice === "any" ? "on" : ""}
                  onClick={() => {
                    setYearChoice("any");
                    resetRollMemory();
                  }}
                >
                  Any year
                </button>
                <button
                  type="button"
                  className={yearChoice === "recent" ? "on" : ""}
                  title="Titles from the last 12 months, including 2025 and 2026"
                  onClick={() => {
                    setYearChoice("recent");
                    resetRollMemory();
                  }}
                >
                  Last year
                </button>
              </div>
              <label className={`year-select ${specificYear ? "on" : ""}`}>
                <span className="sr-only">Specific release year</span>
                <select
                  value={specificYear ? yearChoice : ""}
                  onChange={(event) => {
                    const value = event.target.value;
                    setYearChoice(value ? (value as YearChoice) : "any");
                    resetRollMemory();
                  }}
                >
                  <option value="">Specific year</option>
                  {YEARS.map((year) => (
                    <option key={year} value={year}>
                      {year}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <div className="filter-block">
            <p className="field-label">Genre</p>
            <div className="chip-wrap" role="group" aria-label="Genre">
              <button
                type="button"
                className={`chip ${genres.length === 0 ? "on" : ""}`}
                aria-pressed={genres.length === 0}
                onClick={() => {
                  setGenres([]);
                  resetRollMemory();
                }}
              >
                Any
              </button>
              {GENRES.map((genre) => (
                <button
                  key={genre}
                  type="button"
                  className={`chip ${genres.includes(genre) ? "on" : ""}`}
                  aria-pressed={genres.includes(genre)}
                  onClick={() => toggleGenre(genre)}
                >
                  {genre}
                </button>
              ))}
            </div>
          </div>

          <div className="filter-block">
            <p className="field-label">Topic</p>
            <div className="topic-row">
              <input
                value={topicDraft}
                onChange={(event) => setTopicDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addTopic(topicDraft);
                  }
                }}
                placeholder="Optional tag, like Isekai"
                aria-label="AniList tag or topic"
              />
              <button className="chip add-topic" type="button" onClick={() => addTopic(topicDraft)}>
                Add
              </button>
            </div>
            <div className="chip-wrap">
              {TOPIC_CHIPS.map((topic) => (
                <button
                  key={topic}
                  type="button"
                  className={`chip quiet ${topics.includes(topic) ? "on" : ""}`}
                  aria-pressed={topics.includes(topic)}
                  onClick={() => {
                    if (topics.includes(topic)) {
                      setTopics((current) => current.filter((item) => item !== topic));
                      resetRollMemory();
                      return;
                    }
                    addTopic(topic);
                  }}
                >
                  {topic}
                </button>
              ))}
              {topics
                .filter((topic) => !TOPIC_CHIPS.includes(topic))
                .map((topic) => (
                  <button
                    key={topic}
                    type="button"
                    className="chip on"
                    onClick={() => {
                      setTopics((current) => current.filter((item) => item !== topic));
                      resetRollMemory();
                    }}
                  >
                    {topic} ×
                  </button>
                ))}
            </div>
          </div>
        </div>
        ) : null}
      </form>

      {error ? (
        <div className="banner error" role="alert">
          {error}
        </div>
      ) : null}

      {loading ? (
        <section className="status" aria-live="polite">
          <div className="pulse" />
          <p>
            {view === "popular"
              ? "Loading what’s trending on AniList…"
              : diceRolling
                ? "Rolling a random anime…"
                : "Analyzing the profile, favorites, and full anime list…"}
          </p>
          {view === "popular" ? (
            <div className="popular-grid">
              {Array.from({ length: 8 }, (_, index) => (
                <div className="skeleton-poster" key={index} />
              ))}
            </div>
          ) : (
            <div className={`skeleton-grid ${view === "random" || count === 1 ? "single" : ""}`}>
              <div className="skeleton-card" />
              {view !== "random" && count === 2 ? <div className="skeleton-card" /> : null}
            </div>
          )}
        </section>
      ) : null}

      {profile && view === "taste" && !loading ? (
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

      {emptyMessage && !loading ? (
        <div className="banner empty" role="status">
          {emptyMessage}
        </div>
      ) : null}

      {recs.length > 0 && !loading ? (
        <section className="results" key={revealKey}>
          <div className="results-head">
            <h2>{heading}</h2>
            <button
              className="roll"
              type="button"
              onClick={onRollAgain}
              disabled={loading || (view === "taste" && !profile)}
            >
              {view === "random" ? "Roll Dice Again" : "Roll Again"}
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
                    <span>{view === "taste" ? "Why this fits you" : "Random dice"}</span>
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
          {remaining != null && view === "taste" ? (
            <p className="footnote">
              {remaining} more unseen matches still in the pool for this profile.
            </p>
          ) : null}
        </section>
      ) : null}

      {popular.length > 0 && !loading ? (
        <section className="results" key={`popular-${revealKey}`}>
          <div className="results-head">
            <h2>{heading}</h2>
            <button
              className="roll"
              type="button"
              onClick={() => void loadPopular()}
              disabled={loading}
            >
              Refresh
            </button>
          </div>
          <div className="popular-grid">
            {popular.map((item, index) => (
              <article
                className="popular-card"
                key={item.id}
                style={{ animationDelay: `${index * 40}ms` }}
              >
                <div className="popular-cover">
                  {item.coverImage ? <img src={item.coverImage} alt="" /> : null}
                </div>
                <div className="popular-body">
                  <p className="meta">{metaLine(item)}</p>
                  <h3>{item.title}</h3>
                  <div className="genres">
                    {item.genres.slice(0, 3).map((genre) => (
                      <span key={genre}>{genre}</span>
                    ))}
                  </div>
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
        </section>
      ) : null}
    </div>
  );
}
