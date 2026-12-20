import { useMemo, useState, type FormEvent } from "react";
import SiteNav from "./SiteNav";
import { isAnilistProfileUrl } from "./profileUrl";
import type { CompareResponse } from "./types";

export default function Comparison() {
  const [personOne, setPersonOne] = useState("");
  const [personTwo, setPersonTwo] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CompareResponse | null>(null);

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
    </div>
  );
}
