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

console.log("Verified Karugy recommendations:");
for (const rec of first.payload.recommendations) {
  console.log(`- ${rec.title} (${rec.id})`);
}
console.log("Re-roll:");
for (const rec of second.payload.recommendations) {
  console.log(`- ${rec.title} (${rec.id})`);
}
console.log("All checks passed.");
