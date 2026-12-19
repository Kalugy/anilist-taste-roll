import health from "../api/health.ts";
import recommend from "../api/recommend.ts";
import random from "../api/random.ts";
import popular from "../api/popular.ts";

function mockRes() {
  const out = { statusCode: 200, body: null };
  return {
    out,
    status(code) {
      out.statusCode = code;
      return this;
    },
    json(body) {
      out.body = body;
    },
    setHeader() {},
    end() {},
  };
}

const healthRes = mockRes();
health({ method: "GET" }, healthRes);
if (healthRes.out.statusCode !== 200 || !healthRes.out.body?.ok) {
  throw new Error(`health adapter failed: ${JSON.stringify(healthRes.out)}`);
}

const recRes = mockRes();
await recommend(
  {
    method: "POST",
    body: {
      input: "https://anilist.co/user/Karugy/",
      count: 1,
      yearFilter: 2024,
      genres: ["Drama"],
    },
  },
  recRes,
);
if (recRes.out.statusCode !== 200) {
  throw new Error(`recommend adapter failed: ${JSON.stringify(recRes.out)}`);
}
const rec = recRes.out.body?.recommendations?.[0];
if (!rec || rec.year !== 2024 || !rec.genres.includes("Drama")) {
  throw new Error(`recommend adapter returned unexpected pick: ${JSON.stringify(recRes.out.body)}`);
}

const randomRes = mockRes();
await random({ method: "POST", body: { yearFilter: 2024, genres: ["Drama"] } }, randomRes);
if (randomRes.out.statusCode !== 200 || randomRes.out.body?.recommendations?.length !== 1) {
  throw new Error(`random adapter failed: ${JSON.stringify(randomRes.out)}`);
}

const popularRes = mockRes();
await popular({ method: "POST", body: {} }, popularRes);
if (popularRes.out.statusCode !== 200 || !(popularRes.out.body?.items?.length > 0)) {
  throw new Error(`popular adapter failed: ${JSON.stringify(popularRes.out)}`);
}

console.log("Vercel adapters ok:", rec.title);
