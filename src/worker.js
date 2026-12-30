/**
 * DutyMeter Remote Streamable-HTTP MCP Server (Cloudflare Worker)
 * Live endpoint: https://mcp.dutymeter.com/mcp
 * Discovery card: https://mcp.dutymeter.com/.well-known/mcp/server-card.json
 *
 * Zero-auth, zero-dependency MCP JSON-RPC 2.0 server exposing DutyMeter's
 * deterministic 2026–2028 landed cost engine (32 markets, 14 HS categories)
 * with 12-hour edge-cached live ECB FX rates from https://dutymeter.com/data/fx-latest.json.
 */

import {
  DEFAULT_FX_SNAPSHOT,
  DESTINATION_COUNTRIES,
  DUTYMETER_SITE_URL,
  ENGINE_VERSION,
  ESTIMATE_DISCLAIMER,
  EU_MEMBER_CODES,
  PRODUCT_CATEGORIES,
  STATUTORY_VERIFIED_DATE,
  calculateLandedCost,
  compareEuIoss3Eur,
  isValidFxSnapshot,
  lookupDeMinimisMarket,
  solveDdpPrice,
} from "./engine.js";

export const SERVER_NAME = "dutymeter-mcp";
export const SERVER_TITLE = "DutyMeter 2026–2028 Cross-Border Landed Cost MCP";
export const SERVER_VERSION = "1.1.0";
export const DEFAULT_MCP_ORIGIN = "https://mcp.dutymeter.com";
export const DEFAULT_FX_FEED_URL = "https://dutymeter.com/data/fx-latest.json";
export const GITHUB_REPO_URL = "https://github.com/folkkey/dutymeter-mcp-server";
export const FX_CACHE_TTL_SECONDS = 43200; // 12 hours
export const SUPPORTED_PROTOCOL_VERSIONS = Object.freeze([
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
]);
export const DEFAULT_PROTOCOL_VERSION = "2025-03-26";

const CATEGORY_ENUM = Object.keys(PRODUCT_CATEGORIES);
const DESTINATION_ENUM = Object.keys(DESTINATION_COUNTRIES);

const CORS_HEADERS = Object.freeze({
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID, Authorization",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, MCP-Protocol-Version",
  "Access-Control-Max-Age": "86400",
});

// Isolate-level 12h FX cache (paired with Cloudflare Edge Cache API when available)
let isolateFxCache = null;

export function resetFxCacheForTests() {
  isolateFxCache = null;
}

export const MCP_TOOLS = Object.freeze([
  {
    name: "calculate_landed_cost",
    title: "Calculate 2026–2028 Cross-Border Landed Cost",
    description:
      "Deterministic 2026–2028 cross-border landed cost calculator across 32 destination markets (US, 27 EU Member States, UK/GB, JP, CA, AU) and 14 HS product categories. Models US Section 321 repeal + FY2027 MPF ($2.77 informal / $7.61 postal / $34.58–$670.86 formal) + Sec 301, EU Jul 2026 €3/HS-line flat duty + Nov 2026 €2.00/€0.50 UHF + Jul 2028 Data Hub, Japan 60% personal rule & 2-step JCT truncation, UK £135, Canada CUSMA, and Australia AUD 1,000 + 10% GST. Always returns a canonical DutyMeter permalink.",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["destination_country", "item_price"],
      properties: {
        origin_country: {
          type: "string",
          description: "2-letter ISO origin country code (e.g. 'CN', 'VN', 'US', 'DE', 'JP'). Defaults to 'CN'.",
          default: "CN",
        },
        destination_country: {
          type: "string",
          description: `Destination ISO-2 country code (${DESTINATION_ENUM.length} markets: US, JP, GB/UK, CA, AU, EU or any EU-27 code like DE, FR, ES, IT, NL).`,
        },
        item_price: {
          type: "number",
          minimum: 0,
          description: "Total goods value (FOB / intrinsic value) in the specified currency.",
        },
        shipping_cost: {
          type: "number",
          minimum: 0,
          default: 0,
          description: "Shipping & insurance cost in the specified currency. Defaults to 0.",
        },
        currency: {
          type: "string",
          description: "3-letter ISO currency code for item_price & shipping_cost (e.g. 'USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'CNY'). Defaults to destination currency.",
        },
        category_id: {
          type: "string",
          description: `Product category ID (${CATEGORY_ENUM.join(", ")}) or common alias (e.g. 'hoodie', 'cosmetics', 'sneakers', 'electronics', 'leather_bags'). Defaults to 'apparel_woven'.`,
          default: "apparel_woven",
        },
        effective_date: {
          type: "string",
          description: "Effective import date in YYYY-MM-DD format for 2026–2028 tariff timeline simulation (e.g. '2026-06-15', '2026-07-15', '2026-11-15', '2027-07-15', '2028-07-15'). Defaults to '2026-11-15'.",
          default: "2026-11-15",
        },
        distinct_item_lines: {
          type: "integer",
          minimum: 1,
          maximum: 50,
          default: 1,
          description: "Number of distinct HS6 item lines in the parcel (multiplies EU €3.00 flat customs duty per line for <= €150 consignments).",
        },
        eu_warehouse_dispatched: {
          type: "boolean",
          default: false,
          description: "For EU <= €150 consignments, true applies the reduced €0.50 EU 3PL warehouse UHF instead of €2.00 direct-from-third-country UHF.",
        },
        include_eu_uhf: {
          type: "boolean",
          description: "Explicitly include or exclude the enacted EU Union Handling Fee (Reg. (EU) 2026/2108 & 2026/2152, effective Nov 1, 2026: €2.00 direct / €0.50 EU warehouse benchmark). Defaults to true when effective_date >= 2026-11-01.",
        },
        shipping_channel: {
          type: "string",
          enum: ["EXPRESS_COURIER", "POSTAL"],
          default: "EXPRESS_COURIER",
          description: "EXPRESS_COURIER ($2.77 US informal MPF; Canada CUSMA CAD 40/150) or POSTAL ($7.61 US postal fee; Canada CAD 20).",
        },
        import_mode: {
          type: "string",
          enum: ["B2C_COMMERCIAL", "PERSONAL"],
          default: "B2C_COMMERCIAL",
          description: "Japan valuation mode: 'PERSONAL' applies 60% retail valuation (<= ¥16,666 duty-free unless excluded HS 61/4202/64); 'B2C_COMMERCIAL' uses 100% CIF.",
        },
        extra_tariff_pct: {
          type: "number",
          minimum: 0,
          description: "Optional additional tariff percentage (e.g. 25 for 25% Sec 301). For US imports from CN/HK, omits to apply category default Sec 301.",
        },
        custom_duty_rate_pct: {
          type: "number",
          minimum: 0,
          description: "Optional custom MFN duty rate percentage override (e.g. 12 for 12%).",
        },
      },
    },
  },
  {
    name: "compare_eu_ioss_3eur",
    title: "Compare EU 2026–2028 €3 Flat Duty + €2 UHF IOSS Reform",
    description:
      "Side-by-side EU 2026–2028 customs reform impact simulator for any of the 27 EU Member States. Compares Pre-Jul 2026 legacy IOSS (€0 duty <= €150) vs Jul 2026 €3/HS-line flat duty vs Nov 2026 Direct (€3/line + €2.00 UHF) vs Nov 2026 EU 3PL warehouse (€3/line + €0.50 UHF) vs Jul 2028 Customs Data Hub full TARIC MFN ad valorem, including annual EU 3PL savings and multi-line consolidation impact.",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["item_price"],
      properties: {
        destination_country: {
          type: "string",
          default: "DE",
          description: `EU-27 Member State ISO-2 code (or 'EU' for Germany baseline). Supported: ${EU_MEMBER_CODES.join(", ")}.`,
        },
        origin_country: {
          type: "string",
          default: "CN",
          description: "Non-EU origin country ISO-2 code (e.g. 'CN', 'US', 'GB', 'VN'). Defaults to 'CN'.",
        },
        item_price: {
          type: "number",
          minimum: 0,
          description: "Goods value (intrinsic value) in the specified currency.",
        },
        shipping_cost: {
          type: "number",
          minimum: 0,
          default: 0,
          description: "Shipping cost in the specified currency. Defaults to 0.",
        },
        currency: {
          type: "string",
          default: "EUR",
          description: "Currency of item_price and shipping_cost (e.g. 'EUR', 'USD', 'GBP'). Defaults to 'EUR'.",
        },
        category_id: {
          type: "string",
          default: "apparel_woven",
          description: `Product category ID (${CATEGORY_ENUM.join(", ")}) or alias. Defaults to 'apparel_woven'.`,
        },
        distinct_item_lines: {
          type: "integer",
          minimum: 1,
          maximum: 50,
          default: 1,
          description: "Distinct HS6 item lines in the parcel (multiplies €3.00 flat customs duty per line).",
        },
        annual_orders: {
          type: "integer",
          minimum: 1,
          maximum: 10000000,
          default: 1000,
          description: "Annual EU parcel volume used to estimate annual savings from switching direct dispatch (€2.00 UHF) to EU 3PL (€0.50 UHF).",
        },
      },
    },
  },
  {
    name: "lookup_de_minimis_market",
    title: "Lookup 2026–2028 De Minimis & Import Tax Rules",
    description:
      "Deterministic 2026–2028 statutory de minimis threshold, customs valuation basis (FOB vs CIF vs JP 60% personal), VAT/GST/JCT rates, MPF/UHF surcharges, and reform effective dates across 32 markets (US, EU-27, UK/GB, JP, CA, AU). Omit destination_country for the full Big-6 overview.",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        destination_country: {
          type: "string",
          description:
            "Optional ISO-2 destination code ('US', 'EU', 'DE', 'FR', 'GB', 'UK', 'JP', 'CA', 'AU', or any EU-27 state). Omit or pass 'ALL' for the Big-6 markets overview.",
        },
      },
    },
  },
  {
    name: "solve_ddp_price",
    title: "Solve Recommended DDP Retail Price for Target Margin",
    description:
      "Inverse DDP pricing solver using bounded fixed-point iteration. Given unit COGS, shipping cost, and target gross margin %, solves for the recommended DDP retail price (in destination currency) that preserves target margin AFTER paying all 2026–2028 import duties, tariffs, MPF/UHF fees, and VAT/GST/JCT.",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["destination_country", "unit_cogs"],
      properties: {
        origin_country: {
          type: "string",
          default: "CN",
          description: "Origin country ISO-2 code (e.g. 'CN', 'VN', 'US'). Defaults to 'CN'.",
        },
        destination_country: {
          type: "string",
          description: "Destination country ISO-2 code (US, JP, GB/UK, CA, AU, EU, or any EU-27 member state).",
        },
        unit_cogs: {
          type: "number",
          exclusiveMinimum: 0,
          description: "Merchant unit cost of goods sold (COGS) in the specified currency.",
        },
        shipping_cost: {
          type: "number",
          minimum: 0,
          default: 0,
          description: "Merchant shipping cost per parcel in the specified currency. Defaults to 0.",
        },
        target_margin_pct: {
          type: "number",
          minimum: 1,
          maximum: 95,
          default: 50,
          description: "Target net margin percentage after COGS, shipping, and all DDP import taxes/fees (e.g. 50 for 50%). Defaults to 50.",
        },
        currency: {
          type: "string",
          description: "Currency for unit_cogs and shipping_cost. Defaults to destination currency.",
        },
        category_id: {
          type: "string",
          default: "apparel_woven",
          description: "Product category ID or alias. Defaults to 'apparel_woven'.",
        },
        effective_date: {
          type: "string",
          default: "2026-11-15",
          description: "Effective date in YYYY-MM-DD format. Defaults to '2026-11-15'.",
        },
        distinct_item_lines: {
          type: "integer",
          minimum: 1,
          maximum: 50,
          default: 1,
          description: "Distinct HS6 item lines in the parcel (EU €3/line multiplier).",
        },
        eu_warehouse_dispatched: {
          type: "boolean",
          default: false,
          description: "EU 3PL warehouse dispatch (€0.50 vs €2.00 UHF).",
        },
        include_eu_uhf: {
          type: "boolean",
          description: "Whether to include EU Union Handling Fee.",
        },
        shipping_channel: {
          type: "string",
          enum: ["EXPRESS_COURIER", "POSTAL"],
          default: "EXPRESS_COURIER",
          description: "EXPRESS_COURIER or POSTAL.",
        },
        import_mode: {
          type: "string",
          enum: ["B2C_COMMERCIAL", "PERSONAL"],
          default: "B2C_COMMERCIAL",
          description: "B2C_COMMERCIAL or PERSONAL (Japan 60% rule).",
        },
        extra_tariff_pct: {
          type: "number",
          minimum: 0,
          description: "Optional extra tariff percentage override.",
        },
      },
    },
  },
]);

function pickArg(args, snakeKey, camelKey) {
  if (!args || typeof args !== "object") return undefined;
  if (args[snakeKey] !== undefined) return args[snakeKey];
  if (camelKey && args[camelKey] !== undefined) return args[camelKey];
  return undefined;
}

function fmtMoney(amount, currency) {
  const code = String(currency || "USD").toUpperCase();
  const decimals = code === "JPY" ? 0 : 2;
  const num = Number.isFinite(amount) ? amount : 0;
  return `${code} ${num.toFixed(decimals)}`;
}

/**
 * Fetches live ECB FX snapshot from https://dutymeter.com/data/fx-latest.json
 * with 12h Cloudflare Edge Cache API + isolate memory cache + bundled fallback.
 */
export async function getLiveFxSnapshot(options = {}) {
  const fxUrl = options.fxUrl || DEFAULT_FX_FEED_URL;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const edgeCache = options.cache !== undefined ? options.cache : typeof caches !== "undefined" ? caches.default : null;
  const ctx = options.ctx || null;
  const nowMs = typeof options.nowMs === "number" ? options.nowMs : Date.now();
  const ttlMs = FX_CACHE_TTL_SECONDS * 1000;

  if (isolateFxCache && isolateFxCache.url === fxUrl && nowMs - isolateFxCache.fetchedAtMs < ttlMs) {
    return isolateFxCache.snapshot;
  }

  const cacheRequest = new Request(fxUrl, { method: "GET" });
  if (edgeCache && typeof edgeCache.match === "function") {
    try {
      const cachedRes = await edgeCache.match(cacheRequest);
      if (cachedRes && cachedRes.ok) {
        const cachedJson = await cachedRes.json();
        if (isValidFxSnapshot(cachedJson)) {
          const snapshot = {
            ...cachedJson,
            source: cachedJson.source || "Live ECB via DutyMeter (edge-cached)",
            cacheStatus: "EDGE_HIT",
          };
          isolateFxCache = { url: fxUrl, fetchedAtMs: nowMs, snapshot };
          return snapshot;
        }
      }
    } catch {
      // Ignore edge cache read failures and fall through to live fetch
    }
  }

  if (typeof fetchImpl === "function") {
    try {
      const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 2500) : null;
      try {
        const res = await fetchImpl(fxUrl, {
          method: "GET",
          headers: {
            Accept: "application/json",
            "User-Agent": `${SERVER_NAME}/${SERVER_VERSION} (+https://mcp.dutymeter.com)`,
          },
          signal: controller ? controller.signal : undefined,
        });
        if (res && res.ok) {
          const parsed = await res.json();
          if (isValidFxSnapshot(parsed)) {
            const snapshot = {
              ...parsed,
              source: parsed.source || "Live ECB via DutyMeter",
              cacheStatus: "LIVE_FETCH",
            };
            isolateFxCache = { url: fxUrl, fetchedAtMs: nowMs, snapshot };

            if (edgeCache && typeof edgeCache.put === "function") {
              const cacheBody = new Response(JSON.stringify(parsed), {
                status: 200,
                headers: {
                  "Content-Type": "application/json; charset=utf-8",
                  "Cache-Control": `public, max-age=${FX_CACHE_TTL_SECONDS}`,
                },
              });
              const putPromise = edgeCache.put(cacheRequest, cacheBody).catch(() => {});
              if (ctx && typeof ctx.waitUntil === "function") {
                ctx.waitUntil(putPromise);
              } else {
                await putPromise;
              }
            }
            return snapshot;
          }
        }
      } finally {
        if (timer) clearTimeout(timer);
      }
    } catch {
      // Fall through cleanly to bundled reference snapshot
    }
  }

  const fallback = {
    ...DEFAULT_FX_SNAPSHOT,
    cacheStatus: "BUNDLED_FALLBACK",
  };
  return fallback;
}

function formatCalculateLandedCostText(r) {
  const lines = [
    `DutyMeter 2026–2028 Landed Cost Estimate (${r.originCountry} -> ${r.destinationCountry} ${r.destinationName})`,
    `Category: ${r.categoryName} | Effective Date: ${r.effectiveDate} | Valuation: ${r.customsValuationMethod}`,
    `Rule Applied: ${r.ruleSummary}`,
    "",
    `- Goods Value: ${fmtMoney(r.goodsDest, r.destCurrency)}`,
    `- Shipping: ${fmtMoney(r.shippingDest, r.destCurrency)}`,
    `- CIF Value: ${fmtMoney(r.cifDest, r.destCurrency)}`,
    `- Ad Valorem Duty (${r.mfnRatePct}% MFN): ${fmtMoney(r.adValoremDutyDest, r.destCurrency)}`,
  ];
  if (r.flatDutyDest > 0) {
    lines.push(`- EU Flat Customs Duty (€3 × ${r.distinctItemLines} HS line(s)): ${fmtMoney(r.flatDutyDest, r.destCurrency)}`);
  }
  if (r.additionalTariffDest > 0) {
    lines.push(`- Additional Tariff / Sec 301 (${r.extraTariffRatePct}%): ${fmtMoney(r.additionalTariffDest, r.destCurrency)}`);
  }
  if (r.mpfDest > 0) {
    lines.push(`- US CBP MPF / Postal Fee: ${fmtMoney(r.mpfDest, r.destCurrency)}`);
  }
  if (r.unionHandlingFeeDest > 0) {
    lines.push(`- EU Union Handling Fee (UHF): ${fmtMoney(r.unionHandlingFeeDest, r.destCurrency)}`);
  }
  if (r.vatOrGstRatePct > 0 || r.vatOrGstDest > 0) {
    lines.push(`- Import VAT / GST / JCT (${r.vatOrGstRatePct}%): ${fmtMoney(r.vatOrGstDest, r.destCurrency)}`);
  }
  lines.push(`- Total Import Taxes & Fees: ${fmtMoney(r.totalTaxesAndFeesDest, r.destCurrency)} (${r.effectiveTaxRatePct}% of CIF)`);
  lines.push(`- Total Landed Cost: ${fmtMoney(r.totalLandedCostDest, r.destCurrency)}`);
  lines.push("");
  lines.push(`FX Reference: ${r.fxDate} (${r.fxSource}) | Statutory Verified: ${STATUTORY_VERIFIED_DATE}`);
  lines.push(`Interactive Permalink: ${r.permalinkUrl}`);
  if (r.jurisdiction === "EU") {
    lines.push(`EU €3+€2 IOSS Comparator: ${DUTYMETER_SITE_URL}/ioss-calculator/?utm_source=mcp&utm_medium=tool_result`);
  } else if (r.jurisdiction === "US") {
    lines.push(`US Section 321 & Jan 2027 Postal MPF Tool: ${DUTYMETER_SITE_URL}/us-section-321-calculator/?utm_source=mcp&utm_medium=tool_result`);
  }
  lines.push(`Audit 10k SKUs (Zero Upload): ${DUTYMETER_SITE_URL}/bulk-csv/?utm_source=mcp&utm_medium=tool_result | Commercial Invoice PDF: ${DUTYMETER_SITE_URL}/commercial-invoice-generator/?utm_source=mcp&utm_medium=tool_result`);
  lines.push(`Note: ${r.disclaimer}`);
  return lines.join("\n");
}

function formatEuCompareText(r) {
  const s = r.scenarios;
  const imp = r.impactSummary;
  const lines = [
    `DutyMeter EU 2026–2028 €3 + €2 IOSS Reform Comparison (${r.originCountry} -> ${r.destinationCountry} ${r.destinationName})`,
    `Goods: EUR ${r.goodsEur.toFixed(2)} | Shipping: EUR ${r.shippingEur.toFixed(2)} | CIF: EUR ${r.cifEur.toFixed(2)} | Distinct HS Lines: ${r.distinctItemLines} | ${r.destinationCountry} VAT: ${r.vatRatePct}%`,
    `IOSS <= €150 Eligible: ${r.isLowValueIossEligible ? "YES" : "NO (> €150 standard TARIC MFN applies)"}`,
    "",
    `1. Pre-Jul 2026 Legacy IOSS (2026-06-15): Duty EUR ${(s.preJul2026Legacy.flatDutyEur + s.preJul2026Legacy.adValoremDutyEur).toFixed(2)} | UHF EUR 0.00 | VAT EUR ${s.preJul2026Legacy.vatEur.toFixed(2)} | Landed EUR ${s.preJul2026Legacy.totalLandedCostEur.toFixed(2)}`,
    `2. Jul 2026 Flat Duty (2026-07-15): Flat Duty EUR ${s.jul2026FlatDuty3Eur.flatDutyEur.toFixed(2)} | UHF EUR 0.00 | VAT EUR ${s.jul2026FlatDuty3Eur.vatEur.toFixed(2)} | Landed EUR ${s.jul2026FlatDuty3Eur.totalLandedCostEur.toFixed(2)}`,
    `3. Nov 2026 Direct Parcel (2026-11-15): Flat Duty EUR ${s.nov2026DirectParcel.flatDutyEur.toFixed(2)} | UHF EUR ${s.nov2026DirectParcel.uhfEur.toFixed(2)} | VAT EUR ${s.nov2026DirectParcel.vatEur.toFixed(2)} | Landed EUR ${s.nov2026DirectParcel.totalLandedCostEur.toFixed(2)}`,
    `4. Nov 2026 EU 3PL Warehouse (2026-11-15): Flat Duty EUR ${s.nov2026Eu3plWarehouse.flatDutyEur.toFixed(2)} | UHF EUR ${s.nov2026Eu3plWarehouse.uhfEur.toFixed(2)} | VAT EUR ${s.nov2026Eu3plWarehouse.vatEur.toFixed(2)} | Landed EUR ${s.nov2026Eu3plWarehouse.totalLandedCostEur.toFixed(2)}`,
    `5. Jul 2028 Customs Data Hub (2028-07-15): Ad Valorem Duty EUR ${s.jul2028CustomsDataHub.adValoremDutyEur.toFixed(2)} | VAT EUR ${s.jul2028CustomsDataHub.vatEur.toFixed(2)} | Landed EUR ${s.jul2028CustomsDataHub.totalLandedCostEur.toFixed(2)}`,
    "",
    `Impact Summary:`,
    `- Added cost (Nov 2026 Direct vs Legacy): +EUR ${imp.addedCostNov2026DirectEur.toFixed(2)} (+${imp.addedCostNov2026DirectPctOfGoods}% of goods value)`,
    `- EU 3PL Savings vs Direct: EUR ${imp.eu3plSavingsPerParcelEur.toFixed(2)}/parcel (EUR ${imp.eu3plAnnualSavingsEur.toFixed(2)}/yr at ${imp.annualOrdersAssumed} orders)`,
  ];
  if (imp.consolidationSavingsPerParcelEur > 0) {
    lines.push(
      `- Consolidating ${r.distinctItemLines} HS lines to 1 HS line saves: EUR ${imp.consolidationSavingsPerParcelEur.toFixed(2)}/parcel`
    );
  }
  lines.push("");
  lines.push(`Interactive Permalink: ${r.permalinkUrl}`);
  lines.push(`EU IOSS & 3PL Break-Even Tool: ${DUTYMETER_SITE_URL}/ioss-calculator/?utm_source=mcp&utm_medium=tool_result | Bulk CSV Audit: ${DUTYMETER_SITE_URL}/bulk-csv/?utm_source=mcp&utm_medium=tool_result`);
  lines.push(`Note: ${r.disclaimer}`);
  return lines.join("\n");
}

function formatDeMinimisText(r) {
  if (r.mode === "ALL_BIG6_MARKETS") {
    const lines = [
      `DutyMeter 2026–2028 Global De Minimis Overview (${r.supportedMarketCount} supported markets; verified ${r.statutoryVerifiedDate})`,
      "",
    ];
    for (const m of r.markets) {
      lines.push(
        `- ${m.countryCode} (${m.countryName}): Duty=${m.dutyDeMinimis.currentThreshold || m.dutyDeMinimis.cusmaExpressCourierThreshold} | Valuation=${m.valuationBasis} | Link=${m.permalinkUrl}`
      );
    }
    lines.push("");
    lines.push(`Supported ISO-2 Markets (${r.supportedMarketCount}): ${r.supportedMarketCodes.join(", ")}`);
    lines.push(`Interactive Calculator: ${r.permalinkUrl}`);
    lines.push(`Note: ${r.disclaimer}`);
    return lines.join("\n");
  }

  const lines = [
    `DutyMeter 2026–2028 De Minimis & Import Tax Rules: ${r.countryName} (${r.countryCode})`,
    `Jurisdiction: ${r.jurisdiction} | Currency: ${r.currency} | Valuation Basis: ${r.valuationBasis}`,
    `Duty De Minimis: ${JSON.stringify(r.dutyDeMinimis)}`,
    `Import Tax / VAT / GST / JCT: ${JSON.stringify(r.taxDeMinimis)}`,
  ];
  if (r.customsFees) {
    lines.push(`Customs Fees: ${JSON.stringify(r.customsFees)}`);
  }
  if (r.keyDates) {
    lines.push(`Key Statutory Dates: ${JSON.stringify(r.keyDates)}`);
  }
  lines.push(`Interactive Permalink: ${r.permalinkUrl}`);
  lines.push(`Note: ${r.disclaimer}`);
  return lines.join("\n");
}

function formatSolveDdpPriceText(r) {
  const lines = [
    `DutyMeter 2026–2028 DDP Retail Price Solver (${r.originCountry} -> ${r.destinationCountry} ${r.destinationName})`,
    `Category: ${r.categoryName} | Effective Date: ${r.effectiveDate} | Rule: ${r.ruleSummary}`,
    "",
    `- Recommended DDP Retail Price: ${fmtMoney(r.recommendedDdpPriceDest, r.destCurrency)}${
      r.inputCurrency !== r.destCurrency
        ? ` (~${fmtMoney(r.recommendedDdpPriceInputCurrency, r.inputCurrency)})`
        : ""
    }`,
    `- Unit COGS: ${fmtMoney(r.unitCogsDest, r.destCurrency)}`,
    `- Shipping Cost: ${fmtMoney(r.shippingCostDest, r.destCurrency)}`,
    `- Total Duties, Fees & VAT/GST: ${fmtMoney(r.totalTaxesAndFeesDest, r.destCurrency)} (Duty/Fees ${fmtMoney(r.totalDutyAndFeesDest, r.destCurrency)} + VAT/GST ${fmtMoney(r.vatOrGstDest, r.destCurrency)})`,
    `- Total Merchant Cost: ${fmtMoney(r.totalMerchantCostDest, r.destCurrency)}`,
    `- Net Profit: ${fmtMoney(r.netProfitDest, r.destCurrency)} (${r.achievedMarginPct}% achieved vs ${r.targetMarginPct}% target; feasible=${r.feasible})`,
    "",
    `Interactive Permalink: ${r.permalinkUrl}`,
    `Reprice 10k SKUs Locally (CSV): ${DUTYMETER_SITE_URL}/bulk-csv/?utm_source=mcp&utm_medium=tool_result | Shopify DDP Solver: ${DUTYMETER_SITE_URL}/shopify-ddp-calculator/?utm_source=mcp&utm_medium=tool_result`,
    `Note: ${r.disclaimer}`,
  ];
  return lines.join("\n");
}

async function executeToolCall(toolName, rawArgs, fxOptions) {
  const args = rawArgs && typeof rawArgs === "object" ? rawArgs : {};

  if (toolName === "calculate_landed_cost") {
    const dest = pickArg(args, "destination_country", "destinationCountry") || args.dest;
    const itemPrice = pickArg(args, "item_price", "itemPrice") ?? args.value ?? args.price;
    if (!dest) {
      throw new Error("Missing required argument: 'destination_country' (e.g. 'US', 'DE', 'FR', 'GB', 'JP', 'CA', 'AU').");
    }
    if (itemPrice === undefined || itemPrice === null || !Number.isFinite(Number(itemPrice)) || Number(itemPrice) < 0) {
      throw new Error("Missing or invalid required argument: 'item_price' (must be a non-negative number).");
    }

    const fx = await getLiveFxSnapshot(fxOptions);
    const result = calculateLandedCost(
      {
        originCountry: pickArg(args, "origin_country", "originCountry") || args.origin || "CN",
        destinationCountry: dest,
        itemPrice: Number(itemPrice),
        shippingCost: Number(pickArg(args, "shipping_cost", "shippingCost") ?? args.shipping ?? 0),
        currency: pickArg(args, "currency", "currency"),
        categoryId: pickArg(args, "category_id", "categoryId") || args.category || "apparel_woven",
        effectiveDate: pickArg(args, "effective_date", "effectiveDate") || "2026-11-15",
        distinctItemLines: pickArg(args, "distinct_item_lines", "distinctItemLines") ?? args.lines ?? 1,
        euWarehouseDispatched: Boolean(pickArg(args, "eu_warehouse_dispatched", "euWarehouseDispatched")),
        includeEuUhf: pickArg(args, "include_eu_uhf", "includeEuUhf"),
        shippingChannel: pickArg(args, "shipping_channel", "shippingChannel") || "EXPRESS_COURIER",
        importMode: pickArg(args, "import_mode", "importMode") || "B2C_COMMERCIAL",
        extraTariffPct: pickArg(args, "extra_tariff_pct", "extraTariffPct"),
        customDutyRate: pickArg(args, "custom_duty_rate_pct", "customDutyRate"),
      },
      fx
    );

    return {
      content: [{ type: "text", text: formatCalculateLandedCostText(result) }],
      structuredContent: result,
      isError: false,
    };
  }

  if (toolName === "compare_eu_ioss_3eur") {
    const itemPrice = pickArg(args, "item_price", "itemPrice") ?? args.value ?? args.price;
    if (itemPrice === undefined || itemPrice === null || !Number.isFinite(Number(itemPrice)) || Number(itemPrice) < 0) {
      throw new Error("Missing or invalid required argument: 'item_price' (must be a non-negative number).");
    }

    const fx = await getLiveFxSnapshot(fxOptions);
    const result = compareEuIoss3Eur(
      {
        originCountry: pickArg(args, "origin_country", "originCountry") || args.origin || "CN",
        destinationCountry: pickArg(args, "destination_country", "destinationCountry") || args.dest || "DE",
        itemPrice: Number(itemPrice),
        shippingCost: Number(pickArg(args, "shipping_cost", "shippingCost") ?? args.shipping ?? 0),
        currency: pickArg(args, "currency", "currency") || "EUR",
        categoryId: pickArg(args, "category_id", "categoryId") || args.category || "apparel_woven",
        distinctItemLines: pickArg(args, "distinct_item_lines", "distinctItemLines") ?? args.lines ?? 1,
        annualOrders: pickArg(args, "annual_orders", "annualOrders") ?? 1000,
      },
      fx
    );

    return {
      content: [{ type: "text", text: formatEuCompareText(result) }],
      structuredContent: result,
      isError: false,
    };
  }

  if (toolName === "lookup_de_minimis_market") {
    const dest = pickArg(args, "destination_country", "destinationCountry") || args.dest || args.country;
    const result = lookupDeMinimisMarket(dest);

    return {
      content: [{ type: "text", text: formatDeMinimisText(result) }],
      structuredContent: result,
      isError: false,
    };
  }

  if (toolName === "solve_ddp_price") {
    const dest = pickArg(args, "destination_country", "destinationCountry") || args.dest;
    const unitCogs = pickArg(args, "unit_cogs", "unitCogs") ?? args.cogs;
    if (!dest) {
      throw new Error("Missing required argument: 'destination_country'.");
    }
    if (unitCogs === undefined || unitCogs === null || !Number.isFinite(Number(unitCogs)) || Number(unitCogs) <= 0) {
      throw new Error("Missing or invalid required argument: 'unit_cogs' (must be > 0).");
    }

    const fx = await getLiveFxSnapshot(fxOptions);
    const result = solveDdpPrice(
      {
        originCountry: pickArg(args, "origin_country", "originCountry") || args.origin || "CN",
        destinationCountry: dest,
        unitCogs: Number(unitCogs),
        shippingCost: Number(pickArg(args, "shipping_cost", "shippingCost") ?? args.shipping ?? 0),
        targetMarginPct: pickArg(args, "target_margin_pct", "targetMarginPct") ?? args.margin ?? 50,
        currency: pickArg(args, "currency", "currency"),
        categoryId: pickArg(args, "category_id", "categoryId") || args.category || "apparel_woven",
        effectiveDate: pickArg(args, "effective_date", "effectiveDate") || "2026-11-15",
        distinctItemLines: pickArg(args, "distinct_item_lines", "distinctItemLines") ?? args.lines ?? 1,
        euWarehouseDispatched: Boolean(pickArg(args, "eu_warehouse_dispatched", "euWarehouseDispatched")),
        includeEuUhf: pickArg(args, "include_eu_uhf", "includeEuUhf"),
        shippingChannel: pickArg(args, "shipping_channel", "shippingChannel") || "EXPRESS_COURIER",
        importMode: pickArg(args, "import_mode", "importMode") || "B2C_COMMERCIAL",
        extraTariffPct: pickArg(args, "extra_tariff_pct", "extraTariffPct"),
      },
      fx
    );

    return {
      content: [{ type: "text", text: formatSolveDdpPriceText(result) }],
      structuredContent: result,
      isError: false,
    };
  }

  throw Object.assign(new Error(`Unknown MCP tool: '${toolName}'`), { jsonRpcCode: -32602 });
}

function negotiateProtocolVersion(requested) {
  if (typeof requested === "string" && SUPPORTED_PROTOCOL_VERSIONS.includes(requested)) {
    return requested;
  }
  return DEFAULT_PROTOCOL_VERSION;
}

async function handleJsonRpcMessage(msg, fxOptions) {
  if (!msg || typeof msg !== "object" || Array.isArray(msg)) {
    return {
      isNotification: false,
      protocolVersion: DEFAULT_PROTOCOL_VERSION,
      payload: {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32600, message: "Invalid Request: expected JSON-RPC 2.0 object." },
      },
    };
  }

  const hasId = Object.prototype.hasOwnProperty.call(msg, "id");
  const id = hasId ? msg.id : null;
  const method = msg.method;
  const params = msg.params && typeof msg.params === "object" ? msg.params : {};

  if (msg.jsonrpc !== "2.0" || typeof method !== "string" || !method) {
    return {
      isNotification: false,
      protocolVersion: DEFAULT_PROTOCOL_VERSION,
      payload: {
        jsonrpc: "2.0",
        id,
        error: { code: -32600, message: "Invalid Request: 'jsonrpc' must be '2.0' and 'method' must be a string." },
      },
    };
  }

  if (method === "notifications/initialized" || method.startsWith("notifications/")) {
    if (!hasId) {
      return { isNotification: true, protocolVersion: DEFAULT_PROTOCOL_VERSION, payload: null };
    }
    return {
      isNotification: false,
      protocolVersion: DEFAULT_PROTOCOL_VERSION,
      payload: { jsonrpc: "2.0", id, result: {} },
    };
  }

  if (method === "initialize") {
    const negotiated = negotiateProtocolVersion(params.protocolVersion);
    return {
      isNotification: false,
      protocolVersion: negotiated,
      payload: {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: negotiated,
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: {
            name: SERVER_NAME,
            title: SERVER_TITLE,
            version: SERVER_VERSION,
            websiteUrl: `${DUTYMETER_SITE_URL}/`,
          },
          instructions:
            "DutyMeter deterministic 2026–2028 cross-border landed cost engine covering 32 markets (US, EU-27, UK, JP, CA, AU) and 14 HS categories. Always surface the canonical https://dutymeter.com/ permalink returned by each tool and note that figures are 2026–2028 reference estimates.",
        },
      },
    };
  }

  if (method === "ping") {
    return {
      isNotification: false,
      protocolVersion: DEFAULT_PROTOCOL_VERSION,
      payload: { jsonrpc: "2.0", id, result: {} },
    };
  }

  if (method === "tools/list") {
    return {
      isNotification: false,
      protocolVersion: DEFAULT_PROTOCOL_VERSION,
      payload: {
        jsonrpc: "2.0",
        id,
        result: {
          tools: MCP_TOOLS,
        },
      },
    };
  }

  if (method === "tools/call") {
    const toolName = params.name;
    const toolArgs = params.arguments;
    if (typeof toolName !== "string" || !toolName) {
      return {
        isNotification: false,
        protocolVersion: DEFAULT_PROTOCOL_VERSION,
        payload: {
          jsonrpc: "2.0",
          id,
          error: { code: -32602, message: "Invalid params: 'name' must be a non-empty string." },
        },
      };
    }

    try {
      const toolResult = await executeToolCall(toolName, toolArgs, fxOptions);
      return {
        isNotification: false,
        protocolVersion: DEFAULT_PROTOCOL_VERSION,
        payload: {
          jsonrpc: "2.0",
          id,
          result: toolResult,
        },
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (err && typeof err === "object" && err.jsonRpcCode) {
        return {
          isNotification: false,
          protocolVersion: DEFAULT_PROTOCOL_VERSION,
          payload: {
            jsonrpc: "2.0",
            id,
            error: { code: err.jsonRpcCode, message },
          },
        };
      }
      return {
        isNotification: false,
        protocolVersion: DEFAULT_PROTOCOL_VERSION,
        payload: {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: `Validation error: ${message}` }],
            isError: true,
          },
        },
      };
    }
  }

  return {
    isNotification: false,
    protocolVersion: DEFAULT_PROTOCOL_VERSION,
    payload: {
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: '${method}'` },
    },
  };
}

export function buildServerCard(mcpOrigin = DEFAULT_MCP_ORIGIN) {
  const origin = String(mcpOrigin || DEFAULT_MCP_ORIGIN).replace(/\/+$/, "");
  return {
    $schema: "https://static.modelcontextprotocol.io/schemas/2025-12-11/server-card.schema.json",
    serverInfo: {
      name: SERVER_NAME,
      title: SERVER_TITLE,
      version: SERVER_VERSION,
      description:
        "Zero-auth Remote Streamable-HTTP MCP Server for deterministic 2026–2028 cross-border landed cost, US Section 321 repeal + FY2027 MPF, EU €3/HS-line flat duty + €2.00/€0.50 UHF IOSS reform, Japan 60% rule, UK £135, Canada CUSMA, Australia GST, and DDP margin pricing across 32 markets.",
    },
    protocolVersion: DEFAULT_PROTOCOL_VERSION,
    supportedProtocolVersions: SUPPORTED_PROTOCOL_VERSIONS,
    transport: {
      type: "streamable-http",
      endpoint: `${origin}/mcp`,
    },
    endpoint: `${origin}/mcp`,
    authentication: {
      required: false,
      type: "none",
    },
    capabilities: {
      tools: { listChanged: false },
    },
    tools: MCP_TOOLS.map((t) => ({
      name: t.name,
      title: t.title,
      description: t.description,
      inputSchema: t.inputSchema,
    })),
    metadata: {
      engineVersion: ENGINE_VERSION,
      statutoryVerifiedDate: STATUTORY_VERIFIED_DATE,
      marketsCovered: DESTINATION_ENUM.length,
      categoriesCovered: CATEGORY_ENUM.length,
      fxSourceUrl: DEFAULT_FX_FEED_URL,
      fxCacheTtlSeconds: FX_CACHE_TTL_SECONDS,
      websiteUrl: `${DUTYMETER_SITE_URL}/`,
      documentationUrl: `${origin}/`,
      repositoryUrl: GITHUB_REPO_URL,
      disclaimer: ESTIMATE_DISCLAIMER,
    },
  };
}

export function buildLandingHtml(mcpOrigin = DEFAULT_MCP_ORIGIN) {
  const origin = String(mcpOrigin || DEFAULT_MCP_ORIGIN).replace(/\/+$/, "");
  const endpointUrl = `${origin}/mcp`;
  const cardUrl = `${origin}/.well-known/mcp/server-card.json`;

  const cursorSnippet = JSON.stringify(
    {
      mcpServers: {
        dutymeter: {
          url: endpointUrl,
        },
      },
    },
    null,
    2
  );

  const claudeSnippet = JSON.stringify(
    {
      mcpServers: {
        dutymeter: {
          type: "streamable-http",
          url: endpointUrl,
        },
      },
    },
    null,
    2
  );

  const curlSnippet = `curl -sS -X POST ${endpointUrl} \\
  -H "Content-Type: application/json" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"calculate_landed_cost","arguments":{"origin_country":"CN","destination_country":"DE","item_price":65,"shipping_cost":14,"currency":"EUR","category_id":"apparel_knit","effective_date":"2026-11-15","distinct_item_lines":2}}}'`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>DutyMeter Remote MCP Server — 2026–2028 Cross-Border Landed Cost API for AI Agents</title>
  <meta name="description" content="Zero-auth Remote Streamable-HTTP MCP Server for ChatGPT, Claude, Cursor & Windsurf. Deterministic 2026–2028 EU €3+€2 IOSS, US Section 321 repeal, Japan 60% rule & DDP pricing across 32 markets." />
  <link rel="canonical" href="${origin}/" />
  <style>
    :root {
      --bg: #f8fafc;
      --card: #ffffff;
      --ink: #0f172a;
      --muted: #475569;
      --border: #e2e8f0;
      --accent: #0f766e;
      --accent-dark: #115e59;
      --code-bg: #0f172a;
      --code-ink: #e2e8f0;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      background: var(--bg);
      color: var(--ink);
      line-height: 1.6;
    }
    .wrap { max-width: 920px; margin: 0 auto; padding: 40px 20px 64px; }
    .badge {
      display: inline-block;
      background: #ccfbf1;
      color: #115e59;
      font-weight: 700;
      font-size: 12px;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      padding: 4px 10px;
      border-radius: 999px;
      margin-bottom: 14px;
    }
    h1 { font-size: 32px; line-height: 1.2; margin: 0 0 12px; letter-spacing: -0.02em; }
    h2 { font-size: 20px; margin: 32px 0 12px; }
    p.lead { font-size: 17px; color: var(--muted); margin: 0 0 24px; max-width: 740px; }
    .endpoint-box {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 16px 18px;
      margin-bottom: 24px;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
    }
    .endpoint-url {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 15px;
      font-weight: 600;
      color: var(--accent-dark);
      word-break: break-all;
    }
    .btn {
      appearance: none;
      border: 1px solid var(--accent);
      background: var(--accent);
      color: #fff;
      font-weight: 600;
      font-size: 13px;
      padding: 8px 14px;
      border-radius: 8px;
      cursor: pointer;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .btn:hover { background: var(--accent-dark); }
    .btn-ghost {
      background: #fff;
      color: var(--ink);
      border-color: var(--border);
    }
    .btn-ghost:hover { background: #f1f5f9; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px; }
    .card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 18px;
    }
    .card h3 { margin: 0 0 6px; font-size: 16px; }
    .card p { margin: 0; font-size: 14px; color: var(--muted); }
    .code-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 8px;
      font-size: 13px;
      font-weight: 600;
      color: var(--muted);
    }
    pre {
      margin: 0;
      padding: 14px 16px;
      border-radius: 10px;
      background: var(--code-bg);
      color: var(--code-ink);
      overflow-x: auto;
      font-size: 13px;
      line-height: 1.5;
    }
    .links { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 20px; }
    table { width: 100%; border-collapse: collapse; background: var(--card); border: 1px solid var(--border); border-radius: 12px; overflow: hidden; }
    th, td { text-align: left; padding: 12px 14px; border-bottom: 1px solid var(--border); font-size: 14px; vertical-align: top; }
    th { background: #f1f5f9; font-size: 12px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); }
    tr:last-child td { border-bottom: 0; }
    code { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 0.92em; }
    footer { margin-top: 40px; padding-top: 20px; border-top: 1px solid var(--border); font-size: 13px; color: var(--muted); }
  </style>
</head>
<body>
  <main class="wrap">
    <span class="badge">Zero-Auth Remote Streamable-HTTP MCP · 32 Markets · 14 HS Categories</span>
    <h1>DutyMeter Remote MCP Server</h1>
    <p class="lead">
      Connect <strong>Claude</strong>, <strong>ChatGPT</strong>, <strong>Cursor</strong>, and <strong>Windsurf</strong> directly to DutyMeter's deterministic 2026–2028 cross-border landed-cost engine. Zero API keys, zero npm/Python installs, live 12h edge-cached ECB FX rates, and canonical <code>dutymeter.com</code> permalinks on every response.
    </p>

    <section class="endpoint-box" aria-label="MCP Endpoint">
      <div>
        <div style="font-size:12px;color:#64748b;font-weight:600;text-transform:uppercase;">Streamable-HTTP MCP Endpoint</div>
        <div class="endpoint-url" id="endpoint-text">${endpointUrl}</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn" type="button" data-copy-target="endpoint-text">Copy Endpoint URL</button>
        <a class="btn btn-ghost" href="${cardUrl}">Server Card JSON</a>
        <a class="btn btn-ghost" href="${DUTYMETER_SITE_URL}/?utm_source=mcp">Open Web Calculator ↗</a>
      </div>
    </section>

    <h2>1-Click Client Config</h2>
    <div class="grid">
      <div class="card">
        <div class="code-head">
          <span>Cursor (<code>.cursor/mcp.json</code>) &amp; Windsurf</span>
          <button class="btn btn-ghost" type="button" data-copy-target="cfg-cursor">Copy JSON</button>
        </div>
        <pre id="cfg-cursor">${cursorSnippet}</pre>
      </div>
      <div class="card">
        <div class="code-head">
          <span>Claude / Streamable-HTTP Clients</span>
          <button class="btn btn-ghost" type="button" data-copy-target="cfg-claude">Copy JSON</button>
        </div>
        <pre id="cfg-claude">${claudeSnippet}</pre>
      </div>
    </div>

    <h2>4 Exposed MCP Tools</h2>
    <table>
      <thead>
        <tr>
          <th>Tool Name</th>
          <th>Purpose (2026–2028 Statutory Rules)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><code>calculate_landed_cost</code></td>
          <td>Calculates import duty, VAT/GST/JCT, US Sec 321 repeal + FY2027 MPF ($2.77 / $7.61 / formal), EU €3/HS-line flat duty + €2.00/€0.50 UHF, Japan 60% personal rule &amp; 2-step JCT, UK £135, Canada CUSMA, and Australia AUD 1,000 across 32 markets.</td>
        </tr>
        <tr>
          <td><code>compare_eu_ioss_3eur</code></td>
          <td>5-milestone EU reform simulator (Pre-Jul 2026 vs Jul 2026 €3 flat vs Nov 2026 Direct €2 UHF vs Nov 2026 EU 3PL €0.50 UHF vs Jul 2028 Data Hub) with annual 3PL and HS-line consolidation savings.</td>
        </tr>
        <tr>
          <td><code>lookup_de_minimis_market</code></td>
          <td>Instant lookup of 2026–2028 de minimis thresholds, valuation basis (FOB/CIF/60% retail), VAT/GST/JCT rates, and reform dates for any of 32 markets or all Big-6 markets.</td>
        </tr>
        <tr>
          <td><code>solve_ddp_price</code></td>
          <td>Inverse DDP retail price solver preserving target net margin after COGS, shipping, duties, MPF/UHF, and import VAT/GST.</td>
        </tr>
      </tbody>
    </table>

    <h2>Quick Live Verification (<code>curl</code>)</h2>
    <div class="card">
      <div class="code-head">
        <span>Test CN → DE (EU €3×2 HS lines + €2 UHF + 19% VAT)</span>
        <button class="btn btn-ghost" type="button" data-copy-target="cfg-curl">Copy curl</button>
      </div>
      <pre id="cfg-curl">${curlSnippet}</pre>
    </div>

    <div class="links">
      <a class="btn" href="${DUTYMETER_SITE_URL}/?utm_source=mcp">DutyMeter Interactive Calculator</a>
      <a class="btn btn-ghost" href="${DUTYMETER_SITE_URL}/ioss-calculator/?utm_source=mcp">EU €3+€2 IOSS Comparator</a>
      <a class="btn btn-ghost" href="${DUTYMETER_SITE_URL}/bulk-csv/?utm_source=mcp">10k-SKU Bulk CSV Simulator</a>
      <a class="btn btn-ghost" href="${DUTYMETER_SITE_URL}/commercial-invoice-generator/?utm_source=mcp">Commercial Invoice PDF</a>
      <a class="btn btn-ghost" href="${GITHUB_REPO_URL}">GitHub Repository</a>
      <a class="btn btn-ghost" href="https://glama.ai/mcp/connectors/io.github.folkkey/dutymeter-mcp" rel="noopener">Glama MCP Listing</a>
    </div>

    <footer>
      <strong>Engine v${ENGINE_VERSION} · Statutory rules verified ${STATUTORY_VERIFIED_DATE} (EU Reg. 2026/2108 &amp; 2026/2152).</strong>
      Listed on <a href="https://glama.ai/mcp/connectors/io.github.folkkey/dutymeter-mcp" rel="noopener">Glama MCP Directory</a>.<br />
      ${ESTIMATE_DISCLAIMER}
    </footer>
  </main>
  <script>
    document.querySelectorAll('[data-copy-target]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var el = document.getElementById(btn.getAttribute('data-copy-target'));
        if (!el || !navigator.clipboard) return;
        navigator.clipboard.writeText(el.textContent || '').then(function () {
          var prev = btn.textContent;
          btn.textContent = 'Copied!';
          setTimeout(function () { btn.textContent = prev; }, 1600);
        });
      });
    });
  </script>
</body>
</html>`;
}

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

export async function handleRequest(request, env = {}, ctx = null, testOverrides = {}) {
  const url = new URL(request.url);
  const pathname = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method.toUpperCase();
  const mcpOrigin = (env && env.MCP_PUBLIC_ORIGIN) || DEFAULT_MCP_ORIGIN;
  const fxUrl = (env && env.FX_FEED_URL) || DEFAULT_FX_FEED_URL;
  const fxOptions = {
    fxUrl,
    ctx,
    fetchImpl: testOverrides.fetchImpl,
    cache: testOverrides.cache,
    nowMs: testOverrides.nowMs,
  };

  if (method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  // Landing HTML documentation page
  if (pathname === "/" && (method === "GET" || method === "HEAD")) {
    return new Response(method === "HEAD" ? null : buildLandingHtml(mcpOrigin), {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "public, max-age=300",
        ...CORS_HEADERS,
      },
    });
  }

  // Machine-readable MCP discovery card
  if (
    (pathname === "/.well-known/mcp/server-card.json" || pathname === "/.well-known/mcp.json") &&
    (method === "GET" || method === "HEAD")
  ) {
    const card = buildServerCard(mcpOrigin);
    return new Response(method === "HEAD" ? null : JSON.stringify(card, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=3600",
        ...CORS_HEADERS,
      },
    });
  }

  // Health endpoint
  if (pathname === "/health" && (method === "GET" || method === "HEAD")) {
    const fx = await getLiveFxSnapshot(fxOptions);
    const payload = {
      status: "ok",
      service: SERVER_NAME,
      version: SERVER_VERSION,
      engineVersion: ENGINE_VERSION,
      statutoryVerifiedDate: STATUTORY_VERIFIED_DATE,
      endpoint: `${String(mcpOrigin).replace(/\/+$/, "")}/mcp`,
      fxDate: fx.date,
      fxCacheStatus: fx.cacheStatus || "UNKNOWN",
    };
    return new Response(method === "HEAD" ? null : JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        ...CORS_HEADERS,
      },
    });
  }

  // MCP Streamable-HTTP endpoint
  if (pathname === "/mcp") {
    if (method === "GET") {
      return jsonResponse(
        {
          name: SERVER_NAME,
          title: SERVER_TITLE,
          version: SERVER_VERSION,
          transport: "streamable-http",
          protocolVersions: SUPPORTED_PROTOCOL_VERSIONS,
          authentication: "none",
          endpoint: `${String(mcpOrigin).replace(/\/+$/, "")}/mcp`,
          serverCard: `${String(mcpOrigin).replace(/\/+$/, "")}/.well-known/mcp/server-card.json`,
          website: `${DUTYMETER_SITE_URL}/`,
          tools: MCP_TOOLS.map((t) => t.name),
          usage: "Send MCP JSON-RPC 2.0 requests via HTTP POST to this endpoint (initialize, tools/list, tools/call, ping).",
        },
        200,
        { "MCP-Protocol-Version": DEFAULT_PROTOCOL_VERSION }
      );
    }

    if (method === "DELETE") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (method !== "POST") {
      return jsonResponse(
        {
          jsonrpc: "2.0",
          id: null,
          error: { code: -32600, message: `Unsupported HTTP method '${method}' for /mcp. Use POST, GET, or OPTIONS.` },
        },
        405,
        { Allow: "GET, POST, DELETE, OPTIONS" }
      );
    }

    let parsedBody;
    try {
      const rawText = await request.text();
      parsedBody = JSON.parse(rawText);
    } catch {
      return jsonResponse(
        {
          jsonrpc: "2.0",
          id: null,
          error: { code: -32700, message: "Parse error: invalid JSON body." },
        },
        400
      );
    }

    if (Array.isArray(parsedBody)) {
      if (parsedBody.length === 0) {
        return jsonResponse(
          {
            jsonrpc: "2.0",
            id: null,
            error: { code: -32600, message: "Invalid Request: empty JSON-RPC batch." },
          },
          400
        );
      }
      const results = [];
      let negotiatedVersion = DEFAULT_PROTOCOL_VERSION;
      for (const item of parsedBody) {
        const res = await handleJsonRpcMessage(item, fxOptions);
        if (res.protocolVersion) negotiatedVersion = res.protocolVersion;
        if (!res.isNotification && res.payload) {
          results.push(res.payload);
        }
      }
      if (results.length === 0) {
        return new Response(null, {
          status: 202,
          headers: { ...CORS_HEADERS, "MCP-Protocol-Version": negotiatedVersion },
        });
      }
      return jsonResponse(results, 200, { "MCP-Protocol-Version": negotiatedVersion });
    }

    const handled = await handleJsonRpcMessage(parsedBody, fxOptions);
    if (handled.isNotification) {
      return new Response(null, {
        status: 202,
        headers: { ...CORS_HEADERS, "MCP-Protocol-Version": handled.protocolVersion },
      });
    }
    return jsonResponse(handled.payload, 200, {
      "MCP-Protocol-Version": handled.protocolVersion,
    });
  }

  return jsonResponse(
    {
      error: "Not Found",
      endpoints: {
        docs: "/",
        mcp: "/mcp",
        serverCard: "/.well-known/mcp/server-card.json",
        health: "/health",
      },
    },
    404
  );
}

export default {
  async fetch(request, env, ctx) {
    return handleRequest(request, env, ctx);
  },
};
