// Popular online stores with automatic max-budget filtering

export const POPULAR_STORES = [
  {
    id: "amazon",
    name: "Amazon",
    color: "#E47911",
    buildUrl: (query, budget) => {
      const q = encodeURIComponent(query || "best holiday gifts");
      const cents = Math.round((Number(budget) || 50) * 100);
      return `https://www.amazon.com/s?k=${q}&rh=p_36%3A-${cents}`;
    },
  },
  {
    id: "target",
    name: "Target",
    color: "#CC0000",
    buildUrl: (query, budget) => {
      const q = encodeURIComponent(query || "gifts");
      const max = Math.round(Number(budget) || 50);
      return `https://www.target.com/s?searchTerm=${q}&maxPrice=${max}`;
    },
  },
  {
    id: "walmart",
    name: "Walmart",
    color: "#0071DC",
    buildUrl: (query, budget) => {
      const q = encodeURIComponent(query || "gifts");
      const max = Math.round(Number(budget) || 50);
      return `https://www.walmart.com/search?q=${q}&max_price=${max}`;
    },
  },
  {
    id: "bestbuy",
    name: "Best Buy",
    color: "#0046BE",
    buildUrl: (query, budget) => {
      const q = encodeURIComponent(`${query || "tech gifts"} under $${Math.round(Number(budget) || 50)}`);
      return `https://www.bestbuy.com/site/searchpage.jsp?st=${q}`;
    },
  },
  {
    id: "etsy",
    name: "Etsy",
    color: "#F1641E",
    buildUrl: (query, budget) => {
      const q = encodeURIComponent(query || "unique gifts");
      const max = Math.round(Number(budget) || 50);
      return `https://www.etsy.com/search?q=${q}&max=${max}`;
    },
  },
  {
    id: "rei",
    name: "REI",
    color: "#1B4D3E",
    buildUrl: (query, budget) => {
      const q = encodeURIComponent(query || "gifts");
      const max = Math.round(Number(budget) || 50);
      return `https://www.rei.com/search?q=${q}&ir=q%3A${q}&r=price%3A0-${max}`;
    },
  },
  {
    id: "uncommongoods",
    name: "Uncommon Goods",
    color: "#2E6F95",
    buildUrl: (query, budget) => {
      const q = encodeURIComponent(query || "gifts");
      const max = Math.round(Number(budget) || 50);
      return `https://www.uncommongoods.com/search?q=${q}&maxPrice=${max}`;
    },
  },
  {
    id: "google",
    name: "Google Shopping",
    color: "#4285F4",
    buildUrl: (query, budget) => {
      const q = encodeURIComponent(`${query || "popular gifts"} under $${Math.round(Number(budget) || 50)}`);
      return `https://www.google.com/search?tbm=shop&q=${q}`;
    },
  },
];

export const GIFT_IDEA_CHIPS = [
  "Specialty coffee",
  "Cozy throw blanket",
  "Board game",
  "Insulated mug",
  "Portable speaker",
  "Kitchen gadget",
  "Scented candle",
  "Lego set",
  "Skincare gift set",
  "Wool socks",
  "Cookbook",
  "Wine & cocktail set",
];

export function detectStoreName(url) {
  if (!url) return "";
  try {
    const host = new URL(url.startsWith("http") ? url : `https://${url}`).hostname.replace(/^www\./, "");
    if (host.includes("amazon.")) return "Amazon";
    if (host.includes("target.")) return "Target";
    if (host.includes("walmart.")) return "Walmart";
    if (host.includes("bestbuy.")) return "Best Buy";
    if (host.includes("etsy.")) return "Etsy";
    if (host.includes("rei.")) return "REI";
    if (host.includes("uncommongoods.")) return "Uncommon Goods";
    if (host.includes("sephora.")) return "Sephora";
    if (host.includes("nordstrom.")) return "Nordstrom";
    if (host.includes("apple.")) return "Apple";
    if (host.includes("nike.")) return "Nike";
    return host.split(".")[0].replace(/^./, (c) => c.toUpperCase());
  } catch {
    return "";
  }
}

export function normalizeUrl(url) {
  const trimmed = (url || "").trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[\w-]+\.[\w.-]+/.test(trimmed)) return `https://${trimmed}`;
  return "";
}
