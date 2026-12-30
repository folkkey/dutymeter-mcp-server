/**
 * DutyMeter Deterministic 2026–2028 Cross-Border Landed Cost Engine
 * Remote Streamable-HTTP MCP Worker Edition (Zero Dependencies)
 *
 * Parity-locked with https://dutymeter.com/ and packages/sheets-addon-dutymeter/src/engine.js:
 * - US: EO 14256 (2025-05-02), EO 14324 (2025-08-29), CBP IFR (2026-06-24),
 *   Postal transition (2027-01-20), Statutory Repeal (2027-07-01),
 *   FY2027 MPF ($2.77 automated informal, $7.61 postal, 0.3464% min $34.58 / max $670.86 formal).
 * - EU (27 member states): Jul 1, 2026 €3.00/HS-line flat duty (<= €150),
 *   enacted €2.00 Union Handling Fee (Reg. (EU) 2026/2108 & 2026/2152, effective Nov 1, 2026; €0.50 EU 3PL benchmark),
 *   Jul 1, 2028 EU Customs Data Hub full ad valorem transition.
 * - Japan: ¥10,000 threshold, 60% personal-use retail valuation (<= ¥16,666) vs 100% B2C CIF,
 *   mandatory exclusions for HS 61 knitwear / HS 4202 leather bags / HS 64 footwear,
 *   statutory 2-step JCT truncation (7.8% National + 22/78 Local = 10%, or 8% reduced food).
 * - UK (£135), Canada (CUSMA CAD 40/150 vs non-CUSMA CAD 20), Australia (AUD 1,000 + 10% GST).
 */

export const ENGINE_VERSION = "2027.1.1";
export const STATUTORY_VERIFIED_DATE = "2026-12-30";
export const DUTYMETER_SITE_URL = "https://dutymeter.com";
export const ESTIMATE_DISCLAIMER =
  "Reference estimate for 2026–2028 cross-border tariff planning based on published statutory rules and reference ECB FX rates. Not legal, customs brokerage, or tax advice; verify final HS classification and binding tariff rulings with a licensed customs broker.";

export const DEFAULT_FX_SNAPSHOT = Object.freeze({
  base: "EUR",
  date: "2026-12-29",
  source: "Built-in ECB reference snapshot (DutyMeter)",
  rates: Object.freeze({
    EUR: 1,
    AUD: 1.6385,
    BRL: 6.0564,
    CAD: 1.5336,
    CHF: 0.9242,
    CNY: 7.1143,
    CZK: 24.544,
    DKK: 7.4758,
    GBP: 0.83415,
    HKD: 8.3566,
    HUF: 365.35,
    IDR: 19694.42,
    ILS: 3.5393,
    INR: 99.767,
    ISK: 135.6,
    JPY: 173.57,
    KRW: 1419.4,
    MXN: 21.2143,
    MYR: 4.4349,
    NOK: 10.6435,
    NZD: 1.9868,
    PHP: 68.513,
    PLN: 4.435,
    RON: 5.3496,
    SEK: 11.238,
    SGD: 1.3864,
    THB: 36.224,
    TRY: 55.0983,
    USD: 1.0662,
    ZAR: 19.0686,
  }),
});

export const EU_RULE_DATES = Object.freeze({
  FLAT_DUTY_3EUR: "2026-07-01",
  UNION_HANDLING_FEE_2EUR: "2026-11-01",
  IOSS_CAP_REMOVAL: "2028-07-01",
});

export const US_RULE_DATES = Object.freeze({
  EO_14256_CN_HK: "2025-05-02",
  EO_14324_GLOBAL: "2025-08-29",
  CBP_IFR_EXTENSION: "2026-06-24",
  POSTAL_TRANSITION: "2027-01-20",
  STATUTORY_REPEAL: "2027-07-01",
});

function makeEuCountry(code, name, standardTaxRate, reducedFoodTaxRate, reducedBookTaxRate) {
  return Object.freeze({
    code,
    name,
    jurisdiction: "EU",
    isEuMember: true,
    currency: "EUR",
    standardTaxRate,
    reducedFoodTaxRate,
    reducedBookTaxRate,
  });
}

export const DESTINATION_COUNTRIES = Object.freeze({
  US: Object.freeze({ code: "US", name: "United States", jurisdiction: "US", isEuMember: false, currency: "USD", standardTaxRate: 0, reducedFoodTaxRate: 0, reducedBookTaxRate: 0 }),
  JP: Object.freeze({ code: "JP", name: "Japan", jurisdiction: "JP", isEuMember: false, currency: "JPY", standardTaxRate: 0.1, reducedFoodTaxRate: 0.08, reducedBookTaxRate: 0.1 }),
  GB: Object.freeze({ code: "GB", name: "United Kingdom", jurisdiction: "GB", isEuMember: false, currency: "GBP", standardTaxRate: 0.2, reducedFoodTaxRate: 0, reducedBookTaxRate: 0 }),
  CA: Object.freeze({ code: "CA", name: "Canada", jurisdiction: "CA", isEuMember: false, currency: "CAD", standardTaxRate: 0.05, reducedFoodTaxRate: 0, reducedBookTaxRate: 0.05 }),
  AU: Object.freeze({ code: "AU", name: "Australia", jurisdiction: "AU", isEuMember: false, currency: "AUD", standardTaxRate: 0.1, reducedFoodTaxRate: 0.1, reducedBookTaxRate: 0.1 }),
  AT: makeEuCountry("AT", "Austria", 0.2, 0.1, 0.1),
  BE: makeEuCountry("BE", "Belgium", 0.21, 0.06, 0.06),
  BG: makeEuCountry("BG", "Bulgaria", 0.2, 0.2, 0.09),
  HR: makeEuCountry("HR", "Croatia", 0.25, 0.13, 0.05),
  CY: makeEuCountry("CY", "Cyprus", 0.19, 0.05, 0.05),
  CZ: makeEuCountry("CZ", "Czechia", 0.21, 0.12, 0.0),
  DK: makeEuCountry("DK", "Denmark", 0.25, 0.25, 0.25),
  EE: makeEuCountry("EE", "Estonia", 0.24, 0.24, 0.09),
  FI: makeEuCountry("FI", "Finland", 0.255, 0.135, 0.135),
  FR: makeEuCountry("FR", "France", 0.2, 0.055, 0.055),
  DE: makeEuCountry("DE", "Germany", 0.19, 0.07, 0.07),
  GR: makeEuCountry("GR", "Greece", 0.24, 0.13, 0.06),
  HU: makeEuCountry("HU", "Hungary", 0.27, 0.18, 0.05),
  IE: makeEuCountry("IE", "Ireland", 0.23, 0.0, 0.0),
  IT: makeEuCountry("IT", "Italy", 0.22, 0.1, 0.04),
  LV: makeEuCountry("LV", "Latvia", 0.21, 0.12, 0.05),
  LT: makeEuCountry("LT", "Lithuania", 0.21, 0.21, 0.09),
  LU: makeEuCountry("LU", "Luxembourg", 0.17, 0.03, 0.03),
  MT: makeEuCountry("MT", "Malta", 0.18, 0.0, 0.05),
  NL: makeEuCountry("NL", "Netherlands", 0.21, 0.09, 0.09),
  PL: makeEuCountry("PL", "Poland", 0.23, 0.05, 0.05),
  PT: makeEuCountry("PT", "Portugal", 0.23, 0.06, 0.06),
  RO: makeEuCountry("RO", "Romania", 0.21, 0.11, 0.11),
  SK: makeEuCountry("SK", "Slovakia", 0.23, 0.19, 0.05),
  SI: makeEuCountry("SI", "Slovenia", 0.22, 0.095, 0.05),
  ES: makeEuCountry("ES", "Spain", 0.21, 0.1, 0.04),
  SE: makeEuCountry("SE", "Sweden", 0.25, 0.12, 0.06),
});

export const EU_MEMBER_CODES = Object.freeze(
  Object.values(DESTINATION_COUNTRIES)
    .filter((c) => c.isEuMember)
    .map((c) => c.code)
);

export const PRODUCT_CATEGORIES = Object.freeze({
  apparel_woven: Object.freeze({
    id: "apparel_woven",
    name: "Woven Apparel (HS 6205)",
    hsPrefix: "6205",
    mfnRates: Object.freeze({ US: 0.165, EU: 0.12, JP: 0.091, GB: 0.12, CA: 0.17, AU: 0.05 }),
    usCnSec301Default: 0.075,
    jpDutyFreeExcluded: false,
    taxTreatment: "STANDARD",
  }),
  apparel_knit: Object.freeze({
    id: "apparel_knit",
    name: "Knitted Apparel (HS 6109)",
    hsPrefix: "6109",
    mfnRates: Object.freeze({ US: 0.165, EU: 0.12, JP: 0.109, GB: 0.12, CA: 0.18, AU: 0.05 }),
    usCnSec301Default: 0.075,
    jpDutyFreeExcluded: true,
    taxTreatment: "STANDARD",
  }),
  leather_bags: Object.freeze({
    id: "leather_bags",
    name: "Leather Bags & Wallets (HS 4202)",
    hsPrefix: "4202",
    mfnRates: Object.freeze({ US: 0.09, EU: 0.03, JP: 0.14, GB: 0.02, CA: 0.1, AU: 0.05 }),
    usCnSec301Default: 0.25,
    jpDutyFreeExcluded: true,
    taxTreatment: "STANDARD",
  }),
  leather_footwear: Object.freeze({
    id: "leather_footwear",
    name: "Leather Footwear & Boots (HS 6403)",
    hsPrefix: "6403",
    mfnRates: Object.freeze({ US: 0.085, EU: 0.08, JP: 0.3, GB: 0.08, CA: 0.18, AU: 0.05 }),
    usCnSec301Default: 0.075,
    jpDutyFreeExcluded: true,
    taxTreatment: "STANDARD",
  }),
  sneakers_textile: Object.freeze({
    id: "sneakers_textile",
    name: "Textile Sneakers (HS 6404)",
    hsPrefix: "6404",
    mfnRates: Object.freeze({ US: 0.2, EU: 0.169, JP: 0.08, GB: 0.16, CA: 0.18, AU: 0.05 }),
    usCnSec301Default: 0.075,
    jpDutyFreeExcluded: true,
    taxTreatment: "STANDARD",
  }),
  consumer_electronics: Object.freeze({
    id: "consumer_electronics",
    name: "Consumer Electronics (HS 8517)",
    hsPrefix: "8517",
    mfnRates: Object.freeze({ US: 0.0, EU: 0.0, JP: 0.0, GB: 0.0, CA: 0.0, AU: 0.0 }),
    usCnSec301Default: 0.075,
    jpDutyFreeExcluded: false,
    taxTreatment: "STANDARD",
  }),
  cosmetics_skincare: Object.freeze({
    id: "cosmetics_skincare",
    name: "Cosmetics & Skincare (HS 3304)",
    hsPrefix: "3304",
    mfnRates: Object.freeze({ US: 0.0, EU: 0.0, JP: 0.0, GB: 0.0, CA: 0.065, AU: 0.05 }),
    usCnSec301Default: 0.25,
    jpDutyFreeExcluded: false,
    taxTreatment: "STANDARD",
  }),
  toys_games: Object.freeze({
    id: "toys_games",
    name: "Toys & Collectibles (HS 9503)",
    hsPrefix: "9503",
    mfnRates: Object.freeze({ US: 0.0, EU: 0.047, JP: 0.039, GB: 0.04, CA: 0.0, AU: 0.05 }),
    usCnSec301Default: 0.0,
    jpDutyFreeExcluded: false,
    taxTreatment: "STANDARD",
  }),
  home_kitchen: Object.freeze({
    id: "home_kitchen",
    name: "Home & Kitchen (HS 7323)",
    hsPrefix: "7323",
    mfnRates: Object.freeze({ US: 0.034, EU: 0.032, JP: 0.039, GB: 0.02, CA: 0.065, AU: 0.05 }),
    usCnSec301Default: 0.25,
    jpDutyFreeExcluded: false,
    taxTreatment: "STANDARD",
  }),
  watches_jewelry: Object.freeze({
    id: "watches_jewelry",
    name: "Watches & Jewelry (HS 7117)",
    hsPrefix: "7117",
    mfnRates: Object.freeze({ US: 0.11, EU: 0.04, JP: 0.037, GB: 0.04, CA: 0.085, AU: 0.05 }),
    usCnSec301Default: 0.075,
    jpDutyFreeExcluded: false,
    taxTreatment: "STANDARD",
  }),
  supplements_food: Object.freeze({
    id: "supplements_food",
    name: "Supplements & Food (HS 2106)",
    hsPrefix: "2106",
    mfnRates: Object.freeze({ US: 0.064, EU: 0.128, JP: 0.12, GB: 0.12, CA: 0.095, AU: 0.04 }),
    usCnSec301Default: 0.075,
    jpDutyFreeExcluded: false,
    taxTreatment: "REDUCED_FOOD",
  }),
  books_printed: Object.freeze({
    id: "books_printed",
    name: "Printed Books (HS 4901)",
    hsPrefix: "4901",
    mfnRates: Object.freeze({ US: 0.0, EU: 0.0, JP: 0.0, GB: 0.0, CA: 0.0, AU: 0.0 }),
    usCnSec301Default: 0.0,
    jpDutyFreeExcluded: false,
    taxTreatment: "REDUCED_BOOK",
  }),
  auto_parts: Object.freeze({
    id: "auto_parts",
    name: "Automotive Parts (HS 8708)",
    hsPrefix: "8708",
    mfnRates: Object.freeze({ US: 0.025, EU: 0.045, JP: 0.0, GB: 0.04, CA: 0.06, AU: 0.05 }),
    usCnSec301Default: 0.25,
    jpDutyFreeExcluded: false,
    taxTreatment: "STANDARD",
  }),
  sporting_goods: Object.freeze({
    id: "sporting_goods",
    name: "Sporting & Outdoor Gear (HS 9506)",
    hsPrefix: "9506",
    mfnRates: Object.freeze({ US: 0.046, EU: 0.027, JP: 0.032, GB: 0.02, CA: 0.07, AU: 0.05 }),
    usCnSec301Default: 0.075,
    jpDutyFreeExcluded: false,
    taxTreatment: "STANDARD",
  }),
});

export function normalizeCountryCode(raw, fallback) {
  const clean = String(raw == null ? "" : raw).trim().toUpperCase();
  if (!clean) return fallback;
  const aliases = {
    UK: "GB",
    "UNITED KINGDOM": "GB",
    BRITAIN: "GB",
    USA: "US",
    "UNITED STATES": "US",
    EU: "DE",
    JPN: "JP",
    JAPAN: "JP",
    GERMANY: "DE",
    FRANCE: "FR",
    SPAIN: "ES",
    ITALY: "IT",
    NETHERLANDS: "NL",
    BELGIUM: "BE",
    POLAND: "PL",
    SWEDEN: "SE",
    AUSTRIA: "AT",
    IRELAND: "IE",
    PORTUGAL: "PT",
    CHINA: "CN",
    VIETNAM: "VN",
    INDIA: "IN",
    MEXICO: "MX",
    CANADA: "CA",
    AUSTRALIA: "AU",
    KOREA: "KR",
    "SOUTH KOREA": "KR",
  };
  return aliases[clean] || clean;
}

export function normalizeCategoryId(raw) {
  const clean = String(raw == null ? "" : raw)
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (!clean) return "apparel_woven";
  if (PRODUCT_CATEGORIES[clean]) return clean;

  const aliases = {
    apparel: "apparel_woven",
    clothing: "apparel_woven",
    woven: "apparel_woven",
    shirt: "apparel_woven",
    knit: "apparel_knit",
    knitwear: "apparel_knit",
    hoodie: "apparel_knit",
    tshirt: "apparel_knit",
    sweater: "apparel_knit",
    bags: "leather_bags",
    handbag: "leather_bags",
    leather: "leather_bags",
    wallet: "leather_bags",
    shoes: "sneakers_textile",
    sneakers: "sneakers_textile",
    footwear: "leather_footwear",
    boots: "leather_footwear",
    electronics: "consumer_electronics",
    tech: "consumer_electronics",
    gadgets: "consumer_electronics",
    cosmetics: "cosmetics_skincare",
    skincare: "cosmetics_skincare",
    beauty: "cosmetics_skincare",
    toys: "toys_games",
    games: "toys_games",
    home: "home_kitchen",
    kitchen: "home_kitchen",
    watches: "watches_jewelry",
    jewelry: "watches_jewelry",
    supplements: "supplements_food",
    food: "supplements_food",
    books: "books_printed",
    auto: "auto_parts",
    sports: "sporting_goods",
    outdoor: "sporting_goods",
  };
  return aliases[clean] || "apparel_woven";
}

export function normalizeEffectiveDate(raw, defaultDate = "2026-11-15") {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getUTCFullYear();
    const m = String(raw.getUTCMonth() + 1).padStart(2, "0");
    const d = String(raw.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  const str = String(raw == null ? "" : raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  if (/^\d{4}$/.test(str)) return `${str}-07-15`;
  return defaultDate;
}

export function roundMoney(amount, currency) {
  const safe = Number.isFinite(amount) ? amount : 0;
  const decimals = String(currency || "USD").toUpperCase() === "JPY" ? 0 : 2;
  const factor = Math.pow(10, decimals);
  return Math.round((safe + Number.EPSILON) * factor) / factor;
}

export function isValidFxSnapshot(payload) {
  if (!payload || typeof payload !== "object") return false;
  if (payload.base !== "EUR") return false;
  if (typeof payload.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(payload.date)) {
    return false;
  }
  if (!payload.rates || typeof payload.rates !== "object") return false;
  const required = ["EUR", "USD", "GBP", "JPY", "CAD", "AUD"];
  for (let i = 0; i < required.length; i += 1) {
    const val = payload.rates[required[i]];
    if (typeof val !== "number" || !Number.isFinite(val) || val <= 0) {
      return false;
    }
  }
  return true;
}

export function convertCurrency(amount, fromCurrency, toCurrency, fxSnapshot) {
  const val = Number(amount);
  if (!Number.isFinite(val)) return 0;
  const from = String(fromCurrency || "USD").trim().toUpperCase();
  const to = String(toCurrency || "USD").trim().toUpperCase();
  if (from === to) return val;

  const rates = (fxSnapshot && fxSnapshot.rates) || DEFAULT_FX_SNAPSHOT.rates;
  const fromRate = rates[from] || DEFAULT_FX_SNAPSHOT.rates[from];
  const toRate = rates[to] || DEFAULT_FX_SNAPSHOT.rates[to];
  if (!fromRate || !toRate) {
    throw new Error(`Unsupported currency conversion: ${from} -> ${to}`);
  }
  return val * (toRate / fromRate);
}

function getDestVatRate(destInfo, categoryInfo) {
  if (categoryInfo.taxTreatment === "REDUCED_FOOD") {
    return destInfo.reducedFoodTaxRate;
  }
  if (categoryInfo.taxTreatment === "REDUCED_BOOK") {
    return destInfo.reducedBookTaxRate;
  }
  return destInfo.standardTaxRate;
}

/**
 * Builds canonical https://dutymeter.com/?...&utm_source=mcp permalink matching
 * apps/s2-landed-cost/src/lib/calc-permalink.ts query parameters.
 */
export function buildDutyMeterPermalink(fields = {}, baseUrl = DUTYMETER_SITE_URL) {
  const cleanOrigin = String(baseUrl || DUTYMETER_SITE_URL).replace(/\/+$/, "");
  const params = new URLSearchParams();

  if (fields.origin) params.set("origin", String(fields.origin).toUpperCase());
  if (fields.dest) params.set("dest", String(fields.dest).toUpperCase());
  if (fields.cat) params.set("cat", String(fields.cat));
  if (fields.val !== undefined && fields.val !== null && fields.val !== "") {
    params.set("val", String(fields.val));
  }
  if (fields.ship !== undefined && fields.ship !== null && fields.ship !== "") {
    params.set("ship", String(fields.ship));
  }
  if (fields.cur) params.set("cur", String(fields.cur).toUpperCase());
  if (fields.date) params.set("date", String(fields.date));
  if (fields.incoterm) params.set("incoterm", String(fields.incoterm).toUpperCase());
  if (fields.mode && fields.mode !== "B2C_COMMERCIAL") {
    params.set("mode", String(fields.mode).toUpperCase());
  }
  if (fields.channel && fields.channel !== "EXPRESS_COURIER") {
    params.set("channel", String(fields.channel).toUpperCase());
  }
  if (fields.lines && Number(fields.lines) > 1) {
    params.set("lines", String(Math.round(Number(fields.lines))));
  }
  if (fields.euWh) {
    params.set("euWh", "1");
  }
  if (fields.extraTariff !== undefined && fields.extraTariff !== null && fields.extraTariff !== "") {
    params.set("extraTariff", String(fields.extraTariff));
  }
  if (fields.customDuty !== undefined && fields.customDuty !== null && fields.customDuty !== "") {
    params.set("customDuty", String(fields.customDuty));
  }
  params.set("utm_source", "mcp");

  return `${cleanOrigin}/?${params.toString()}`;
}

/**
 * Core deterministic 2026–2028 landed-cost calculator.
 */
export function calculateLandedCost(rawInput, fxSnapshot) {
  const input = rawInput || {};
  const origin = normalizeCountryCode(input.originCountry, "CN");
  const destCode = normalizeCountryCode(input.destinationCountry, "US");
  const destInfo = DESTINATION_COUNTRIES[destCode];
  if (!destInfo) {
    throw new Error(
      `Unsupported destination country: '${destCode}'. Supported markets: ${Object.keys(DESTINATION_COUNTRIES).join(", ")}`
    );
  }

  const categoryId = normalizeCategoryId(input.categoryId);
  const categoryInfo = PRODUCT_CATEGORIES[categoryId];
  const effectiveDate = normalizeEffectiveDate(input.effectiveDate, "2026-11-15");
  const currency = String(input.currency || destInfo.currency).trim().toUpperCase();
  const itemPrice = Math.max(0, Number(input.itemPrice) || 0);
  const shippingCost = Math.max(0, Number(input.shippingCost) || 0);
  const distinctItemLines = Math.max(1, Math.min(50, Math.round(Number(input.distinctItemLines) || 1)));
  const euWarehouseDispatched = Boolean(input.euWarehouseDispatched);
  const includeEuUhf =
    input.includeEuUhf !== undefined
      ? Boolean(input.includeEuUhf)
      : effectiveDate >= EU_RULE_DATES.UNION_HANDLING_FEE_2EUR;
  const shippingChannel =
    String(input.shippingChannel || "EXPRESS_COURIER").trim().toUpperCase() === "POSTAL"
      ? "POSTAL"
      : "EXPRESS_COURIER";
  const importMode =
    String(input.importMode || "B2C_COMMERCIAL").trim().toUpperCase() === "PERSONAL"
      ? "PERSONAL"
      : "B2C_COMMERCIAL";

  const activeFx = isValidFxSnapshot(fxSnapshot) ? fxSnapshot : DEFAULT_FX_SNAPSHOT;
  const destCurrency = destInfo.currency;

  const goodsDestExact = convertCurrency(itemPrice, currency, destCurrency, activeFx);
  const shipDestExact = convertCurrency(shippingCost, currency, destCurrency, activeFx);
  const goodsDest = roundMoney(goodsDestExact, destCurrency);
  const shipDest = roundMoney(shipDestExact, destCurrency);
  const cifDest = roundMoney(goodsDestExact + shipDestExact, destCurrency);

  let mfnRate = categoryInfo.mfnRates[destInfo.jurisdiction] || 0;
  let customDutyUsed = false;
  if (input.customDutyRate !== undefined && input.customDutyRate !== null && input.customDutyRate !== "") {
    const parsedCustom = Number(input.customDutyRate);
    if (Number.isFinite(parsedCustom) && parsedCustom >= 0) {
      mfnRate = parsedCustom > 1 ? parsedCustom / 100 : parsedCustom;
      customDutyUsed = true;
    }
  }

  let extraTariffRate = 0;
  let extraTariffExplicit = false;
  if (input.extraTariffPct !== undefined && input.extraTariffPct !== null && input.extraTariffPct !== "") {
    const parsedExtra = Number(input.extraTariffPct);
    if (Number.isFinite(parsedExtra) && parsedExtra >= 0) {
      extraTariffRate = parsedExtra > 1 ? parsedExtra / 100 : parsedExtra;
      extraTariffExplicit = true;
    }
  } else if (
    destInfo.jurisdiction === "US" &&
    (origin === "CN" || origin === "HK") &&
    input.includeCnSec301Default !== false
  ) {
    extraTariffRate = categoryInfo.usCnSec301Default || 0;
  }

  let customsValuationMethod = "CIF";
  let customsValueDest = cifDest;
  let deMinimisExempt = false;
  let adValoremDutyDest = 0;
  let flatDutyDest = 0;
  let additionalTariffDest = 0;
  let mpfDest = 0;
  let unionHandlingFeeDest = 0;
  let vatOrGstRate = getDestVatRate(destInfo, categoryInfo);
  let vatOrGstDest = 0;
  let ruleSummary = "";

  if (
    origin === destCode ||
    (destInfo.isEuMember && DESTINATION_COUNTRIES[origin] && DESTINATION_COUNTRIES[origin].isEuMember)
  ) {
    customsValuationMethod = "DOMESTIC_OR_INTRA_EU";
    customsValueDest = goodsDest;
    deMinimisExempt = true;
    vatOrGstRate = 0;
    ruleSummary = "Domestic or intra-EU movement — no import customs duty.";
  } else if (destInfo.jurisdiction === "US") {
    customsValuationMethod = "FOB";
    customsValueDest = goodsDest;
    const isCnHk = origin === "CN" || origin === "HK";
    const sec321Suspended =
      effectiveDate >= US_RULE_DATES.EO_14324_GLOBAL ||
      (isCnHk && effectiveDate >= US_RULE_DATES.EO_14256_CN_HK);

    if (!sec321Suspended && goodsDest <= 800) {
      deMinimisExempt = true;
      ruleSummary = "US legacy Section 321 (<= $800 duty-free).";
    } else {
      deMinimisExempt = false;
      adValoremDutyDest = roundMoney(goodsDest * mfnRate, "USD");
      additionalTariffDest = roundMoney(goodsDest * extraTariffRate, "USD");
      if (goodsDest > 2500) {
        const rawMpf = goodsDest * 0.003464;
        mpfDest = roundMoney(Math.min(670.86, Math.max(34.58, rawMpf)), "USD");
        ruleSummary = "US Formal Entry (> $2,500 FOB): MFN + Sec 301/Extra + FY2027 Formal MPF ($34.58–$670.86).";
      } else if (shippingChannel === "POSTAL") {
        mpfDest = 7.61;
        ruleSummary =
          effectiveDate >= US_RULE_DATES.STATUTORY_REPEAL
            ? "US Statutory Sec 321 Repeal (Jul 2027, Postal): MFN + Extra + $7.61 postal fee."
            : "US Sec 321 Suspended (Postal): MFN + Extra + $7.61 postal fee.";
      } else {
        mpfDest = 2.77;
        ruleSummary =
          effectiveDate >= US_RULE_DATES.STATUTORY_REPEAL
            ? "US Statutory Sec 321 Repeal (Jul 2027): MFN + Extra + $2.77 FY2027 informal MPF."
            : "US Sec 321 Suspended (EO 14324 / CBP IFR): MFN + Extra + $2.77 FY2027 informal MPF.";
      }
    }
    vatOrGstRate = 0;
    vatOrGstDest = 0;
  } else if (destInfo.jurisdiction === "EU") {
    customsValuationMethod = "CIF";
    customsValueDest = cifDest;
    const isLowValue = goodsDest <= 150;

    if (effectiveDate < EU_RULE_DATES.FLAT_DUTY_3EUR) {
      if (isLowValue) {
        deMinimisExempt = true;
        ruleSummary = `Pre-Jul 2026 EU (<= €150 duty-free) + ${(vatOrGstRate * 100).toFixed(1).replace(/\.0$/, "")}% ${destCode} VAT.`;
      } else {
        adValoremDutyDest = roundMoney(cifDest * mfnRate, "EUR");
        ruleSummary = `EU > €150 standard TARIC MFN (${(mfnRate * 100).toFixed(1)}%) + ${destCode} VAT.`;
      }
    } else if (effectiveDate < EU_RULE_DATES.IOSS_CAP_REMOVAL && isLowValue) {
      deMinimisExempt = false;
      flatDutyDest = roundMoney(3.0 * distinctItemLines, "EUR");
      if (includeEuUhf) {
        unionHandlingFeeDest = euWarehouseDispatched ? 0.5 : 2.0;
      }
      ruleSummary = includeEuUhf
        ? `EU 2026–2028 Interim: €3 × ${distinctItemLines} HS line(s) + €${unionHandlingFeeDest.toFixed(2)} UHF + ${destCode} VAT.`
        : `EU Jul 2026 Interim: €3 × ${distinctItemLines} HS line(s) + ${destCode} VAT (UHF excluded).`;
    } else {
      deMinimisExempt = false;
      adValoremDutyDest = roundMoney(cifDest * mfnRate, "EUR");
      if (effectiveDate >= EU_RULE_DATES.IOSS_CAP_REMOVAL) {
        ruleSummary = `EU Jul 2028 Customs Data Hub: full TARIC MFN (${(mfnRate * 100).toFixed(1)}%) on CIF + ${destCode} VAT.`;
      } else {
        ruleSummary = `EU > €150 consignment: full TARIC MFN (${(mfnRate * 100).toFixed(1)}%) on CIF + ${destCode} VAT.`;
      }
    }

    const vatBase = cifDest + adValoremDutyDest + flatDutyDest + unionHandlingFeeDest;
    vatOrGstDest = roundMoney(vatBase * vatOrGstRate, "EUR");
  } else if (destInfo.jurisdiction === "JP") {
    if (importMode === "PERSONAL") {
      customsValuationMethod = "JP_60PCT_PERSONAL";
      customsValueDest = Math.floor(goodsDest * 0.6);
    } else {
      customsValuationMethod = "CIF";
      customsValueDest = Math.floor(cifDest);
    }

    const excludedFrom10k = Boolean(categoryInfo.jpDutyFreeExcluded);
    if (!excludedFrom10k && customsValueDest <= 10000) {
      deMinimisExempt = true;
      ruleSummary =
        importMode === "PERSONAL"
          ? "Japan Personal 60% rule (<= ¥10,000 taxable / <= ¥16,666 retail): duty & JCT exempt."
          : "Japan <= ¥10,000 CIF exempt (non-excluded category).";
    } else {
      deMinimisExempt = false;
      const dutyBase = Math.floor(customsValueDest / 1000) * 1000;
      const rawDuty = dutyBase * mfnRate;
      adValoremDutyDest = Math.floor(rawDuty / 100) * 100;

      const jctBase = Math.floor((customsValueDest + adValoremDutyDest) / 1000) * 1000;
      if (categoryInfo.taxTreatment === "REDUCED_FOOD") {
        const national = Math.floor((jctBase * 0.0624) / 100) * 100;
        const local = Math.floor((national * 22) / 78 / 100) * 100;
        vatOrGstDest = national + local;
      } else {
        const national = Math.floor((jctBase * 0.078) / 100) * 100;
        const local = Math.floor((national * 22) / 78 / 100) * 100;
        vatOrGstDest = national + local;
      }
      ruleSummary = excludedFrom10k
        ? "Japan Mandatory Exclusion (HS 61/4202/64): ¥10,000 exemption disallowed; MFN + 2-step JCT."
        : `Japan ${importMode === "PERSONAL" ? "60% Personal" : "100% B2C CIF"} > ¥10,000: MFN + 2-step JCT.`;
    }
  } else if (destInfo.jurisdiction === "GB") {
    customsValuationMethod = "CIF";
    customsValueDest = cifDest;
    if (goodsDest <= 135) {
      deMinimisExempt = true;
      ruleSummary = "UK <= £135: 0% customs duty; 20% UK Import VAT collected at checkout.";
    } else {
      adValoremDutyDest = roundMoney(cifDest * mfnRate, "GBP");
      ruleSummary = `UK > £135: UK Global Tariff (${(mfnRate * 100).toFixed(1)}%) + UK Import VAT.`;
    }
    vatOrGstDest = roundMoney((cifDest + adValoremDutyDest) * vatOrGstRate, "GBP");
  } else if (destInfo.jurisdiction === "CA") {
    customsValuationMethod = "FOB";
    customsValueDest = goodsDest;
    const isUsMxCourier = (origin === "US" || origin === "MX") && shippingChannel === "EXPRESS_COURIER";
    const dutyLimit = isUsMxCourier ? 150 : 20;
    const taxLimit = isUsMxCourier ? 40 : 20;

    if (goodsDest <= dutyLimit) {
      deMinimisExempt = true;
    } else {
      adValoremDutyDest = roundMoney(goodsDest * mfnRate, "CAD");
    }
    if (goodsDest > taxLimit) {
      vatOrGstDest = roundMoney((goodsDest + adValoremDutyDest) * vatOrGstRate, "CAD");
    }
    ruleSummary = isUsMxCourier
      ? "Canada CUSMA Express Courier (CAD 40 GST / CAD 150 duty thresholds)."
      : "Canada Non-CUSMA / Postal (CAD 20 duty & GST threshold).";
  } else if (destInfo.jurisdiction === "AU") {
    customsValuationMethod = "FOB_DUTY_CIF_GST";
    customsValueDest = goodsDest;
    if (goodsDest <= 1000) {
      deMinimisExempt = true;
      ruleSummary = "Australia <= AUD 1,000: 0% duty + 10% Low-Value GST on CIF.";
    } else {
      adValoremDutyDest = roundMoney(goodsDest * mfnRate, "AUD");
      ruleSummary = `Australia > AUD 1,000: MFN (${(mfnRate * 100).toFixed(1)}%) on FOB + 10% GST on CIF+Duty.`;
    }
    vatOrGstDest = roundMoney((cifDest + adValoremDutyDest) * vatOrGstRate, "AUD");
  }

  const totalDutyAndFeesDest = roundMoney(
    adValoremDutyDest + flatDutyDest + additionalTariffDest + mpfDest + unionHandlingFeeDest,
    destCurrency
  );
  const totalTaxesAndFeesDest = roundMoney(totalDutyAndFeesDest + vatOrGstDest, destCurrency);
  const totalLandedCostDest = roundMoney(cifDest + totalTaxesAndFeesDest, destCurrency);
  const effectiveTaxRatePct = cifDest > 0 ? roundMoney((totalTaxesAndFeesDest / cifDest) * 100, "USD") : 0;

  const permalinkUrl = buildDutyMeterPermalink({
    origin,
    dest: destCode,
    cat: categoryId,
    val: itemPrice,
    ship: shippingCost,
    cur: currency,
    date: effectiveDate,
    incoterm: destInfo.isEuMember && goodsDest <= 150 ? "IOSS" : "DDP",
    mode: importMode,
    channel: shippingChannel,
    lines: distinctItemLines,
    euWh: euWarehouseDispatched,
    extraTariff: extraTariffExplicit ? roundMoney(extraTariffRate * 100, "USD") : undefined,
    customDuty: customDutyUsed ? roundMoney(mfnRate * 100, "USD") : undefined,
  });

  return {
    originCountry: origin,
    destinationCountry: destCode,
    destinationName: destInfo.name,
    jurisdiction: destInfo.jurisdiction,
    destCurrency,
    inputCurrency: currency,
    categoryId,
    categoryName: categoryInfo.name,
    hsPrefix: categoryInfo.hsPrefix,
    effectiveDate,
    fxDate: activeFx.date,
    fxSource: activeFx.source || "ECB reference snapshot",
    customsValuationMethod,
    customsValueDest,
    deMinimisExempt,
    mfnRatePct: roundMoney(mfnRate * 100, "USD"),
    extraTariffRatePct: roundMoney(extraTariffRate * 100, "USD"),
    distinctItemLines,
    euWarehouseDispatched,
    shippingChannel,
    importMode,
    goodsDest,
    shippingDest: shipDest,
    cifDest,
    adValoremDutyDest,
    flatDutyDest,
    additionalTariffDest,
    mpfDest,
    unionHandlingFeeDest,
    totalDutyAndFeesDest,
    vatOrGstRate,
    vatOrGstRatePct: roundMoney(vatOrGstRate * 100, "USD"),
    vatOrGstDest,
    totalTaxesAndFeesDest,
    totalLandedCostDest,
    effectiveTaxRatePct,
    ruleSummary,
    permalinkUrl,
    disclaimer: ESTIMATE_DISCLAIMER,
  };
}

/**
 * Side-by-side EU 2026–2028 IOSS reform simulator:
 * Pre-Jul 2026 legacy vs Jul 2026 (€3/line) vs Nov 2026 Direct (€3/line + €2 UHF)
 * vs Nov 2026 EU 3PL (€3/line + €0.50 UHF) vs Jul 2028 Customs Data Hub (full ad valorem).
 */
export function compareEuIoss3Eur(rawInput, fxSnapshot) {
  const input = rawInput || {};
  const origin = normalizeCountryCode(input.originCountry, "CN");
  const destCode = normalizeCountryCode(input.destinationCountry, "DE");
  const destInfo = DESTINATION_COUNTRIES[destCode];
  if (!destInfo || !destInfo.isEuMember) {
    throw new Error(
      `compare_eu_ioss_3eur requires an EU-27 destination country (e.g. DE, FR, ES, IT, NL, or EU). Received: '${destCode}'.`
    );
  }

  const categoryId = normalizeCategoryId(input.categoryId);
  const currency = String(input.currency || "EUR").trim().toUpperCase();
  const itemPrice = Math.max(0, Number(input.itemPrice) || 0);
  const shippingCost = Math.max(0, Number(input.shippingCost) || 0);
  const distinctItemLines = Math.max(1, Math.min(50, Math.round(Number(input.distinctItemLines) || 1)));
  const annualOrders = Math.max(1, Math.min(10000000, Math.round(Number(input.annualOrders) || 1000)));

  const baseArgs = {
    originCountry: origin,
    destinationCountry: destCode,
    categoryId,
    itemPrice,
    shippingCost,
    currency,
    distinctItemLines,
  };

  const preJul2026 = calculateLandedCost({ ...baseArgs, effectiveDate: "2026-06-15", includeEuUhf: false }, fxSnapshot);
  const jul2026Flat3 = calculateLandedCost({ ...baseArgs, effectiveDate: "2026-07-15", includeEuUhf: false }, fxSnapshot);
  const nov2026Direct = calculateLandedCost(
    { ...baseArgs, effectiveDate: "2026-11-15", includeEuUhf: true, euWarehouseDispatched: false },
    fxSnapshot
  );
  const nov2026Eu3pl = calculateLandedCost(
    { ...baseArgs, effectiveDate: "2026-11-15", includeEuUhf: true, euWarehouseDispatched: true },
    fxSnapshot
  );
  const jul2028DataHub = calculateLandedCost({ ...baseArgs, effectiveDate: "2028-07-15", includeEuUhf: false }, fxSnapshot);

  const isLowValueEligible = nov2026Direct.goodsDest <= 150;
  const addedCostJul2026Eur = roundMoney(jul2026Flat3.totalLandedCostDest - preJul2026.totalLandedCostDest, "EUR");
  const addedCostNov2026DirectEur = roundMoney(nov2026Direct.totalLandedCostDest - preJul2026.totalLandedCostDest, "EUR");
  const addedCostNov2026DirectPctOfGoods =
    nov2026Direct.goodsDest > 0
      ? roundMoney((addedCostNov2026DirectEur / nov2026Direct.goodsDest) * 100, "USD")
      : 0;
  const eu3plSavingsPerParcelEur = roundMoney(
    nov2026Direct.totalLandedCostDest - nov2026Eu3pl.totalLandedCostDest,
    "EUR"
  );
  const eu3plAnnualSavingsEur = roundMoney(eu3plSavingsPerParcelEur * annualOrders, "EUR");

  let consolidationSavingsPerParcelEur = 0;
  if (isLowValueEligible && distinctItemLines > 1) {
    const singleLineNov = calculateLandedCost(
      { ...baseArgs, distinctItemLines: 1, effectiveDate: "2026-11-15", includeEuUhf: true, euWarehouseDispatched: false },
      fxSnapshot
    );
    consolidationSavingsPerParcelEur = roundMoney(
      nov2026Direct.totalLandedCostDest - singleLineNov.totalLandedCostDest,
      "EUR"
    );
  }

  const permalinkUrl = buildDutyMeterPermalink({
    origin,
    dest: destCode,
    cat: categoryId,
    val: itemPrice,
    ship: shippingCost,
    cur: currency,
    date: "2026-11-15",
    incoterm: "IOSS",
    lines: distinctItemLines,
  });

  return {
    originCountry: origin,
    destinationCountry: destCode,
    destinationName: destInfo.name,
    categoryId,
    categoryName: nov2026Direct.categoryName,
    distinctItemLines,
    goodsEur: nov2026Direct.goodsDest,
    shippingEur: nov2026Direct.shippingDest,
    cifEur: nov2026Direct.cifDest,
    vatRatePct: nov2026Direct.vatOrGstRatePct,
    isLowValueIossEligible: isLowValueEligible,
    fxDate: nov2026Direct.fxDate,
    fxSource: nov2026Direct.fxSource,
    scenarios: {
      preJul2026Legacy: {
        effectiveDate: "2026-06-15",
        flatDutyEur: preJul2026.flatDutyDest,
        adValoremDutyEur: preJul2026.adValoremDutyDest,
        uhfEur: preJul2026.unionHandlingFeeDest,
        vatEur: preJul2026.vatOrGstDest,
        totalTaxesAndFeesEur: preJul2026.totalTaxesAndFeesDest,
        totalLandedCostEur: preJul2026.totalLandedCostDest,
        ruleSummary: preJul2026.ruleSummary,
      },
      jul2026FlatDuty3Eur: {
        effectiveDate: "2026-07-15",
        flatDutyEur: jul2026Flat3.flatDutyDest,
        adValoremDutyEur: jul2026Flat3.adValoremDutyDest,
        uhfEur: jul2026Flat3.unionHandlingFeeDest,
        vatEur: jul2026Flat3.vatOrGstDest,
        totalTaxesAndFeesEur: jul2026Flat3.totalTaxesAndFeesDest,
        totalLandedCostEur: jul2026Flat3.totalLandedCostDest,
        ruleSummary: jul2026Flat3.ruleSummary,
      },
      nov2026DirectParcel: {
        effectiveDate: "2026-11-15",
        flatDutyEur: nov2026Direct.flatDutyDest,
        adValoremDutyEur: nov2026Direct.adValoremDutyDest,
        uhfEur: nov2026Direct.unionHandlingFeeDest,
        vatEur: nov2026Direct.vatOrGstDest,
        totalTaxesAndFeesEur: nov2026Direct.totalTaxesAndFeesDest,
        totalLandedCostEur: nov2026Direct.totalLandedCostDest,
        ruleSummary: nov2026Direct.ruleSummary,
      },
      nov2026Eu3plWarehouse: {
        effectiveDate: "2026-11-15",
        flatDutyEur: nov2026Eu3pl.flatDutyDest,
        adValoremDutyEur: nov2026Eu3pl.adValoremDutyDest,
        uhfEur: nov2026Eu3pl.unionHandlingFeeDest,
        vatEur: nov2026Eu3pl.vatOrGstDest,
        totalTaxesAndFeesEur: nov2026Eu3pl.totalTaxesAndFeesDest,
        totalLandedCostEur: nov2026Eu3pl.totalLandedCostDest,
        ruleSummary: nov2026Eu3pl.ruleSummary,
      },
      jul2028CustomsDataHub: {
        effectiveDate: "2028-07-15",
        flatDutyEur: jul2028DataHub.flatDutyDest,
        adValoremDutyEur: jul2028DataHub.adValoremDutyDest,
        uhfEur: jul2028DataHub.unionHandlingFeeDest,
        vatEur: jul2028DataHub.vatOrGstDest,
        totalTaxesAndFeesEur: jul2028DataHub.totalTaxesAndFeesDest,
        totalLandedCostEur: jul2028DataHub.totalLandedCostDest,
        ruleSummary: jul2028DataHub.ruleSummary,
      },
    },
    impactSummary: {
      addedCostJul2026Eur,
      addedCostNov2026DirectEur,
      addedCostNov2026DirectPctOfGoods,
      eu3plSavingsPerParcelEur,
      annualOrdersAssumed: annualOrders,
      eu3plAnnualSavingsEur,
      consolidationSavingsPerParcelEur,
    },
    permalinkUrl,
    disclaimer: ESTIMATE_DISCLAIMER,
  };
}

function buildJurisdictionProfile(destInfo) {
  const stdVatPct = roundMoney(destInfo.standardTaxRate * 100, "USD");
  const foodVatPct = roundMoney(destInfo.reducedFoodTaxRate * 100, "USD");
  const bookVatPct = roundMoney(destInfo.reducedBookTaxRate * 100, "USD");

  if (destInfo.jurisdiction === "US") {
    return {
      countryCode: "US",
      countryName: "United States",
      jurisdiction: "US",
      currency: "USD",
      valuationBasis: "FOB (goods value)",
      dutyDeMinimis: {
        legacyThreshold: "USD 800 (Section 321, 19 U.S.C. 1321)",
        status2026_2028: "SUSPENDED_AND_REPEALING",
        currentThreshold: "USD 0 (duties & MPF apply from $0.01)",
      },
      taxDeMinimis: {
        importVatGstRatePct: 0,
        note: "No federal import VAT; destination state sales tax / marketplace facilitator rules still apply.",
      },
      customsFees: {
        informalExpressMpfUsd: 2.77,
        postalFeeUsd: 7.61,
        formalEntryThresholdUsd: 2500,
        formalMpfRatePct: 0.3464,
        formalMpfMinUsd: 34.58,
        formalMpfMaxUsd: 670.86,
      },
      keyDates: US_RULE_DATES,
      permalinkUrl: buildDutyMeterPermalink({ origin: "CN", dest: "US", cat: "apparel_woven", val: 65, ship: 12, cur: "USD", date: "2026-11-15" }),
    };
  }

  if (destInfo.jurisdiction === "EU") {
    return {
      countryCode: destInfo.code,
      countryName: destInfo.name,
      jurisdiction: "EU",
      isEuMember: true,
      currency: "EUR",
      valuationBasis: "CIF (goods + shipping + insurance); Import VAT base includes customs duty & UHF",
      dutyDeMinimis: {
        legacyThreshold: "EUR 150 intrinsic value (pre-Jul 1, 2026)",
        status2026_2028: "INTERIM_3EUR_FLAT_THEN_2028_REPEAL",
        currentThreshold: "EUR 0 from Jul 1, 2026: €3.00/HS-line flat duty (<= €150) + proposed €2.00 direct / €0.50 EU 3PL UHF (Nov 2026); full TARIC MFN ad valorem from Jul 1, 2028",
      },
      taxDeMinimis: {
        threshold: "EUR 0 (Import VAT applies from €0.01; IOSS eligible <= €150 pre-Jul 2028)",
        standardVatPct: stdVatPct,
        reducedFoodVatPct: foodVatPct,
        reducedBookVatPct: bookVatPct,
      },
      customsFees: {
        interimFlatDutyPerHsLineEur: 3.0,
        unionHandlingFeeDirectEur: 2.0,
        unionHandlingFeeEu3plEur: 0.5,
      },
      keyDates: EU_RULE_DATES,
      permalinkUrl: buildDutyMeterPermalink({ origin: "CN", dest: destInfo.code, cat: "apparel_knit", val: 65, ship: 14, cur: "EUR", date: "2026-11-15", incoterm: "IOSS" }),
    };
  }

  if (destInfo.jurisdiction === "JP") {
    return {
      countryCode: "JP",
      countryName: "Japan",
      jurisdiction: "JP",
      currency: "JPY",
      valuationBasis: "60% of retail price for Personal-Use imports (<= ¥16,666 retail -> <= ¥10,000 taxable); 100% CIF for B2C commercial imports",
      dutyDeMinimis: {
        currentThreshold: "JPY 10,000 customs value (<= JPY 16,666 personal retail under 60% rule)",
        status2026_2028: "ACTIVE_WITH_EXCLUSIONS",
        mandatoryExclusions: ["HS 61 (Knitted Apparel)", "HS 4202 (Leather Bags & Wallets)", "HS 64 (Leather & Textile Footwear)"],
      },
      taxDeMinimis: {
        threshold: "JPY 10,000 customs value (exempt alongside duty unless excluded category)",
        standardJctPct: stdVatPct,
        reducedFoodJctPct: foodVatPct,
        jctCalculationRule: "Statutory 2-step truncation: customs base floored to ¥1,000; 7.8% National JCT + 22/78 Local JCT floored to ¥100 each (6.24% + 22/78 for reduced food).",
      },
      customsFees: {
        handlingNote: "Duty base truncated to ¥1,000; duty amount truncated to ¥100.",
      },
      permalinkUrl: buildDutyMeterPermalink({ origin: "CN", dest: "JP", cat: "apparel_woven", val: 15000, ship: 1500, cur: "JPY", mode: "PERSONAL" }),
    };
  }

  if (destInfo.jurisdiction === "GB") {
    return {
      countryCode: "GB",
      countryName: "United Kingdom",
      jurisdiction: "GB",
      currency: "GBP",
      valuationBasis: "CIF (goods + shipping + insurance)",
      dutyDeMinimis: {
        currentThreshold: "GBP 135 intrinsic goods value (0% duty <= £135; UK Global Tariff MFN on CIF > £135)",
        status2026_2028: "ACTIVE",
      },
      taxDeMinimis: {
        threshold: "GBP 0 (Import VAT applies from £0.01; collected at point of sale for consignments <= £135)",
        standardVatPct: stdVatPct,
        reducedFoodVatPct: foodVatPct,
        reducedBookVatPct: bookVatPct,
      },
      permalinkUrl: buildDutyMeterPermalink({ origin: "CN", dest: "GB", cat: "apparel_woven", val: 95, ship: 12, cur: "GBP" }),
    };
  }

  if (destInfo.jurisdiction === "CA") {
    return {
      countryCode: "CA",
      countryName: "Canada",
      jurisdiction: "CA",
      currency: "CAD",
      valuationBasis: "FOB (goods value)",
      dutyDeMinimis: {
        cusmaExpressCourierThreshold: "CAD 150 (US/MX origin via Express Courier)",
        nonCusmaOrPostalThreshold: "CAD 20 (all other origins or Postal channel)",
        status2026_2028: "ACTIVE_TIERED_CUSMA",
      },
      taxDeMinimis: {
        cusmaExpressCourierThreshold: "CAD 40 (US/MX origin via Express Courier)",
        nonCusmaOrPostalThreshold: "CAD 20 (all other origins or Postal channel)",
        federalGstPct: stdVatPct,
        reducedFoodGstPct: foodVatPct,
        note: "Provincial PST/HST may apply depending on destination province.",
      },
      permalinkUrl: buildDutyMeterPermalink({ origin: "US", dest: "CA", cat: "apparel_woven", val: 100, ship: 15, cur: "CAD" }),
    };
  }

  // Australia
  return {
    countryCode: "AU",
    countryName: "Australia",
    jurisdiction: "AU",
    currency: "AUD",
    valuationBasis: "FOB for customs duty; CIF + duty for 10% GST",
    dutyDeMinimis: {
      currentThreshold: "AUD 1,000 FOB (0% duty <= AUD 1,000; MFN on FOB > AUD 1,000)",
      status2026_2028: "ACTIVE",
    },
    taxDeMinimis: {
      threshold: "AUD 0 (10% Low-Value Imported Goods GST applies from AUD 0.01 for registered merchants >= AUD 75k AU turnover)",
      standardGstPct: stdVatPct,
    },
    permalinkUrl: buildDutyMeterPermalink({ origin: "CN", dest: "AU", cat: "apparel_woven", val: 150, ship: 20, cur: "AUD" }),
  };
}

/**
 * Looks up 2026–2028 de minimis, VAT/GST/JCT, and customs fee rules for a specific market
 * or returns all Big-6 markets + 32-market index when destinationCountry is omitted / "ALL".
 */
export function lookupDeMinimisMarket(rawDest) {
  const cleaned = String(rawDest == null ? "" : rawDest).trim().toUpperCase();

  if (!cleaned || cleaned === "ALL" || cleaned === "BIG6") {
    const big6Codes = ["US", "DE", "GB", "JP", "CA", "AU"];
    const markets = big6Codes.map((code) => {
      const profile = buildJurisdictionProfile(DESTINATION_COUNTRIES[code]);
      if (code === "DE") {
        return {
          ...profile,
          representativeFor: "EU-27 Member States (Germany shown at 19% VAT; EU VAT ranges 17% LU to 27% HU)",
          euMemberCount: EU_MEMBER_CODES.length,
        };
      }
      return profile;
    });
    return {
      mode: "ALL_BIG6_MARKETS",
      supportedMarketCount: Object.keys(DESTINATION_COUNTRIES).length,
      supportedMarketCodes: Object.keys(DESTINATION_COUNTRIES),
      euMemberCodes: EU_MEMBER_CODES,
      statutoryVerifiedDate: STATUTORY_VERIFIED_DATE,
      markets,
      permalinkUrl: buildDutyMeterPermalink({ origin: "CN", dest: "US", date: "2026-11-15" }),
      disclaimer: ESTIMATE_DISCLAIMER,
    };
  }

  if (cleaned === "EU") {
    const deProfile = buildJurisdictionProfile(DESTINATION_COUNTRIES.DE);
    const euVatSummary = EU_MEMBER_CODES.map((code) => ({
      code,
      name: DESTINATION_COUNTRIES[code].name,
      standardVatPct: roundMoney(DESTINATION_COUNTRIES[code].standardTaxRate * 100, "USD"),
    }));
    return {
      mode: "EU_BLOC",
      ...deProfile,
      countryCode: "EU",
      countryName: "European Union (27 Member States)",
      euMemberCount: EU_MEMBER_CODES.length,
      euMemberVatRates: euVatSummary,
      statutoryVerifiedDate: STATUTORY_VERIFIED_DATE,
      disclaimer: ESTIMATE_DISCLAIMER,
    };
  }

  const destCode = normalizeCountryCode(cleaned, "");
  const destInfo = DESTINATION_COUNTRIES[destCode];
  if (!destInfo) {
    throw new Error(
      `Unsupported destination market: '${rawDest}'. Supported ISO-2 codes (${Object.keys(DESTINATION_COUNTRIES).length} markets): US, EU, GB/UK, JP, CA, AU, plus EU-27 (${EU_MEMBER_CODES.join(", ")}).`
    );
  }

  return {
    mode: "SINGLE_MARKET",
    ...buildJurisdictionProfile(destInfo),
    statutoryVerifiedDate: STATUTORY_VERIFIED_DATE,
    disclaimer: ESTIMATE_DISCLAIMER,
  };
}

/**
 * Solves for the recommended DDP retail price (in destination currency)
 * needed to preserve targetMarginPct after COGS + shipping + all import taxes/fees.
 * Uses bounded fixed-point iteration with feasibility detection.
 */
export function solveDdpPrice(rawInput, fxSnapshot) {
  const input = rawInput || {};
  const origin = normalizeCountryCode(input.originCountry, "CN");
  const destCode = normalizeCountryCode(input.destinationCountry, "US");
  const destInfo = DESTINATION_COUNTRIES[destCode];
  if (!destInfo) {
    throw new Error(
      `Unsupported destination country: '${destCode}'. Supported markets: ${Object.keys(DESTINATION_COUNTRIES).join(", ")}`
    );
  }

  const activeFx = isValidFxSnapshot(fxSnapshot) ? fxSnapshot : DEFAULT_FX_SNAPSHOT;
  const destCurrency = destInfo.currency;
  const inputCurrency = String(input.currency || destCurrency).trim().toUpperCase();
  const unitCogsInput = Math.max(0, Number(input.unitCogs) || 0);
  const shippingInput = Math.max(0, Number(input.shippingCost) || 0);

  if (unitCogsInput <= 0 && shippingInput <= 0) {
    throw new Error("unit_cogs (or shipping_cost) must be greater than 0 to solve DDP retail price.");
  }

  const cogsDest = roundMoney(convertCurrency(unitCogsInput, inputCurrency, destCurrency, activeFx), destCurrency);
  const shipDest = roundMoney(convertCurrency(shippingInput, inputCurrency, destCurrency, activeFx), destCurrency);
  const effectiveDate = normalizeEffectiveDate(input.effectiveDate, "2026-11-15");
  const categoryId = normalizeCategoryId(input.categoryId);

  let targetMargin = Number(input.targetMarginPct);
  if (!Number.isFinite(targetMargin) || targetMargin <= 0) targetMargin = 0.5;
  if (targetMargin > 1) targetMargin = targetMargin / 100;
  if (targetMargin >= 0.95) targetMargin = 0.95;

  const targetMarginPct = roundMoney(targetMargin * 100, "USD");
  const maxReasonablePrice = Math.max((cogsDest + shipDest) * 50, 1000000);

  let guess = (cogsDest + shipDest) / (1 - targetMargin);
  let converged = false;
  let feasible = true;
  let lastSim = null;

  for (let iter = 0; iter < 25; iter += 1) {
    lastSim = calculateLandedCost(
      {
        originCountry: origin,
        destinationCountry: destCode,
        categoryId,
        effectiveDate,
        itemPrice: guess,
        shippingCost: shipDest,
        currency: destCurrency,
        extraTariffPct: input.extraTariffPct,
        customDutyRate: input.customDutyRate,
        distinctItemLines: input.distinctItemLines,
        euWarehouseDispatched: input.euWarehouseDispatched,
        includeEuUhf: input.includeEuUhf,
        shippingChannel: input.shippingChannel,
        importMode: input.importMode,
      },
      activeFx
    );

    const totalMerchantCost = cogsDest + shipDest + lastSim.totalTaxesAndFeesDest;
    const nextGuess = totalMerchantCost / (1 - targetMargin);

    if (!Number.isFinite(nextGuess) || nextGuess > maxReasonablePrice) {
      feasible = false;
      break;
    }
    if (Math.abs(nextGuess - guess) < 0.01) {
      guess = nextGuess;
      converged = true;
      break;
    }
    guess = nextGuess;
  }

  const recommendedDdpPriceDest = roundMoney(guess, destCurrency);
  const finalSim = calculateLandedCost(
    {
      originCountry: origin,
      destinationCountry: destCode,
      categoryId,
      effectiveDate,
      itemPrice: recommendedDdpPriceDest,
      shippingCost: shipDest,
      currency: destCurrency,
      extraTariffPct: input.extraTariffPct,
      customDutyRate: input.customDutyRate,
      distinctItemLines: input.distinctItemLines,
      euWarehouseDispatched: input.euWarehouseDispatched,
      includeEuUhf: input.includeEuUhf,
      shippingChannel: input.shippingChannel,
      importMode: input.importMode,
    },
    activeFx
  );

  const totalMerchantCostDest = roundMoney(cogsDest + shipDest + finalSim.totalTaxesAndFeesDest, destCurrency);
  const netProfitDest = roundMoney(recommendedDdpPriceDest - totalMerchantCostDest, destCurrency);
  const achievedMarginPct =
    recommendedDdpPriceDest > 0 ? roundMoney((netProfitDest / recommendedDdpPriceDest) * 100, "USD") : 0;
  const recommendedDdpPriceInputCurrency = roundMoney(
    convertCurrency(recommendedDdpPriceDest, destCurrency, inputCurrency, activeFx),
    inputCurrency
  );

  if (Math.abs(achievedMarginPct - targetMarginPct) > 2.0) {
    feasible = false;
  }

  const permalinkUrl = buildDutyMeterPermalink({
    origin,
    dest: destCode,
    cat: categoryId,
    val: recommendedDdpPriceDest,
    ship: shipDest,
    cur: destCurrency,
    date: effectiveDate,
    incoterm: "DDP",
    mode: finalSim.importMode,
    channel: finalSim.shippingChannel,
    lines: finalSim.distinctItemLines,
    euWh: finalSim.euWarehouseDispatched,
  });

  return {
    originCountry: origin,
    destinationCountry: destCode,
    destinationName: destInfo.name,
    destCurrency,
    inputCurrency,
    categoryId,
    categoryName: finalSim.categoryName,
    effectiveDate,
    fxDate: activeFx.date,
    fxSource: activeFx.source || "ECB reference snapshot",
    targetMarginPct,
    achievedMarginPct,
    converged,
    feasible,
    unitCogsDest: cogsDest,
    shippingCostDest: shipDest,
    totalDutyAndFeesDest: finalSim.totalDutyAndFeesDest,
    vatOrGstDest: finalSim.vatOrGstDest,
    totalTaxesAndFeesDest: finalSim.totalTaxesAndFeesDest,
    totalMerchantCostDest,
    recommendedDdpPriceDest,
    recommendedDdpPriceInputCurrency,
    netProfitDest,
    ruleSummary: finalSim.ruleSummary,
    breakdown: {
      adValoremDutyDest: finalSim.adValoremDutyDest,
      flatDutyDest: finalSim.flatDutyDest,
      additionalTariffDest: finalSim.additionalTariffDest,
      mpfDest: finalSim.mpfDest,
      unionHandlingFeeDest: finalSim.unionHandlingFeeDest,
      vatOrGstRatePct: finalSim.vatOrGstRatePct,
      vatOrGstDest: finalSim.vatOrGstDest,
    },
    permalinkUrl,
    disclaimer: ESTIMATE_DISCLAIMER,
  };
}
