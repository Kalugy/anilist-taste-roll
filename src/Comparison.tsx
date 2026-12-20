import { useMemo, useState, type FormEvent } from "react";
import SiteNav from "./SiteNav";
import { isAnilistProfileUrl } from "./profileUrl";
import type { CompareRatedTitle, CompareResponse } from "./types";

function scoreLabel(score: number) {
  return score > 0 ? `${score}` : "Unrated";
}

function RankedTitles({
  titles,
  nameOne,
  nameTwo,
}: {
  titles: CompareRatedTitle[];
  nameOne: string;
  nameTwo: string;
}) {
  if (titles.length === 0) return null;
  return (
    <ol className="ranked-list">
      {titles.map((item) => (
        <li key={item.id}>
          {item.coverImage ? <img src={item.coverImage} alt="" /> : <span />}
          <div>
            <strong>{item.title}</strong>
            <small>
              {nameOne} {scoreLabel(item.scoreOne)} · {nameTwo} {scoreLabel(item.scoreTwo)}
            </small>
          </div>
        </li>
      ))}
    </ol>
  );
}

export default function Comparison() {
  const [personOne, setPersonOne] = useState("");
  const [personTwo, setPersonTwo] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CompareResponse | null>(null);
  const [profile, setProfile] = useState("");
  const [otherUsername, setOtherUsername] = useState("");
  const [usernameLoading, setUsernameLoading] = useState(false);
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [usernameResult, setUsernameResult] = useState<CompareResponse | null>(null);

  const oneValid = isAnilistProfileUrl(personOne);
  const twoValid = isAnilistProfileUrl(personTwo);
  const canMatch = oneValid && twoValid && !loading;

  const oneHint = useMemo(() => {
    if (!personOne.trim() || oneValid) return null;
    return "Use a full AniList profile URL, like https://anilist.co/user/Karugy/.";
  }, [oneValid, personOne]);

  const twoHint = useMemo(() => {
    if (!personTwo.trim() || twoValid) return null;
    return "Use a full AniList profile URL, like https://anilist.co/user/Karugy/.";
  }, [personTwo, twoValid]);

  async function onMatch(event: FormEvent) {
    event.preventDefault();
    if (!oneValid || !twoValid) {
      setError("Both fields need a valid AniList profile URL before matching.");
      setResult(null);
      return;
    }

    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const response = await fetch("/api/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          personOne: personOne.trim(),
          personTwo: personTwo.trim(),
        }),
      });
      const payload = (await response.json()) as CompareResponse & {
        error?: { message: string };
      };
      if (!response.ok) {
        throw new Error(payload.error?.message || "Could not compare those profiles.");
      }
      setResult(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not compare those profiles.");
    } finally {
      setLoading(false);
    }
  }

  async function onUsernameCompare(event: FormEvent) {
    event.preventDefault();
    if (!profile.trim() || !otherUsername.trim()) {
      setUsernameError("Enter your profile and another AniList username.");
      setUsernameResult(null);
      return;
    }

    setUsernameLoading(true);
    setUsernameError(null);
    setUsernameResult(null);
    try {
      const response = await fetch("/api/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profile: profile.trim(),
          otherUsername: otherUsername.trim(),
        }),
      });
      const payload = (await response.json()) as CompareResponse & {
        error?: { message: string };
      };
      if (!response.ok) {
        throw new Error(payload.error?.message || "Could not compare those usernames.");
      }
      setUsernameResult(payload);
    } catch (err) {
      setUsernameError(
        err instanceof Error ? err.message : "Could not compare those usernames.",
      );
    } finally {
      setUsernameLoading(false);
    }
  }

  return (
    <div className="page">
      <div className="grain" aria-hidden="true" />
      <SiteNav />
      <header className="hero">
        <p className="eyebrow">AniList taste match</p>
        <h1>Compare with friends</h1>
        <p className="lede">
          Paste two public AniList profile links and see how much of your liked
          and completed anime overlaps.
        </p>
      </header>

      <form className="panel compare-panel" onSubmit={onMatch}>
        <div className="compare-fields">
          <label className="compare-field">
            <span className="field-label">Person one</span>
            <input
              value={personOne}
              onChange={(event) => setPersonOne(event.target.value)}
              placeholder="https://anilist.co/user/Karugy/"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={Boolean(oneHint)}
            />
            {oneHint ? <span className="field-hint">{oneHint}</span> : null}
          </label>
          <label className="compare-field">
            <span className="field-label">Person two</span>
            <input
              value={personTwo}
              onChange={(event) => setPersonTwo(event.target.value)}
              placeholder="https://anilist.co/user/Example/"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={Boolean(twoHint)}
            />
            {twoHint ? <span className="field-hint">{twoHint}</span> : null}
          </label>
        </div>
        <button className="primary match-btn" type="submit" disabled={!canMatch}>
          {loading ? "Comparing lists…" : "Match"}
        </button>
      </form>

      {error ? (
        <div className="banner error" role="alert">
          {error}
        </div>
      ) : null}

      {loading ? (
        <section className="status" aria-live="polite">
          <div className="pulse" />
          <p>Reading both anime lists…</p>
        </section>
      ) : null}

      {result && !loading ? (
        <section className="match-result" aria-live="polite">
          <p className="match-kicker">
            {result.personOne.name} and {result.personTwo.name}
          </p>
          <h2>{result.message}</h2>
          <p className="match-detail">
            {result.sharedCount} shared liked or completed titles out of{" "}
            {result.unionCount} unique titles across both lists.
          </p>
          <div className="match-people">
            <a href={result.personOne.siteUrl} target="_blank" rel="noreferrer">
              {result.personOne.avatar ? (
                <img src={result.personOne.avatar} alt="" />
              ) : null}
              <span>
                {result.personOne.name}
                <small>{result.personOne.likedOrCompleted} titles</small>
              </span>
            </a>
            <a href={result.personTwo.siteUrl} target="_blank" rel="noreferrer">
              {result.personTwo.avatar ? (
                <img src={result.personTwo.avatar} alt="" />
              ) : null}
              <span>
                {result.personTwo.name}
                <small>{result.personTwo.likedOrCompleted} titles</small>
              </span>
            </a>
          </div>
          {result.shared.length > 0 ? (
            <div className="shared-grid">
              {result.shared.map((item) => (
                <article className="shared-card" key={item.id}>
                  {item.coverImage ? <img src={item.coverImage} alt="" /> : <div />}
                  <p>{item.title}</p>
                </article>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="username-compare">
        <header className="hero">
          <p className="eyebrow">Username overlap</p>
          <h2>Compare another username</h2>
          <p className="lede">
            Enter your profile and another AniList username. The page ranks the
            shared titles, scores the overlap, and lists anime you both rated high.
          </p>
        </header>

        <form className="panel compare-panel" onSubmit={onUsernameCompare}>
          <div className="compare-fields">
            <label className="compare-field">
              <span className="field-label">Your profile</span>
              <input
                value={profile}
                onChange={(event) => setProfile(event.target.value)}
                placeholder="Karugy or https://anilist.co/user/Karugy/"
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            <label className="compare-field">
              <span className="field-label">Another AniList username</span>
              <input
                value={otherUsername}
                onChange={(event) => setOtherUsername(event.target.value)}
                placeholder="username"
                autoComplete="off"
                spellCheck={false}
              />
            </label>
          </div>
          <button
            className="primary match-btn"
            type="submit"
            disabled={usernameLoading || !profile.trim() || !otherUsername.trim()}
          >
            {usernameLoading ? "Ranking overlap…" : "Compare username"}
          </button>
        </form>

        {usernameError ? (
          <div className="banner error" role="alert">
            {usernameError}
          </div>
        ) : null}

        {usernameLoading ? (
          <section className="status" aria-live="polite">
            <div className="pulse" />
            <p>Ranking the overlap between both lists…</p>
          </section>
        ) : null}

        {usernameResult && !usernameLoading ? (
          <section className="match-result" aria-live="polite">
            <p className="match-kicker">
              {usernameResult.personOne.name} and {usernameResult.personTwo.name}
            </p>
            <h2>
              {usernameResult.personOne.name} and {usernameResult.personTwo.name} match{" "}
              {usernameResult.matchPercent}%
            </h2>
            <p className="match-detail">
              {usernameResult.sharedCount} shared liked or completed titles out of{" "}
              {usernameResult.unionCount} unique titles across both lists.
            </p>
            <div className="match-people">
              <a href={usernameResult.personOne.siteUrl} target="_blank" rel="noreferrer">
                {usernameResult.personOne.avatar ? (
                  <img src={usernameResult.personOne.avatar} alt="" />
                ) : null}
                <span>
                  {usernameResult.personOne.name}
                  <small>{usernameResult.personOne.likedOrCompleted} titles</small>
                </span>
              </a>
              <a href={usernameResult.personTwo.siteUrl} target="_blank" rel="noreferrer">
                {usernameResult.personTwo.avatar ? (
                  <img src={usernameResult.personTwo.avatar} alt="" />
                ) : null}
                <span>
                  {usernameResult.personTwo.name}
                  <small>{usernameResult.personTwo.likedOrCompleted} titles</small>
                </span>
              </a>
            </div>

            <h3>
              Both rated high
              {usernameResult.highlyRatedCount != null
                ? ` · ${usernameResult.highlyRatedCount}`
                : ""}
            </h3>
            {usernameResult.highlyRatedCount != null &&
            usernameResult.highlyRated &&
            usernameResult.highlyRated.length < usernameResult.highlyRatedCount ? (
              <p className="match-detail">
                Showing the top {usernameResult.highlyRated.length} of{" "}
                {usernameResult.highlyRatedCount}, ranked by the lower of the two scores.
              </p>
            ) : null}
            {usernameResult.highlyRated && usernameResult.highlyRated.length > 0 ? (
              <RankedTitles
                titles={usernameResult.highlyRated}
                nameOne={usernameResult.personOne.name}
                nameTwo={usernameResult.personTwo.name}
              />
            ) : (
              <p className="match-detail">No shared titles were rated high by both people.</p>
            )}

            <h3>
              Other shared titles, ranked
              {usernameResult.otherSharedCount != null
                ? ` · ${usernameResult.otherSharedCount}`
                : ""}
            </h3>
            {usernameResult.otherSharedCount != null &&
            usernameResult.rankedShared &&
            usernameResult.rankedShared.length < usernameResult.otherSharedCount ? (
              <p className="match-detail">
                Showing the top {usernameResult.rankedShared.length} of{" "}
                {usernameResult.otherSharedCount}, ranked by the lower of the two scores.
              </p>
            ) : usernameResult.rankedShared && usernameResult.rankedShared.length > 0 ? (
              <p className="match-detail">Ranked by the lower of the two scores.</p>
            ) : null}
            {usernameResult.rankedShared && usernameResult.rankedShared.length > 0 ? (
              <RankedTitles
                titles={usernameResult.rankedShared}
                nameOne={usernameResult.personOne.name}
                nameTwo={usernameResult.personTwo.name}
              />
            ) : (
              <p className="match-detail">
                {usernameResult.sharedCount > 0
                  ? "Every shared title was rated high by both people."
                  : "These profiles have no shared liked or completed titles."}
              </p>
            )}
          </section>
        ) : null}
      </section>
    </div>
  );
}
