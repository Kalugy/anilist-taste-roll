const base = process.env.APP_URL || "http://127.0.0.1:3000";

async function recommend(body) {
  const response = await fetch(`${base}/api/recommend`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = await response.json();
  return { status: response.status, payload };
}

async function listedIds() {
  const query = `
    query {
      MediaListCollection(userName: "Karugy", type: ANIME) {
        lists { entries { media { id } } }
      }
    }
  `;
  const response = await fetch("https://graphql.anilist.co", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ query }),
  });
  const payload = await response.json();
  if (payload.errors) {
    throw new Error(`AniList list fetch failed: ${JSON.stringify(payload.errors)}`);
  }
  const ids = new Set();
  for (const list of payload.data.MediaListCollection.lists) {
    for (const entry of list.entries) ids.add(entry.media.id);
  }
  return ids;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const health = await fetch(`${base}/api/health`);
assert(health.ok, "health check failed");

const missing = await recommend({ input: "zzznobody999xyz", count: 2 });
assert(missing.status === 404, `expected 404 for missing user, got ${missing.status}`);
assert(missing.payload.error?.message, "missing user should return a friendly error");

const first = await recommend({
  input: "https://anilist.co/user/Karugy/",
  count: 2,
});
assert(first.status === 200, `Karugy recommend failed: ${JSON.stringify(first.payload)}`);
assert(first.payload.profile?.name === "Karugy", "profile name should be Karugy");
assert(first.payload.recommendations?.length === 2, "expected 2 recommendations");
assert(first.payload.profile.topGenres?.length > 0, "taste summary should include genres");

const karugyIds = await listedIds();
for (const rec of first.payload.recommendations) {
  assert(!karugyIds.has(rec.id), `${rec.title} (${rec.id}) is already on Karugy's list`);
  assert(rec.coverImage, `${rec.title} missing cover art`);
  assert(rec.why, `${rec.title} missing why line`);
  assert(rec.siteUrl.includes("anilist.co"), `${rec.title} missing AniList link`);
  assert(!/<[a-z][\s\S]*>/i.test(rec.synopsis || ""), `${rec.title} synopsis still has HTML`);
}

const second = await recommend({
  input: "Karugy",
  count: 2,
  excludeIds: first.payload.recommendations.map((rec) => rec.id),
});
assert(second.status === 200, `re-roll failed: ${JSON.stringify(second.payload)}`);
assert(second.payload.recommendations.length >= 1, "re-roll should return fresh picks");
const firstIds = new Set(first.payload.recommendations.map((rec) => rec.id));
for (const rec of second.payload.recommendations) {
  assert(!firstIds.has(rec.id), `re-roll repeated ${rec.title}`);
  assert(!karugyIds.has(rec.id), `re-roll returned listed title ${rec.title}`);
}

const one = await recommend({ input: "Karugy", count: 1 });
assert(one.status === 200, "single-pick request failed");
assert(one.payload.recommendations.length === 1, "count=1 should return one title");

const yearFiltered = await recommend({
  input: "https://anilist.co/user/Karugy/",
  count: 2,
  yearFilter: 2016,
});
assert(yearFiltered.status === 200, `year filter failed: ${JSON.stringify(yearFiltered.payload)}`);
assert(yearFiltered.payload.recommendations.length >= 1, "2016 filter should return unseen matches");
for (const rec of yearFiltered.payload.recommendations) {
  assert(rec.year === 2016, `${rec.title} is not from 2016`);
  assert(!karugyIds.has(rec.id), `${rec.title} is already on Karugy's list`);
}

const recent = await recommend({
  input: "Karugy",
  count: 2,
  yearFilter: "recent",
});
assert(recent.status === 200, `recent filter failed: ${JSON.stringify(recent.payload)}`);
for (const rec of recent.payload.recommendations) {
  assert(rec.year === 2025 || rec.year === 2026, `${rec.title} is not a recent release`);
  assert(!karugyIds.has(rec.id), `${rec.title} is already on Karugy's list`);
}

const genreFiltered = await recommend({
  input: "Karugy",
  count: 2,
  genres: ["Sports"],
});
assert(genreFiltered.status === 200, `genre filter failed: ${JSON.stringify(genreFiltered.payload)}`);
assert(genreFiltered.payload.recommendations.length >= 1, "Sports filter should return matches");
for (const rec of genreFiltered.payload.recommendations) {
  assert(rec.genres.includes("Sports"), `${rec.title} is not Sports`);
  assert(!karugyIds.has(rec.id), `${rec.title} is already on Karugy's list`);
}

const combined = await recommend({
  input: "https://anilist.co/user/Karugy/",
  count: 2,
  yearFilter: 2024,
  genres: ["Drama"],
});
assert(combined.status === 200, `combined filter failed: ${JSON.stringify(combined.payload)}`);
assert(combined.payload.recommendations.length >= 1, "2024 + Drama should return matches");
for (const rec of combined.payload.recommendations) {
  assert(rec.year === 2024, `${rec.title} is not from 2024`);
  assert(rec.genres.includes("Drama"), `${rec.title} is not Drama`);
  assert(!karugyIds.has(rec.id), `${rec.title} is already on Karugy's list`);
}

const emptyYear = await recommend({
  input: "Karugy",
  count: 2,
  yearFilter: 1941,
  genres: ["Mecha"],
});
assert(emptyYear.status === 200, "empty filter should be a friendly 200");
assert(emptyYear.payload.recommendations.length === 0, "1941 Mecha should be empty for Karugy");
assert(emptyYear.payload.emptyMessage, "empty filter should include a friendly message");

const diceOpen = await recommend({ mode: "random", count: 1 });
assert(diceOpen.status === 200, `open dice failed: ${JSON.stringify(diceOpen.payload)}`);
assert(diceOpen.payload.recommendations?.length === 1, "dice should return one random title");
assert(diceOpen.payload.profile == null, "dice without a profile should not invent a taste summary");

const diceKarugy = await recommend({
  input: "https://anilist.co/user/Karugy/",
  mode: "random",
  yearFilter: 2024,
  genres: ["Drama"],
});
assert(diceKarugy.status === 200, `Karugy dice failed: ${JSON.stringify(diceKarugy.payload)}`);
assert(diceKarugy.payload.recommendations.length === 1, "filtered dice should return one title");
assert(diceKarugy.payload.recommendations[0].year === 2024, "dice year filter failed");
assert(
  diceKarugy.payload.recommendations[0].genres.includes("Drama"),
  "dice genre filter failed",
);
assert(
  !karugyIds.has(diceKarugy.payload.recommendations[0].id),
  "dice returned a title already on Karugy's list",
);

const invalidCompare = await fetch(`${base}/api/compare`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ personOne: "Karugy", personTwo: "https://anilist.co/user/Karugy/" }),
});
assert(invalidCompare.status === 400, "compare should reject a bare username");

const selfCompare = await fetch(`${base}/api/compare`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    personOne: "https://anilist.co/user/Karugy/",
    personTwo: "https://anilist.co/user/Karugy/",
  }),
});
const selfPayload = await selfCompare.json();
assert(selfCompare.ok, `self compare failed: ${JSON.stringify(selfPayload)}`);
assert(selfPayload.matchPercent === 100, "comparing a profile with itself should be 100%");
assert(selfPayload.message === "Your match is 100%", "compare message should include the match percent");
assert(selfPayload.sharedCount > 0, "Karugy should have liked or completed titles");
assert(!selfPayload.rankedShared, "URL compare should keep the original response shape");

const usernameCompare = await fetch(`${base}/api/compare`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ profile: "https://anilist.co/user/Karugy/", otherUsername: "Karugy" }),
});
const usernamePayload = await usernameCompare.json();
assert(usernameCompare.ok, `username compare failed: ${JSON.stringify(usernamePayload)}`);
assert(usernamePayload.matchPercent === 100, "username self-compare should be 100%");
assert(usernamePayload.highlyRated?.length > 0, "username self-compare should list titles both rated high");
assert(
  usernamePayload.highlyRated.every((item) => item.bothHigh),
  "high-rated overlap should only include titles both rated high",
);
assert(Array.isArray(usernamePayload.rankedShared), "username compare should return the other shared titles");
for (let index = 1; index < usernamePayload.highlyRated.length; index += 1) {
  const previous = usernamePayload.highlyRated[index - 1];
  const current = usernamePayload.highlyRated[index];
  const previousFloor = Math.min(previous.scoreOne, previous.scoreTwo);
  const currentFloor = Math.min(current.scoreOne, current.scoreTwo);
  assert(previousFloor >= currentFloor, "high-rated titles should be ranked by the lower of the two scores");
}

const popular = await fetch(`${base}/api/popular`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ genres: ["Action"] }),
});
const popularPayload = await popular.json();
assert(popular.ok, `popular endpoint failed: ${JSON.stringify(popularPayload)}`);
assert(popularPayload.items?.length >= 4, "popular should return a trending list");
for (const item of popularPayload.items) {
  assert(item.coverImage, `${item.title} missing cover art`);
  assert(item.siteUrl.includes("anilist.co"), `${item.title} missing AniList link`);
  assert(item.genres.includes("Action"), `${item.title} is not Action`);
}

console.log("Verified Karugy recommendations:");
for (const rec of first.payload.recommendations) {
  console.log(`- ${rec.title} (${rec.id})`);
}
console.log("Re-roll:");
for (const rec of second.payload.recommendations) {
  console.log(`- ${rec.title} (${rec.id})`);
}
console.log("Dice:", diceOpen.payload.recommendations[0].title);
console.log("Filtered dice:", diceKarugy.payload.recommendations[0].title);
console.log("Popular:", popularPayload.items.slice(0, 3).map((item) => item.title).join(", "));
console.log("All checks passed.");
