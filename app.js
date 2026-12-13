import { apiGetState, apiPost } from "./api.js";
import {
  POPULAR_STORES,
  GIFT_IDEA_CHIPS,
  detectStoreName,
  normalizeUrl,
} from "./gift-stores.js";

const SESSION_KEY = "bald_cypress_my_session_v1";

let appData = null;
let backendMode = "live";
let activeTab = "flow";
let claimingSlotKey = null; // `${categoryId}|${itemId}`
let santaSession = loadMySession(); // { id, name, pin, me, match, revealed }
let adminPin = null;
let toastTimer = null;

// ---------- Utilities ----------

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function loadMySession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.id && parsed?.pin) {
      return { ...parsed, me: null, match: null, revealed: false };
    }
  } catch {
    // ignore
  }
  return null;
}

function saveMySession(id, name, pin) {
  localStorage.setItem(SESSION_KEY, JSON.stringify({ id, name, pin }));
}

function clearMySession() {
  localStorage.removeItem(SESSION_KEY);
  santaSession = null;
}

function showToast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

function copyText(text, successMsg = "Copied!") {
  // Always attempt synchronous execCommand first so webviews & Safari never lose the user gesture
  let copiedSync = false;
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "0";
    ta.style.left = "0";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    copiedSync = document.execCommand("copy");
    ta.remove();
  } catch {
    copiedSync = false;
  }

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard
      .writeText(text)
      .then(() => showToast(successMsg))
      .catch(() => {
        if (copiedSync) {
          showToast(successMsg);
        } else {
          window.prompt("Copy this invite link:", text);
        }
      });
  } else if (copiedSync) {
    showToast(successMsg);
  } else {
    window.prompt("Copy this invite link:", text);
  }
}

function fireConfetti() {
  const canvas = document.getElementById("confetti-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  const colors = ["#133529", "#a83228", "#c69a45", "#2a6b52", "#e8cfa0", "#d45a4e"];
  const pieces = Array.from({ length: 110 }, () => ({
    x: canvas.width / 2 + (Math.random() - 0.5) * 180,
    y: canvas.height * 0.3,
    vx: (Math.random() - 0.5) * 13,
    vy: Math.random() * -11 - 4,
    size: Math.random() * 7 + 5,
    color: colors[Math.floor(Math.random() * colors.length)],
    rot: Math.random() * Math.PI * 2,
    vrot: (Math.random() - 0.5) * 0.25,
    alpha: 1,
  }));
  let frame = 0;
  function tick() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let alive = false;
    for (const p of pieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.28;
      p.vx *= 0.99;
      p.rot += p.vrot;
      if (frame > 70) p.alpha -= 0.018;
      if (p.alpha > 0 && p.y < canvas.height + 20) {
        alive = true;
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
        ctx.restore();
      }
    }
    frame++;
    if (alive && frame < 180) requestAnimationFrame(tick);
    else ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
  requestAnimationFrame(tick);
}

// ---------- Gift Search Panel ----------

function renderGiftSearchPanel(budget, initialQuery = "", title = "Search Popular Websites for Gifts") {
  const maxBudget = Number(budget) || 50;
  return `
    <div class="gift-search-panel" data-budget="${maxBudget}">
      <h3>${esc(title)} (Under $${maxBudget})</h3>
      <p class="muted" style="margin-bottom:10px;">
        Type any gift idea or tap a quick chip, then pick a store — links automatically filter to $${maxBudget} and under.
      </p>
      <input
        type="text"
        class="js-gift-query"
        placeholder="e.g. specialty coffee, cozy blanket, board game, skincare..."
        value="${esc(initialQuery)}"
      />
      <div class="idea-chips">
        ${GIFT_IDEA_CHIPS.map(
          (chip) => `<button type="button" class="idea-chip js-idea-chip" data-idea="${esc(chip)}">${esc(chip)}</button>`
        ).join("")}
      </div>
      <div class="store-grid">
        ${POPULAR_STORES.map(
          (store) => `
          <a
            class="store-btn js-store-link"
            data-store-id="${store.id}"
            href="${esc(store.buildUrl(initialQuery, maxBudget))}"
            target="_blank"
            rel="noopener noreferrer"
          >
            <span>${esc(store.name)}</span>
            <span class="store-dot" style="background:${store.color}"></span>
          </a>`
        ).join("")}
      </div>
    </div>
  `;
}

function wireGiftSearchPanels(rootEl) {
  rootEl.querySelectorAll(".gift-search-panel").forEach((panel) => {
    const budget = Number(panel.dataset.budget) || 50;
    const input = panel.querySelector(".js-gift-query");
    const links = panel.querySelectorAll(".js-store-link");
    const sync = () => {
      const q = input.value.trim();
      links.forEach((a) => {
        const store = POPULAR_STORES.find((s) => s.id === a.dataset.storeId);
        if (store) a.href = store.buildUrl(q, budget);
      });
    };
    input.addEventListener("input", sync);
    panel.querySelectorAll(".js-idea-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        input.value = btn.dataset.idea;
        sync();
        input.focus();
      });
    });
  });
}

// ---------- Data Loading ----------

async function refreshState() {
  const res = await apiGetState();
  appData = res.data;
  if (res.mode) backendMode = res.mode;

  // If user has a remembered Santa PIN, silently re-verify to pull live match & wishlist
  if (santaSession?.id && santaSession?.pin && !santaSession.me) {
    try {
      const auth = await apiPost("/api/santa/auth", {
        participantId: santaSession.id,
        pin: santaSession.pin,
      });
      appData = auth.data;
      santaSession.me = auth.me;
      santaSession.match = auth.match;
    } catch {
      clearMySession();
    }
  }
}

// ---------- TAB 1: THE FLOW ----------

function renderFlowTab() {
  const { event, schedule, overnight } = appData;
  const mapsUrl = `https://maps.google.com/?q=${encodeURIComponent(event.address)}`;
  const totalOvernight = overnight.reduce((sum, o) => sum + (Number(o.guests) || 1), 0);

  return `
    <section class="invite-hero">
      <div class="hero-eyebrow">✨ Holiday Gathering · Rockville, MD</div>
      <h1>${esc(event.title)}</h1>
      <p class="hero-lead">
        Two cozy days of momos, sleepover games & conversations, hot chocolate, Secret Santa, and Christmas-time food. Come relaxed — nothing rigid.
      </p>
      <div class="hero-meta-grid">
        <span class="hero-chip">📅 ${esc(event.dates)}</span>
        <span class="hero-chip">🕓 ${esc(event.arrival)}</span>
        <a class="hero-chip" href="${esc(mapsUrl)}" target="_blank" rel="noopener noreferrer">
          📍 ${esc(event.address)} ↗
        </a>
        <button type="button" class="hero-chip" id="copy-share-link-btn" style="cursor:pointer;">
          📤 Share Invite
        </button>
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <span class="eyebrow">Loose Itinerary</span>
          <h2>The Flow (Dec 25–26)</h2>
          <p class="muted">A gentle rhythm for the two days — eat, laugh, linger, repeat.</p>
        </div>
        <span class="pill gold">🎁 $${esc(event.budget)} Secret Santa</span>
      </div>

      ${schedule
        .map(
          (block) => `
        <div class="day-block">
          <div class="day-heading">
            <span class="day-title">${esc(block.dayLabel)}</span>
            <span class="day-vibe">${esc(block.vibe)}</span>
          </div>
          <div class="flow-list">
            ${block.items
              .map(
                (item) => `
              <div class="flow-item">
                <div class="flow-icon" aria-hidden="true">${item.icon}</div>
                <div class="flow-body">
                  <div class="flow-top">
                    <span class="flow-time">${esc(item.time)}</span>
                    <span class="flow-title">${esc(item.title)}</span>
                    ${item.badge ? `<span class="pill pine">${esc(item.badge)}</span>` : ""}
                  </div>
                  <p class="flow-desc">${esc(item.desc)}</p>
                </div>
              </div>`
              )
              .join("")}
          </div>
        </div>`
        )
        .join("")}
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <span class="eyebrow">Sleepover Headcount</span>
          <h2>Staying Overnight on Dec 25?</h2>
          <p class="muted">Drop your name below if you're sleeping over so we have plenty of cozy blankets & beds ready.</p>
        </div>
        <span class="pill pine">🛏️ ${totalOvernight} staying over</span>
      </div>

      <form id="overnight-form" class="grid-3" style="align-items:end;">
        <div class="field">
          <label for="ov-name">Your Name / Family</label>
          <input id="ov-name" type="text" placeholder="e.g. Maya & Alex" value="${esc(santaSession?.name || "")}" required />
        </div>
        <div class="field">
          <label for="ov-guests">How Many People?</label>
          <input id="ov-guests" type="number" min="1" max="12" value="1" />
        </div>
        <button type="submit" class="btn btn-primary">🛏️ Count Us In</button>
      </form>

      ${
        overnight.length > 0
          ? `
        <div class="overnight-list">
          ${overnight
            .map(
              (o) => `
            <span class="overnight-chip">
              ${esc(o.name)} ${o.guests > 1 ? `(${o.guests})` : ""}
              <button type="button" class="js-remove-overnight" data-id="${esc(o.id)}" title="Remove">×</button>
            </span>`
            )
            .join("")}
        </div>
      `
          : `<p class="muted" style="margin-top:12px;">No one signed up for the sleepover yet — be the first!</p>`
      }
    </section>

    <section class="card">
      <span class="eyebrow">Good to Know</span>
      <h2 style="margin-bottom:12px;">Quick Details</h2>
      <ul class="know-list">
        ${event.goodToKnow
          .map((line) => `<li><span class="know-dot">✦</span><span>${esc(line)}</span></li>`)
          .join("")}
      </ul>
      <div class="btn-row" style="margin-top:16px;">
        <a class="btn btn-secondary btn-sm" href="${esc(mapsUrl)}" target="_blank" rel="noopener noreferrer">🗺️ Open Directions</a>
        <button type="button" class="btn btn-primary btn-sm js-jump-tab" data-tab="potluck">🍽️ Go to Potluck Sign-Up</button>
        <button type="button" class="btn btn-accent btn-sm js-jump-tab" data-tab="santa">🎁 Join Secret Santa</button>
      </div>
    </section>
  `;
}

// ---------- TAB 2: POTLUCK ----------

function renderPotluckTab() {
  const categories = appData.potluck.categories;
  let claimedCount = 0;
  let openCount = 0;
  for (const cat of categories) {
    for (const item of cat.items) {
      if (item.by) claimedCount++;
      else openCount++;
    }
  }

  return `
    <section class="card" style="background:linear-gradient(135deg,#fff 0%,#f7f1e7 100%);">
      <div class="card-header" style="margin-bottom:0;">
        <div>
          <span class="eyebrow">Live Sign-Up Sheet</span>
          <h2>Potluck & Holiday Food</h2>
          <p class="muted">Momos on Dec 25 are hosted by us! Claim a suggested dish below or add whatever you'd love to bring.</p>
        </div>
        <div class="btn-row">
          <span class="pill pine">✓ ${claimedCount} covered</span>
          <span class="pill gold">○ ${openCount} open ideas</span>
        </div>
      </div>
    </section>

    ${categories
      .map(
        (cat) => `
      <section class="card">
        <div class="card-header" style="margin-bottom:12px;">
          <div>
            <h2>${esc(cat.title)}</h2>
            <p class="muted">${esc(cat.subtitle)}</p>
          </div>
          ${cat.hostNote ? `<span class="pill gold">🥟 ${esc(cat.hostNote)}</span>` : ""}
        </div>

        <div class="potluck-list">
          ${cat.items
            .map((slot) => {
              const key = `${cat.id}|${slot.id}`;
              const isClaiming = claimingSlotKey === key;
              const isClaimed = Boolean(slot.by);
              const rowClass = slot.locked ? "host-locked" : isClaimed ? "claimed" : "";

              return `
              <div class="potluck-row ${rowClass}">
                <div>
                  <div class="potluck-item-name">${esc(slot.item)}</div>
                  <div class="potluck-by">
                    ${
                      slot.locked
                        ? "Provided by hosts ✨"
                        : isClaimed
                        ? `Brought by <strong>${esc(slot.by)}</strong>`
                        : "Open — tap to claim"
                    }
                  </div>
                </div>
                <div class="btn-row">
                  ${
                    slot.locked
                      ? `<span class="pill gold">Host Provided</span>`
                      : isClaimed
                      ? `<button type="button" class="btn btn-danger-ghost btn-sm js-potluck-remove" data-cat="${esc(cat.id)}" data-item="${esc(slot.id)}">Unclaim</button>`
                      : `<button type="button" class="btn btn-primary btn-sm js-potluck-start-claim" data-key="${esc(key)}">I'll Bring This</button>`
                  }
                </div>

                ${
                  isClaiming
                    ? `
                  <form class="inline-claim-form js-potluck-claim-form" data-cat="${esc(cat.id)}" data-item="${esc(slot.id)}">
                    <input type="text" name="by" placeholder="Your name" value="${esc(santaSession?.name || "")}" required />
                    <input type="text" name="dish" placeholder="Specific dish (optional)" value="${esc(slot.item)}" />
                    <button type="submit" class="btn btn-primary btn-sm">Save</button>
                    <button type="button" class="btn btn-ghost btn-sm js-cancel-claim">Cancel</button>
                  </form>
                `
                    : ""
                }
              </div>`;
            })
            .join("")}
        </div>

        <form class="add-dish-bar js-potluck-add-form" data-cat="${esc(cat.id)}">
          <input type="text" name="item" placeholder="Add another dish or drink..." required />
          <input type="text" name="by" placeholder="Your name" value="${esc(santaSession?.name || "")}" required />
          <button type="submit" class="btn btn-secondary btn-sm">+ Add Dish</button>
        </form>
      </section>`
      )
      .join("")}
  `;
}

// ---------- TAB 3: SECRET SANTA ----------

function renderSantaTab() {
  const { santa, event } = appData;
  const isDrawn = Boolean(santa.drawnAt);
  const participants = santa.participants || [];
  const budget = event.budget || 50;

  // Logged-in / unlocked participant view
  if (santaSession?.me) {
    const me = santaSession.me;
    const match = santaSession.match;
    const wishlist = me.wishlist || [];

    return `
      <section class="card" style="background:linear-gradient(135deg,#fff 0%,#eff5f2 100%);">
        <div class="card-header" style="margin-bottom:0;">
          <div>
            <span class="eyebrow">Signed in as ${esc(me.name)}</span>
            <h2>Dec 26 Secret Santa ($${esc(budget)} Limit)</h2>
            <p class="muted">
              ${
                isDrawn
                  ? "Matches are drawn! Reveal your recipient below and keep your own wishlist updated anytime."
                  : "Wishlists are open! Add gift ideas below so your Secret Santa knows what you'd love."
              }
            </p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="santa-switch-user">Switch Person</button>
        </div>
      </section>

      ${
        isDrawn && match
          ? renderMatchSection(me, match, budget)
          : isDrawn && !match
          ? `<div class="notice" style="margin-bottom:18px;">Secret Santa was already drawn before you joined — ask the host to re-draw or include you.</div>`
          : `<div class="notice pine" style="margin-bottom:18px;">⏳ Waiting for everyone to add wishlists. Once the host draws names, your secret match will unlock right here on this same link!</div>`
      }

      <section class="card">
        <span class="eyebrow">Your Wishlist (Live)</span>
        <h2>What Would You Like, ${esc(me.name)}?</h2>
        <p class="muted" style="margin-bottom:14px;">Your Secret Santa sees updates here automatically — even after names are drawn.</p>

        <div class="grid-2" style="margin-bottom:10px;">
          <div class="field">
            <label for="my-w-title">Gift Idea</label>
            <input id="my-w-title" type="text" placeholder="e.g. Fellow Carter Travel Mug" />
          </div>
          <div class="field">
            <label for="my-w-url">Product Link (optional — Amazon, Target, etc.)</label>
            <input id="my-w-url" type="url" placeholder="https://..." />
          </div>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="my-w-add-btn">+ Add to My Wishlist</button>

        <div class="potluck-list" style="margin-top:14px;">
          ${
            wishlist.length === 0
              ? `<p class="muted">No items yet — browse popular websites below for ideas under $${esc(budget)}!</p>`
              : wishlist
                  .map(
                    (w, idx) => `
                <div class="wishlist-row">
                  <div>
                    <div class="potluck-item-name">${esc(w.title)}</div>
                    ${
                      w.url
                        ? `<a href="${esc(w.url)}" target="_blank" rel="noopener noreferrer" style="font-size:0.82rem;color:var(--pine);">${esc(
                            detectStoreName(w.url) || "View link"
                          )} ↗</a>`
                        : ""
                    }
                  </div>
                  <button type="button" class="btn btn-danger-ghost btn-sm js-my-w-del" data-idx="${idx}">Remove</button>
                </div>`
                  )
                  .join("")
          }
        </div>

        <div class="field" style="margin-top:14px;">
          <label for="my-w-notes">Sizes, Colors, or Helpful Hints</label>
          <textarea id="my-w-notes" placeholder="e.g. Size M, loves dark roast coffee & cozy socks, no scented candles">${esc(
            me.notes || ""
          )}</textarea>
        </div>
        <div class="btn-row" style="margin-top:10px;">
          <button type="button" class="btn btn-primary" id="my-w-save-notes">💾 Save Notes</button>
        </div>

        <div class="divider"></div>
        ${renderGiftSearchPanel(budget, "", "Search Popular Websites for Gift Ideas")}
      </section>
    `;
  }

  // Not unlocked yet — show roster + quick Join / Unlock form
  return `
    <section class="card" style="background:linear-gradient(135deg,#fff 0%,#f7f1e7 100%);">
      <div class="card-header" style="margin-bottom:10px;">
        <div>
          <span class="eyebrow">Dec 26 Morning · With Hot Chocolate</span>
          <h2>Secret Santa ($${esc(budget)} Gift Limit)</h2>
          <p class="muted">
            ${
              isDrawn
                ? "Names are drawn! Tap your name below and enter your 4-digit PIN to reveal your secret match."
                : "Join with your name and a quick 4-digit PIN (tip: use the last 4 digits of your phone number) to add your wishlist."
            }
          </p>
        </div>
        <span class="pill ${isDrawn ? "pine" : "gold"}">
          ${isDrawn ? "🎁 Matches Ready" : `👥 ${participants.length} joined`}
        </span>
      </div>

      ${
        participants.length > 0
          ? `
        <div style="margin-top:8px;">
          <div style="font-size:0.8rem;font-weight:700;color:var(--ink-muted);text-transform:uppercase;letter-spacing:0.06em;">
            Who's In (tap your name)
          </div>
          <div class="roster-grid">
            ${participants
              .map(
                (p) => `
              <button type="button" class="roster-pill ${p.wishlistCount > 0 ? "ready" : ""} js-pick-roster" data-id="${esc(p.id)}" data-name="${esc(p.name)}">
                <span>${esc(p.name)}</span>
                <span style="font-size:0.75rem;opacity:0.75;">
                  ${p.wishlistCount > 0 ? `· ${p.wishlistCount} wish${p.wishlistCount === 1 ? "" : "es"} ✓` : "· no wishes yet"}
                </span>
              </button>`
              )
              .join("")}
          </div>
        </div>
      `
          : ""
      }
    </section>

    <section class="card">
      <span class="step-tag eyebrow">Private Access</span>
      <h2 style="margin-bottom:6px;">${isDrawn ? "Unlock Your Secret Match" : "Join or Unlock Your Wishlist"}</h2>
      <p class="muted" style="margin-bottom:14px;">
        Pick any 4-digit PIN (we recommend the <strong>last 4 digits of your phone number</strong> so it's impossible to forget). Your phone remembers you automatically.
      </p>

      <div id="santa-auth-err" class="notice error hidden" style="margin-bottom:12px;"></div>

      <form id="santa-auth-form" class="grid-3" style="align-items:end;">
        <div class="field">
          <label for="sa-name">Your Name</label>
          <input id="sa-name" type="text" placeholder="e.g. Maya" required />
          <input id="sa-id" type="hidden" value="" />
        </div>
        <div class="field">
          <label for="sa-pin">4-Digit PIN (e.g. phone last 4)</label>
          <input id="sa-pin" type="password" inputmode="numeric" maxlength="4" pattern="\\d{4}" placeholder="••••" required />
        </div>
        <button type="submit" class="btn btn-accent">
          ${isDrawn ? "🔓 Unlock My Match" : "✨ Join & Add Wishlist"}
        </button>
      </form>
    </section>

    <section class="card">
      ${renderGiftSearchPanel(budget, "", "Browse Popular Websites for Gift Ideas")}
    </section>
  `;
}

function renderMatchSection(me, match, budget) {
  if (!santaSession.revealed) {
    return `
      <section class="card" style="text-align:center;padding:34px 24px;background:linear-gradient(180deg,#fff 0%,#faf4ea 100%);">
        <div style="font-size:3rem;margin-bottom:8px;">🎁</div>
        <h2>Your Secret Match is Ready, ${esc(me.name)}!</h2>
        <p class="muted" style="margin:6px 0 20px;">Make sure nobody is peeking over your shoulder before you tap below.</p>
        <button type="button" class="btn btn-accent btn-lg" id="reveal-match-btn">✨ Reveal My Secret Santa Match</button>
      </section>
    `;
  }

  const mWish = match.wishlist || [];
  return `
    <div class="reveal-banner">
      <div class="reveal-eyebrow">You are Secret Santa for</div>
      <div class="reveal-name">${esc(match.name)}</div>
      <div class="hero-meta-grid" style="justify-content:center;">
        <span class="hero-chip">☕ Dec 26 Morning</span>
        <span class="hero-chip">💵 $${esc(budget)} Limit</span>
      </div>
    </div>

    <section class="card">
      <div class="card-header" style="margin-bottom:10px;">
        <div>
          <span class="eyebrow">Live Wishlist</span>
          <h2>${esc(match.name)}'s Gift Ideas</h2>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" id="hide-match-btn">🙈 Hide</button>
      </div>
      ${
        mWish.length > 0
          ? `
        <div class="potluck-list">
          ${mWish
            .map(
              (item) => `
            <div class="wishlist-row">
              <div>
                <div class="potluck-item-name">${esc(item.title)}</div>
                ${
                  item.url
                    ? `<div class="potluck-by">${esc(detectStoreName(item.url) || "Direct store link")}</div>`
                    : `<div class="potluck-by">Tap Search to browse under $${esc(budget)}</div>`
                }
              </div>
              ${
                item.url
                  ? `<a class="btn btn-primary btn-sm" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">View Item ↗</a>`
                  : `<button type="button" class="btn btn-secondary btn-sm js-shop-item" data-q="${esc(item.title)}">🔍 Search</button>`
              }
            </div>`
            )
            .join("")}
        </div>
      `
          : `<p class="muted">${esc(match.name)} hasn't added items yet — check back anytime, or use the popular-store gift finder below!</p>`
      }
      ${
        match.notes
          ? `<div class="notice" style="margin-top:12px;"><strong>${esc(match.name)}'s Hints:</strong> ${esc(match.notes)}</div>`
          : ""
      }
      <div class="divider"></div>
      ${renderGiftSearchPanel(budget, mWish[0]?.title || "", `Shop Popular Websites for ${match.name}`)}
    </section>
  `;
}

// ---------- HOST MODAL ----------

function renderHostModal() {
  const body = document.getElementById("host-modal-body");
  if (!adminPin) {
    body.innerHTML = `
      <p class="muted" style="margin-bottom:14px;">
        Enter the Host PIN to manage Secret Santa participants, set couple exclusions, draw names, or reset a guest's PIN.
        ${backendMode === "local" ? "<br/><em>(Local preview default PIN: <strong>1225</strong>)</em>" : ""}
      </p>
      <div id="host-err" class="notice error hidden" style="margin-bottom:10px;"></div>
      <form id="host-login-form" class="grid-2" style="align-items:end;">
        <div class="field">
          <label for="host-pin-input">Host PIN</label>
          <input id="host-pin-input" type="password" inputmode="numeric" placeholder="Enter Host PIN" required />
        </div>
        <button type="submit" class="btn btn-primary">Unlock Host Controls</button>
      </form>
    `;
    document.getElementById("host-login-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const pin = document.getElementById("host-pin-input").value.trim();
      const errEl = document.getElementById("host-err");
      errEl.classList.add("hidden");
      try {
        const res = await apiPost("/api/admin/verify", { adminPin: pin });
        adminPin = pin;
        appData = res.data;
        renderHostModal();
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove("hidden");
      }
    });
    return;
  }

  const participants = appData.santa.participants || [];
  const exclusions = appData.santa.exclusions || [];
  const isDrawn = Boolean(appData.santa.drawnAt);

  body.innerHTML = `
    <div id="host-err" class="notice error hidden" style="margin-bottom:12px;"></div>

    <h3>1. Secret Santa Roster (${participants.length})</h3>
    <p class="muted" style="margin-bottom:10px;">Guests can add themselves from the invite link, or you can pre-add names here.</p>
    <form id="host-add-p" class="grid-2" style="margin-bottom:12px;">
      <input id="host-p-name" type="text" placeholder="Add participant name..." required />
      <button type="submit" class="btn btn-primary btn-sm">+ Add Participant</button>
    </form>

    <div class="potluck-list" style="margin-bottom:16px;">
      ${
        participants.length === 0
          ? `<p class="muted">No participants yet.</p>`
          : participants
              .map(
                (p) => `
            <div class="wishlist-row">
              <div>
                <strong>${esc(p.name)}</strong>
                <span class="muted" style="font-size:0.8rem;"> · ${p.hasPin ? "PIN set" : "no PIN yet"} · ${p.wishlistCount} wishes</span>
              </div>
              <div class="btn-row">
                ${
                  p.hasPin
                    ? `<button type="button" class="btn btn-secondary btn-sm js-host-reset-pin" data-id="${esc(p.id)}">Reset PIN</button>`
                    : ""
                }
                <button type="button" class="btn btn-danger-ghost btn-sm js-host-del-p" data-id="${esc(p.id)}">Remove</button>
              </div>
            </div>`
              )
              .join("")
      }
    </div>

    ${
      participants.length >= 4
        ? `
      <div class="divider"></div>
      <h3>2. Couple / Household Exclusions</h3>
      <div class="grid-3" style="margin-top:8px;align-items:end;">
        <select id="host-ex-a">
          ${participants.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}
        </select>
        <select id="host-ex-b">
          ${participants.map((p, i) => `<option value="${esc(p.id)}" ${i === 1 ? "selected" : ""}>${esc(p.name)}</option>`).join("")}
        </select>
        <button type="button" class="btn btn-secondary btn-sm" id="host-ex-add">+ Exclude Pair</button>
      </div>
      ${
        exclusions.length > 0
          ? `<div class="overnight-list" style="margin-top:10px;">
              ${exclusions
                .map((ex, idx) => {
                  const pa = participants.find((x) => x.id === ex.a);
                  const pb = participants.find((x) => x.id === ex.b);
                  if (!pa || !pb) return "";
                  return `<span class="overnight-chip">${esc(pa.name)} ↔ ${esc(pb.name)} <button type="button" class="js-host-ex-del" data-idx="${idx}">×</button></span>`;
                })
                .join("")}
            </div>`
          : ""
      }
    `
        : ""
    }

    <div class="divider"></div>
    <h3>${participants.length >= 4 ? "3" : "2"}. Draw Secret Santas</h3>
    <p class="muted" style="margin-bottom:12px;">
      Matches stay 100% private — even you won't see who anyone else drew. Everyone unlocks their match right from the invite link.
    </p>
    <button type="button" class="btn btn-accent btn-lg" id="host-draw-btn" ${participants.length < 3 ? "disabled" : ""}>
      🎲 ${isDrawn ? "Re-Draw Secret Santas" : "Draw Secret Santas Now"}
    </button>
    ${participants.length < 3 ? `<p class="muted" style="margin-top:6px;">Need at least 3 participants to draw.</p>` : ""}
  `;

  const showHostErr = (msg) => {
    const el = document.getElementById("host-err");
    el.textContent = msg;
    el.classList.remove("hidden");
  };

  document.getElementById("host-add-p").addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = document.getElementById("host-p-name");
    try {
      const res = await apiPost("/api/admin/add-participant", { adminPin, name: input.value.trim() });
      appData = res.data;
      renderHostModal();
      render();
      showToast("Participant added!");
    } catch (err) {
      showHostErr(err.message);
    }
  });

  body.querySelectorAll(".js-host-del-p").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        const res = await apiPost("/api/admin/remove-participant", { adminPin, participantId: btn.dataset.id });
        appData = res.data;
        renderHostModal();
        render();
      } catch (err) {
        showHostErr(err.message);
      }
    });
  });

  body.querySelectorAll(".js-host-reset-pin").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        const res = await apiPost("/api/admin/reset-pin", { adminPin, participantId: btn.dataset.id });
        appData = res.data;
        renderHostModal();
        showToast("PIN cleared — they can pick a new 4-digit PIN next time.");
      } catch (err) {
        showHostErr(err.message);
      }
    });
  });

  document.getElementById("host-ex-add")?.addEventListener("click", async () => {
    try {
      const res = await apiPost("/api/admin/exclusion", {
        adminPin,
        action: "add",
        a: document.getElementById("host-ex-a").value,
        b: document.getElementById("host-ex-b").value,
      });
      appData = res.data;
      renderHostModal();
    } catch (err) {
      showHostErr(err.message);
    }
  });

  body.querySelectorAll(".js-host-ex-del").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        const res = await apiPost("/api/admin/exclusion", {
          adminPin,
          action: "remove",
          index: Number(btn.dataset.idx),
        });
        appData = res.data;
        renderHostModal();
      } catch (err) {
        showHostErr(err.message);
      }
    });
  });

  document.getElementById("host-draw-btn").addEventListener("click", async () => {
    if (isDrawn && !confirm("Re-draw everyone? All existing Secret Santa matches will be replaced.")) return;
    try {
      const res = await apiPost("/api/admin/draw", { adminPin });
      appData = res.data;
      // Refresh own match if currently signed in
      if (santaSession?.id && santaSession?.pin) {
        const auth = await apiPost("/api/santa/auth", { participantId: santaSession.id, pin: santaSession.pin });
        santaSession.me = auth.me;
        santaSession.match = auth.match;
        santaSession.revealed = false;
      }
      renderHostModal();
      render();
      fireConfetti();
      showToast("Secret Santas drawn! Everyone can unlock their match now.");
    } catch (err) {
      showHostErr(err.message);
    }
  });
}

// ---------- MASTER RENDER & EVENT WIRING ----------

function render() {
  if (!appData) return;

  // Update tab buttons
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    const isAct = btn.dataset.tab === activeTab;
    btn.classList.toggle("active", isAct);
    btn.setAttribute("aria-selected", String(isAct));
  });

  const app = document.getElementById("app");
  if (activeTab === "flow") app.innerHTML = renderFlowTab();
  else if (activeTab === "potluck") app.innerHTML = renderPotluckTab();
  else app.innerHTML = renderSantaTab();

  wireActiveTabEvents(app);
}

function wireActiveTabEvents(root) {
  wireGiftSearchPanels(root);

  // Jump tab buttons
  root.querySelectorAll(".js-jump-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeTab = btn.dataset.tab;
      window.scrollTo({ top: 0, behavior: "smooth" });
      render();
    });
  });

  // Share / copy invite link (synchronous copy on desktop/webviews, native share on mobile)
  root.querySelector("#copy-share-link-btn")?.addEventListener("click", () => {
    const url = window.location.origin + window.location.pathname;
    const text = `🎄 Christmas at Bald Cypress (Dec 25–26) — schedule, overnight RSVP, potluck & $50 Secret Santa:`;
    const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    if (isMobile && navigator.share) {
      navigator.share({ title: "Christmas at Bald Cypress", text, url }).catch(() => {
        copyText(`${text}\n${url}`, "Invite link copied!");
      });
      return;
    }
    copyText(`${text}\n${url}`, "Invite link copied! Paste into any chat.");
  });

  // Overnight RSVP
  root.querySelector("#overnight-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = root.querySelector("#ov-name").value.trim();
    const guests = Number(root.querySelector("#ov-guests").value) || 1;
    try {
      const res = await apiPost("/api/overnight/add", { name, guests });
      appData = res.data;
      render();
      showToast(`Added ${name} to the sleepover list!`);
    } catch (err) {
      showToast(err.message);
    }
  });

  root.querySelectorAll(".js-remove-overnight").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        const res = await apiPost("/api/overnight/remove", { id: btn.dataset.id });
        appData = res.data;
        render();
      } catch (err) {
        showToast(err.message);
      }
    });
  });

  // Potluck events
  root.querySelectorAll(".js-potluck-start-claim").forEach((btn) => {
    btn.addEventListener("click", () => {
      claimingSlotKey = btn.dataset.key;
      render();
    });
  });

  root.querySelectorAll(".js-cancel-claim").forEach((btn) => {
    btn.addEventListener("click", () => {
      claimingSlotKey = null;
      render();
    });
  });

  root.querySelectorAll(".js-potluck-claim-form").forEach((form) => {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const by = form.querySelector('input[name="by"]').value.trim();
      const item = form.querySelector('input[name="dish"]').value.trim();
      try {
        const res = await apiPost("/api/potluck/claim", {
          categoryId: form.dataset.cat,
          itemId: form.dataset.item,
          by,
          item,
        });
        appData = res.data;
        claimingSlotKey = null;
        render();
        showToast("Signed up — thank you!");
      } catch (err) {
        showToast(err.message);
      }
    });
  });

  root.querySelectorAll(".js-potluck-add-form").forEach((form) => {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const item = form.querySelector('input[name="item"]').value.trim();
      const by = form.querySelector('input[name="by"]').value.trim();
      try {
        const res = await apiPost("/api/potluck/add", {
          categoryId: form.dataset.cat,
          item,
          by,
        });
        appData = res.data;
        render();
        showToast(`Added "${item}"!`);
      } catch (err) {
        showToast(err.message);
      }
    });
  });

  root.querySelectorAll(".js-potluck-remove").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        const res = await apiPost("/api/potluck/remove", {
          categoryId: btn.dataset.cat,
          itemId: btn.dataset.item,
        });
        appData = res.data;
        render();
        showToast("Removed from potluck.");
      } catch (err) {
        showToast(err.message);
      }
    });
  });

  // Secret Santa: pick roster pill
  root.querySelectorAll(".js-pick-roster").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nameInput = root.querySelector("#sa-name");
      const idInput = root.querySelector("#sa-id");
      const pinInput = root.querySelector("#sa-pin");
      if (nameInput) nameInput.value = btn.dataset.name;
      if (idInput) idInput.value = btn.dataset.id;
      pinInput?.focus();
    });
  });

  // Secret Santa: join/unlock form
  root.querySelector("#santa-auth-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = root.querySelector("#sa-name").value.trim();
    const id = root.querySelector("#sa-id").value.trim();
    const pin = root.querySelector("#sa-pin").value.trim();
    const errEl = root.querySelector("#santa-auth-err");
    errEl.classList.add("hidden");
    try {
      // Only send participantId if name matches the clicked pill
      const matchedRoster = appData.santa.participants.find(
        (p) => p.id === id && p.name.toLowerCase() === name.toLowerCase()
      );
      const res = await apiPost("/api/santa/auth", {
        participantId: matchedRoster ? matchedRoster.id : undefined,
        name,
        pin,
      });
      appData = res.data;
      santaSession = {
        id: res.me.id,
        name: res.me.name,
        pin,
        me: res.me,
        match: res.match,
        revealed: false,
      };
      saveMySession(res.me.id, res.me.name, pin);
      render();
      showToast(`Welcome, ${res.me.name}!`);
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    }
  });

  // Secret Santa: switch person
  root.querySelector("#santa-switch-user")?.addEventListener("click", () => {
    clearMySession();
    render();
  });

  // Secret Santa: reveal / hide match
  root.querySelector("#reveal-match-btn")?.addEventListener("click", () => {
    santaSession.revealed = true;
    render();
    fireConfetti();
  });
  root.querySelector("#hide-match-btn")?.addEventListener("click", () => {
    santaSession.revealed = false;
    render();
  });

  // Secret Santa: search recipient wishlist item
  root.querySelectorAll(".js-shop-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      const input = root.querySelector(".js-gift-query");
      if (input) {
        input.value = btn.dataset.q;
        input.dispatchEvent(new Event("input"));
        input.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });
  });

  // Secret Santa: own wishlist add / remove / notes
  root.querySelector("#my-w-add-btn")?.addEventListener("click", async () => {
    const titleEl = root.querySelector("#my-w-title");
    const urlEl = root.querySelector("#my-w-url");
    const title = titleEl.value.trim();
    if (!title) {
      showToast("Enter a gift idea first.");
      return;
    }
    const nextList = [...(santaSession.me.wishlist || []), { title, url: normalizeUrl(urlEl.value) }];
    try {
      const res = await apiPost("/api/santa/wishlist", {
        participantId: santaSession.id,
        pin: santaSession.pin,
        wishlist: nextList,
        notes: root.querySelector("#my-w-notes").value,
      });
      appData = res.data;
      santaSession.me = res.me;
      render();
      showToast("Added to your wishlist!");
    } catch (err) {
      showToast(err.message);
    }
  });

  root.querySelectorAll(".js-my-w-del").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const nextList = [...(santaSession.me.wishlist || [])];
      nextList.splice(Number(btn.dataset.idx), 1);
      try {
        const res = await apiPost("/api/santa/wishlist", {
          participantId: santaSession.id,
          pin: santaSession.pin,
          wishlist: nextList,
          notes: santaSession.me.notes || "",
        });
        appData = res.data;
        santaSession.me = res.me;
        render();
      } catch (err) {
        showToast(err.message);
      }
    });
  });

  root.querySelector("#my-w-save-notes")?.addEventListener("click", async () => {
    const notes = root.querySelector("#my-w-notes").value;
    try {
      const res = await apiPost("/api/santa/wishlist", {
        participantId: santaSession.id,
        pin: santaSession.pin,
        wishlist: santaSession.me.wishlist || [],
        notes,
      });
      appData = res.data;
      santaSession.me = res.me;
      showToast("Wishlist notes saved!");
    } catch (err) {
      showToast(err.message);
    }
  });
}

// ---------- BOOT ----------

document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    activeTab = btn.dataset.tab;
    render();
  });
});

document.getElementById("open-host-btn").addEventListener("click", () => {
  document.getElementById("host-modal").classList.remove("hidden");
  renderHostModal();
});

document.getElementById("close-host-btn").addEventListener("click", () => {
  document.getElementById("host-modal").classList.add("hidden");
});

document.getElementById("host-modal").addEventListener("click", (e) => {
  if (e.target.id === "host-modal") {
    document.getElementById("host-modal").classList.add("hidden");
  }
});

(async () => {
  await refreshState();
  render();

  // Keep potluck, overnight headcount & wishlists fresh in real time when using Firebase
  setInterval(async () => {
    if (document.hidden) return;
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (claimingSlotKey) return;
    try {
      await refreshState();
      render();
    } catch {
      // silent background refresh
    }
  }, 12000);
})();
