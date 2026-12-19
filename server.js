// Show the five most recently published reviews available across both sources.

import express from "express";
import cors from "cors";
import helmet from "helmet";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

// ---- Paths / constants ----
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, "public");
const REVIEWS_FILE = process.env.REVIEWS_FILE || "/var/data/site-reviews.json";


const app = express();
const PORT = process.env.PORT || 3000;
const localPreview = process.env.FALAFEL_LOCAL_PREVIEW === "1";

// ---- Security (CSP friendly for your inline styles) ----
app.use(
  helmet({
    hsts: false, // enable via your hosting when HTTPS is on
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:", "https:", "https://tb-static.uber.com"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        frameAncestors: ["'self'"],
        frameSrc: ["https://www.google.com"],
        ...(localPreview ? {upgradeInsecureRequests: null} : {}),
      },
    },
  })
);

app.use(cors());
app.use(express.json());

// ---- Static files ----
app.use(express.static(PUBLIC_DIR));

/* -------------------- Helpers (site reviews read/write) -------------------- */
function readSiteReviewsSafe() {
  try {
    if (!fs.existsSync(REVIEWS_FILE)) return [];
    const raw = fs.readFileSync(REVIEWS_FILE, "utf8").trim();
    if (!raw) return [];
    const data = JSON.parse(raw);
    if (Array.isArray(data)) return data;               // [ ... ]
    if (data && Array.isArray(data.reviews)) return data.reviews; // { reviews: [ ... ] }
    return [];
  } catch (e) {
    console.error("[site-reviews.json] read error:", e);
    return [];
  }
}

function writeSiteReviewsSafe(list) {
  try {
    const arr = Array.isArray(list) ? list : [];
    fs.writeFileSync(REVIEWS_FILE, JSON.stringify(arr, null, 2), "utf8");
    return true;
  } catch (e) {
    console.error("[site-reviews.json] write error:", e);
    return false;
  }
}

/** Exclude invalid star ratings and the identified promotional spam.
 * This leaves genuine one- through five-star customer reviews intact.
 * Stored history is retained; nothing is deleted from the Render disk.
 */
function isDisplayableSiteReview(review) {
  if (!review || typeof review.text !== "string" || !review.text.trim()) return false;
  const rating = Number(review.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return false;

  const text = review.text.toLowerCase();
  const name = String(review.author_name || "").trim().toLowerCase();
  const melottoPromotion =
    (name === "hannah melotto" || text.includes("melotto group")) &&
    (text.includes("redesign and refresh") || text.includes("freelance writer") ||
      text.includes("melotto group"));
  const retailPromotion = text.includes("decentgears.com");
  return !melottoPromotion && !retailPromotion;
}
/* -------------------- Reviews API -------------------- */

/** The public review form is retired. Reject submissions from old clients too. */
app.post("/reviews/site", (_req, res) => {
  return res.status(410).json({ error: "Please leave your review on Google." });
});

/** Redirect to the existing Google Places listing's review form. */
app.get("/leave-review", (_req, res) => {
  const placeId = process.env.GOOGLE_PLACE_ID;
  const googleReviewUrl = process.env.GOOGLE_REVIEW_URL;
  if (googleReviewUrl) {
    try {
      const url = new URL(googleReviewUrl);
      if (url.protocol === "https:" &&
          (url.hostname === "g.page" || url.hostname === "google.com" ||
           url.hostname.endsWith(".google.com") || url.hostname === "maps.app.goo.gl")) {
        return res.redirect(url.href);
      }
    } catch {}
  }
  if (placeId) {
    return res.redirect("https://search.google.com/local/writereview?placeid=" + encodeURIComponent(placeId));
  }
  return res.redirect("https://www.google.com/maps/search/?api=1&query=Falafel+Abou+Hanna+4746+Boulevard+Saint-Jean");
});

const CAROUSEL_LIMIT = 5;
function carouselReviews(items) {
  const google = [], local = [];
  for (const item of items) {
    if (item?.source === "google") {
      const rating = Number(item.rating);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) continue;
      const text = typeof item.text === "string" ? item.text.trim() : "";
      if (text && !isDisplayableSiteReview(item)) continue;
      google.push({...item, rating, text});
    } else if (isDisplayableSiteReview(item)) {
      local.push(item);
    }
  }
  const timestamp = ({time}) => {
    const n = Number(time);
    if (Number.isFinite(n)) return n > 1e12 ? n : n * 1000;
    return Date.parse(time) || 0;
  };
  return [...google, ...local]
    .sort((a,b) => timestamp(b) - timestamp(a))
    .slice(0,CAROUSEL_LIMIT);
}

// Only the legacy endpoint accepts newest-first selection. Avoid repeated
// denied requests on projects restricted to Places (New).
let legacyDenied = false;
async function newestGoogleReviews(placeId, key) {
  if (legacyDenied) return null;
  const url = new URL("https://maps.googleapis.com/maps/api/place/details/json");
  url.search = new URLSearchParams({place_id:placeId, fields:"reviews", reviews_sort:"newest", key});
  const response = await fetch(url, {signal:AbortSignal.timeout(4500),redirect:"error"});
  if (response.status === 403) legacyDenied = true;
  if (!response.ok) return null;
  const data = await response.json();
  if (data.status === "REQUEST_DENIED") legacyDenied = true;
  if (data.status !== "OK" || !Array.isArray(data.result?.reviews)) return null;
  return data.result.reviews.map(r=>({
    source:"google", author_name:r.author_name || "Google User",
    text:r.text || "", rating:r.rating, time:r.time
  }));
}

app.get("/reviews", async (req, res) => {
  try {
    res.set("Cache-Control","no-store");
    // 1) Load site reviews and normalize time to epoch seconds
    const siteRaw = readSiteReviewsSafe().filter(isDisplayableSiteReview);
    const siteReviews = siteRaw.map((r) => {
      let t = r.time;
      if (typeof t === "string") {
        const ms = Date.parse(t);
        t = Number.isFinite(ms) ? Math.floor(ms / 1000) : 0;
      } else if (typeof t === "number" && t > 1e12) {
        t = Math.floor(t / 1000); // ms -> s
      } else if (typeof t !== "number") {
        t = 0;
      }
      return {
        source: "site",
        author_name: r.author_name || "Customer",
        text: r.text || "",
        rating: Number(r.rating || 0),
        time: t,
      };
    });

    // 2) Request chronological selection where available.
    const PLACE_ID = process.env.GOOGLE_PLACE_ID;
    const API_KEY = process.env.GOOGLE_API_KEY;

    // Preview uses the restaurant's public feed when local Places settings are absent.
    if (localPreview && !(PLACE_ID && API_KEY)) {
      try {
        const feed = await fetch("https://falafelabouhanna.com/reviews", {
          signal: AbortSignal.timeout(7000)
        });
        if (!feed.ok) throw new Error("HTTP " + feed.status);
        const data = await feed.json();
        if (!Array.isArray(data)) throw new Error("Unexpected review format");
        const reviews = carouselReviews(data);
        if (reviews.length) return res.set("Cache-Control","no-store").json(reviews);
      } catch {
        console.warn("Public reviews unavailable. Using local reviews.");
      }
    }

    let googleReviews = [];
    if (PLACE_ID && API_KEY) {
      try {
        const latest = await newestGoogleReviews(PLACE_ID, API_KEY);
        if (latest?.length) return res.json(carouselReviews([...latest, ...siteReviews]));
      } catch {
        console.warn("Newest-first feed unavailable. Trying Places (New).");
      }
      const url = `https://places.googleapis.com/v1/places/${encodeURIComponent(
        PLACE_ID
      )}?fields=reviews&key=${encodeURIComponent(API_KEY)}`;

      try {
        const r = await fetch(url); // Node 18+ global fetch
        const data = await r.json();

        googleReviews = (data.reviews || [])
          .map((rv) => {
            let t = 0;
            if (rv.publishTime) {
              const ms = Date.parse(rv.publishTime);
              t = Number.isFinite(ms) ? Math.floor(ms / 1000) : 0;
            }
            return {
              source: "google",
              author_name: rv.authorAttribution?.displayName || "Google User",
              text: rv.text?.text || rv.originalText?.text || "",
              rating: Number(rv.rating || 0),
              time: t,
            };
          })
          .sort((a, b) => (b.time || 0) - (a.time || 0)); // newest-first among Google
      } catch (err) {
        console.warn("[/reviews] Google fetch failed; returning site-only:", err);
      }
    }

    return res.json(carouselReviews([...googleReviews, ...siteReviews]));
  } catch (e) {
    console.error("[/reviews] error:", e);
    return res.status(500).json({ error: "Failed to load reviews" });
  }
});

/* -------------------- SPA fallback & 404 -------------------- */
app.get("*", (req, res, next) => {
  // skip SPA fallback for direct asset requests
  if (req.method === "GET" && path.extname(req.path)) return next();
  return res.sendFile(path.join(PUBLIC_DIR, "index.html"));
});

app.use((req, res) => res.status(404).send("Not found: " + req.path));

/* -------------------- Start -------------------- */
if (localPreview) {
  const { startPreview } = await import("./preview.mjs");
  startPreview(app);
} else app.listen(PORT, () => {
  console.log(`✅ Secure server running at http://localhost:${PORT}`);
  console.log(`[reviews] Using file: ${REVIEWS_FILE}`);
});
