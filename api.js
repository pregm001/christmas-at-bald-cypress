// Live Firebase Realtime Database adapter (with automatic localStorage fallback if unconfigured)
import { FIREBASE_DB_URL } from "./firebase-config.js";

const LOCAL_KEY = "bald_cypress_local_state_v1";
const DB_NODE = "bald_cypress_v1";

function isFirebaseEnabled() {
  return Boolean(FIREBASE_DB_URL && FIREBASE_DB_URL.trim().startsWith("https://"));
}

function getDbEndpoint() {
  return `${FIREBASE_DB_URL.replace(/\/+$/, "")}/${DB_NODE}.json`;
}

async function sha256(text) {
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text)));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  let h = 0;
  const s = String(text);
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return String(h);
}

function uid() {
  return Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
}

function defaultState() {
  return {
    event: {
      title: "Christmas at Bald Cypress",
      dates: "December 25–26, 2026",
      arrival: "Dec 25 around 4:00 PM",
      address: "9818 Bald Cypress Dr, Rockville, MD 20850",
      budget: 50,
      goodToKnow: [
        "Arrive Dec 25 around 4:00 PM — come cozy and unhurried.",
        "Momo dinner on Christmas night is on us (host provided).",
        "Staying over? Bring cozy PJs, toiletries, and a favorite pillow or blanket if you like.",
        "Secret Santa gift limit is $50 — we'll open gifts Dec 26 morning with hot chocolate!",
      ],
    },
    schedule: [
      {
        id: "dec25",
        dayLabel: "Friday, December 25",
        vibe: "Evening · Arrive ~4:00 PM",
        items: [
          { icon: "🏡", time: "~4:00 PM", title: "Arrive & Settle In", desc: "Drop bags, warm up, catch up, and ease into the holiday evening." },
          { icon: "🥟", time: "Evening", title: "Momo Dinner", badge: "Hosted by us", desc: "Steaming momos, dipping achar, drinks, and good company." },
          { icon: "🌙", time: "Late Night", title: "Sleepover", desc: "Board games, long conversations, holiday music, and a cozy night in." },
        ],
      },
      {
        id: "dec26-am",
        dayLabel: "Saturday, December 26",
        vibe: "Morning · Slow Start",
        items: [
          { icon: "☕", time: "Morning", title: "Hot Chocolate & Secret Santa Gift Open", badge: "$50 limit", desc: "Grab a mug of hot chocolate, gather around, and unwrap Secret Santa gifts." },
          { icon: "🥞", time: "Late Morning", title: "Holiday Breakfast", desc: "Laid-back breakfast spread — coffee, eggs, pastries, fruit, and seconds." },
        ],
      },
      {
        id: "dec26-pm",
        dayLabel: "Saturday, December 26",
        vibe: "Afternoon & Early Evening",
        items: [
          { icon: "🎄", time: "Afternoon → Early Evening", title: "Lunch & Early Christmas Dinner", desc: "Christmas-time favorites, grazing, desserts, festive drinks, and unhurried hangout." },
        ],
      },
    ],
    overnight: [],
    potluck: {
      categories: [
        {
          id: "momo",
          title: "Dec 25 · Momo Dinner",
          subtitle: "Momos are provided by us — feel free to bring a side or drink if you'd like!",
          hostNote: "Momos & main spread hosted by us",
          items: [
            { id: "slot-momo-1", item: "Momos (Main Spread)", by: "Hosts (Provided)", locked: true, suggested: false },
            { id: "slot-momo-2", item: "Momo Dipping Achar / Extra Spice", by: "", suggested: true },
            { id: "slot-momo-3", item: "Wine / Beer / Holiday Drinks", by: "", suggested: true },
          ],
        },
        {
          id: "breakfast",
          title: "Dec 26 · Breakfast",
          subtitle: "Easy morning favorites after Secret Santa gift opening.",
          items: [
            { id: "slot-bf-1", item: "Coffee / Tea / Creamers", by: "", suggested: true },
            { id: "slot-bf-2", item: "Eggs / Savory Breakfast Dish", by: "", suggested: true },
            { id: "slot-bf-3", item: "Pancakes, Waffles, or Pastries", by: "", suggested: true },
            { id: "slot-bf-4", item: "Fresh Fruit / Juice", by: "", suggested: true },
          ],
        },
        {
          id: "feast",
          title: "Dec 26 · Lunch & Early Dinner (Christmas Food)",
          subtitle: "Classic holiday dishes, sides, and sweet treats for grazing through the afternoon.",
          items: [
            { id: "slot-feast-1", item: "Christmas Main Dish", by: "", suggested: true },
            { id: "slot-feast-2", item: "Roasted Veggies / Salad / Sides", by: "", suggested: true },
            { id: "slot-feast-3", item: "Christmas Desserts / Cookies / Pie", by: "", suggested: true },
            { id: "slot-feast-4", item: "Festive Drinks / Cocktails / Cider", by: "", suggested: true },
          ],
        },
        {
          id: "snacks",
          title: "Hot Chocolate, Snacks & Sleepover",
          subtitle: "For Dec 25 game night and Dec 26 morning gift opening.",
          items: [
            { id: "slot-snk-1", item: "Hot Chocolate & Toppings (marshmallows, whipped cream)", by: "", suggested: true },
            { id: "slot-snk-2", item: "Chips, Dips, or Grazing Board", by: "", suggested: true },
            { id: "slot-snk-3", item: "Late-Night / Kids' Snacks", by: "", suggested: true },
          ],
        },
      ],
    },
    santa: {
      participants: [],
      exclusions: [],
      drawnAt: null,
      assignments: {},
    },
    adminPinHash: null,
  };
}

// Normalize arrays since Firebase omits empty arrays on read
function normalizeState(raw) {
  const base = defaultState();
  if (!raw || typeof raw !== "object") return base;
  return {
    event: { ...base.event, ...(raw.event || {}) },
    schedule: Array.isArray(raw.schedule) ? raw.schedule : base.schedule,
    overnight: Array.isArray(raw.overnight) ? raw.overnight : [],
    potluck: {
      categories: Array.isArray(raw.potluck?.categories)
        ? raw.potluck.categories.map((c) => ({ ...c, items: Array.isArray(c.items) ? c.items : [] }))
        : base.potluck.categories,
    },
    santa: {
      participants: Array.isArray(raw.santa?.participants)
        ? raw.santa.participants.map((p) => ({
            ...p,
            wishlist: Array.isArray(p.wishlist) ? p.wishlist : [],
            notes: p.notes || "",
          }))
        : [],
      exclusions: Array.isArray(raw.santa?.exclusions) ? raw.santa.exclusions : [],
      drawnAt: raw.santa?.drawnAt || null,
      assignments: raw.santa?.assignments && typeof raw.santa.assignments === "object" ? raw.santa.assignments : {},
    },
    adminPinHash: raw.adminPinHash || null,
  };
}

async function readStore() {
  if (isFirebaseEnabled()) {
    const res = await fetch(getDbEndpoint(), { cache: "no-store" });
    if (!res.ok) {
      throw new Error("Could not connect to Firebase database. Check database rules.");
    }
    const raw = await res.json();
    if (!raw) {
      const fresh = defaultState();
      fresh.adminPinHash = await sha256("1225");
      await writeStore(fresh);
      return fresh;
    }
    const state = normalizeState(raw);
    if (!state.adminPinHash) {
      state.adminPinHash = await sha256("1225");
      await writeStore(state);
    }
    return state;
  }

  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (raw) {
      const s = normalizeState(JSON.parse(raw));
      if (!s.adminPinHash) {
        s.adminPinHash = await sha256("1225");
        localStorage.setItem(LOCAL_KEY, JSON.stringify(s));
      }
      return s;
    }
  } catch {
    // ignore
  }
  const fresh = defaultState();
  fresh.adminPinHash = await sha256("1225");
  localStorage.setItem(LOCAL_KEY, JSON.stringify(fresh));
  return fresh;
}

async function writeStore(state) {
  if (isFirebaseEnabled()) {
    const res = await fetch(getDbEndpoint(), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(state),
    });
    if (!res.ok) {
      throw new Error("Could not save to Firebase database.");
    }
    return;
  }
  localStorage.setItem(LOCAL_KEY, JSON.stringify(state));
}

function sanitize(state) {
  return {
    event: state.event,
    schedule: state.schedule,
    overnight: state.overnight,
    potluck: state.potluck,
    santa: {
      drawnAt: state.santa.drawnAt,
      exclusions: state.santa.exclusions,
      participants: state.santa.participants.map((p) => ({
        id: p.id,
        name: p.name,
        hasPin: Boolean(p.pinHash),
        wishlistCount: (p.wishlist || []).length,
        hasNotes: Boolean((p.notes || "").trim()),
      })),
    },
  };
}

function shuffle(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function drawDerangement(participants, exclusions = []) {
  if (participants.length < 3) throw new Error("Need at least 3 participants to draw.");
  const forbidden = new Set();
  for (const ex of exclusions) {
    forbidden.add(`${ex.a}|${ex.b}`);
    forbidden.add(`${ex.b}|${ex.a}`);
  }
  const ids = participants.map((p) => p.id);
  const allowed = new Map();
  for (const g of ids) {
    const opts = ids.filter((r) => r !== g && !forbidden.has(`${g}|${r}`));
    if (!opts.length) throw new Error("Someone has no eligible matches left. Remove an exclusion.");
    allowed.set(g, opts);
  }
  const ordered = shuffle(ids).sort((a, b) => allowed.get(a).length - allowed.get(b).length);
  const assignment = {};
  const used = new Set();
  function bt(idx) {
    if (idx === ordered.length) return true;
    const g = ordered[idx];
    for (const r of shuffle(allowed.get(g).filter((x) => !used.has(x)))) {
      assignment[g] = r;
      used.add(r);
      if (bt(idx + 1)) return true;
      delete assignment[g];
      used.delete(r);
    }
    return false;
  }
  if (!bt(0)) throw new Error("No valid pairing exists with those exclusions.");
  return assignment;
}

export async function apiGetState() {
  const state = await readStore();
  return { ok: true, mode: isFirebaseEnabled() ? "firebase" : "local", data: sanitize(state) };
}

export async function apiPost(path, body = {}) {
  const state = await readStore();

  if (path === "/api/overnight/add") {
    const name = String(body.name || "").trim();
    if (!name) throw new Error("Please enter your name.");
    state.overnight.push({ id: uid(), name, guests: Math.max(1, Number(body.guests) || 1), note: String(body.note || "").trim() });
    await writeStore(state);
    return { ok: true, data: sanitize(state) };
  }
  if (path === "/api/overnight/remove") {
    state.overnight = state.overnight.filter((o) => o.id !== body.id);
    await writeStore(state);
    return { ok: true, data: sanitize(state) };
  }
  if (path === "/api/potluck/claim") {
    const cat = state.potluck.categories.find((c) => c.id === body.categoryId);
    const slot = cat?.items.find((i) => i.id === body.itemId);
    if (!slot || slot.locked) throw new Error("Cannot claim this item.");
    if (!String(body.by || "").trim()) throw new Error("Enter your name.");
    slot.by = String(body.by).trim();
    if (body.item && String(body.item).trim()) slot.item = String(body.item).trim();
    await writeStore(state);
    return { ok: true, data: sanitize(state) };
  }
  if (path === "/api/potluck/add") {
    const cat = state.potluck.categories.find((c) => c.id === body.categoryId);
    if (!cat) throw new Error("Category not found.");
    if (!String(body.item || "").trim() || !String(body.by || "").trim()) throw new Error("Enter dish and name.");
    cat.items.push({ id: uid(), item: String(body.item).trim(), by: String(body.by).trim(), suggested: false, locked: false });
    await writeStore(state);
    return { ok: true, data: sanitize(state) };
  }
  if (path === "/api/potluck/remove") {
    const cat = state.potluck.categories.find((c) => c.id === body.categoryId);
    const idx = cat?.items.findIndex((i) => i.id === body.itemId);
    if (idx < 0) throw new Error("Item not found.");
    if (cat.items[idx].locked) throw new Error("Host item cannot be removed.");
    if (cat.items[idx].suggested) cat.items[idx].by = "";
    else cat.items.splice(idx, 1);
    await writeStore(state);
    return { ok: true, data: sanitize(state) };
  }
  if (path === "/api/santa/auth") {
    const pin = String(body.pin || "").trim();
    if (!/^\d{4}$/.test(pin)) throw new Error("Please enter a 4-digit PIN (e.g. last 4 digits of your phone).");
    const pinHash = await sha256(pin);
    let person = null;
    if (body.participantId) {
      person = state.santa.participants.find((p) => p.id === body.participantId);
      if (!person) throw new Error("Participant not found.");
      if (!person.pinHash) { person.pinHash = pinHash; await writeStore(state); }
      else if (person.pinHash !== pinHash) throw new Error("Incorrect 4-digit PIN.");
    } else {
      const name = String(body.name || "").trim();
      if (!name) throw new Error("Enter your name.");
      const existing = state.santa.participants.find((p) => p.name.toLowerCase() === name.toLowerCase());
      if (existing) {
        if (!existing.pinHash) { existing.pinHash = pinHash; await writeStore(state); }
        else if (existing.pinHash !== pinHash) throw new Error("That name is already joined — enter your 4-digit PIN.");
        person = existing;
      } else {
        if (state.santa.drawnAt) throw new Error("Secret Santa has already been drawn! Ask the host to add you.");
        person = { id: uid(), name, pinHash, wishlist: [], notes: "" };
        state.santa.participants.push(person);
        await writeStore(state);
      }
    }
    let match = null;
    if (state.santa.drawnAt && state.santa.assignments[person.id]) {
      const rec = state.santa.participants.find((p) => p.id === state.santa.assignments[person.id]);
      if (rec) match = { name: rec.name, wishlist: rec.wishlist || [], notes: rec.notes || "" };
    }
    return {
      ok: true,
      data: sanitize(state),
      me: { id: person.id, name: person.name, wishlist: person.wishlist || [], notes: person.notes || "" },
      match,
    };
  }
  if (path === "/api/santa/wishlist") {
    const person = state.santa.participants.find((p) => p.id === body.participantId);
    if (!person) throw new Error("Participant not found.");
    if (person.pinHash !== (await sha256(String(body.pin || "").trim()))) throw new Error("PIN mismatch.");
    person.wishlist = (body.wishlist || [])
      .slice(0, 6)
      .filter((w) => w.title)
      .map((w) => ({ title: w.title.trim(), url: (w.url || "").trim() }));
    person.notes = String(body.notes || "").trim();
    await writeStore(state);
    return { ok: true, data: sanitize(state), me: { id: person.id, name: person.name, wishlist: person.wishlist, notes: person.notes } };
  }
  if (path.startsWith("/api/admin/")) {
    const pinHash = await sha256(String(body.adminPin || "").trim());
    if (pinHash !== state.adminPinHash) throw new Error("Incorrect Host PIN.");
    if (path === "/api/admin/verify") return { ok: true, data: sanitize(state) };
    if (path === "/api/admin/add-participant") {
      const name = String(body.name || "").trim();
      if (!name) throw new Error("Enter a name.");
      state.santa.participants.push({ id: uid(), name, pinHash: null, wishlist: [], notes: "" });
      await writeStore(state);
      return { ok: true, data: sanitize(state) };
    }
    if (path === "/api/admin/remove-participant") {
      state.santa.participants = state.santa.participants.filter((p) => p.id !== body.participantId);
      state.santa.exclusions = state.santa.exclusions.filter((ex) => ex.a !== body.participantId && ex.b !== body.participantId);
      await writeStore(state);
      return { ok: true, data: sanitize(state) };
    }
    if (path === "/api/admin/reset-pin") {
      const p = state.santa.participants.find((x) => x.id === body.participantId);
      if (p) p.pinHash = null;
      await writeStore(state);
      return { ok: true, data: sanitize(state) };
    }
    if (path === "/api/admin/exclusion") {
      if (body.action === "add") {
        if (!body.a || !body.b || body.a === body.b) throw new Error("Pick two different people.");
        const exists = state.santa.exclusions.some((ex) => (ex.a === body.a && ex.b === body.b) || (ex.a === body.b && ex.b === body.a));
        if (!exists) state.santa.exclusions.push({ a: body.a, b: body.b });
      } else {
        state.santa.exclusions.splice(Number(body.index), 1);
      }
      await writeStore(state);
      return { ok: true, data: sanitize(state) };
    }
    if (path === "/api/admin/draw") {
      state.santa.assignments = drawDerangement(state.santa.participants, state.santa.exclusions);
      state.santa.drawnAt = new Date().toISOString();
      await writeStore(state);
      return { ok: true, data: sanitize(state) };
    }
    if (path === "/api/admin/change-pin") {
      const np = String(body.newPin || "").trim();
      if (!/^\d{4,8}$/.test(np)) throw new Error("Host PIN must be 4–8 digits.");
      state.adminPinHash = await sha256(np);
      await writeStore(state);
      return { ok: true, data: sanitize(state) };
    }
  }
  throw new Error("Unknown action");
}
