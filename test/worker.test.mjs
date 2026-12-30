import test from "node:test";
import assert from "node:assert/strict";

import worker, {
  MCP_TOOLS,
  handleRequest,
  resetFxCacheForTests,
} from "../src/worker.js";
import {
  DEFAULT_FX_SNAPSHOT,
  DESTINATION_COUNTRIES,
  PRODUCT_CATEGORIES,
} from "../src/engine.js";

function makeJsonRpcRequest(body, path = "/mcp", extraHeaders = {}) {
  return new Request(`https://mcp.dutymeter.com${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...extraHeaders,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function makeOfflineOverrides() {
  return {
    cache: null,
    fetchImpl: async () => {
      throw new Error("offline in unit test");
    },
  };
}

test("1. OPTIONS /mcp returns 204 with permissive CORS headers", async () => {
  const req = new Request("https://mcp.dutymeter.com/mcp", { method: "OPTIONS" });
  const res = await handleRequest(req, {}, null, makeOfflineOverrides());
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), "*");
  assert.match(res.headers.get("Access-Control-Allow-Methods") || "", /POST/);
  assert.match(res.headers.get("Access-Control-Allow-Headers") || "", /MCP-Protocol-Version/);
});

test("2. GET / returns HTML docs page with Cursor/Claude snippets and DutyMeter links", async () => {
  const req = new Request("https://mcp.dutymeter.com/", { method: "GET" });
  const res = await handleRequest(req, {}, null, makeOfflineOverrides());
  assert.equal(res.status, 200);
  assert.match(res.headers.get("Content-Type") || "", /text\/html/);
  const html = await res.text();
  assert.match(html, /https:\/\/mcp\.dutymeter\.com\/mcp/);
  assert.match(html, /https:\/\/dutymeter\.com/);
  assert.match(html, /calculate_landed_cost/);
  assert.match(html, /compare_eu_ioss_3eur/);
  assert.match(html, /lookup_de_minimis_market/);
  assert.match(html, /solve_ddp_price/);
  assert.match(html, /mcpServers/);
});

test("3. GET /.well-known/mcp/server-card.json returns valid discovery card", async () => {
  const req = new Request("https://mcp.dutymeter.com/.well-known/mcp/server-card.json");
  const res = await handleRequest(req, {}, null, makeOfflineOverrides());
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), "*");
  const card = await res.json();
  assert.equal(card.serverInfo.name, "dutymeter-mcp");
  assert.equal(card.endpoint, "https://mcp.dutymeter.com/mcp");
  assert.equal(card.transport.type, "streamable-http");
  assert.equal(card.authentication.required, false);
  assert.equal(card.tools.length, 4);
  assert.equal(card.metadata.marketsCovered, 32);
  assert.equal(card.metadata.categoriesCovered, 14);
});

test("4. GET /mcp returns zero-auth server info JSON", async () => {
  const req = new Request("https://mcp.dutymeter.com/mcp", { method: "GET" });
  const res = await handleRequest(req, {}, null, makeOfflineOverrides());
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.name, "dutymeter-mcp");
  assert.equal(body.transport, "streamable-http");
  assert.equal(body.authentication, "none");
  assert.deepEqual(body.tools, [
    "calculate_landed_cost",
    "compare_eu_ioss_3eur",
    "lookup_de_minimis_market",
    "solve_ddp_price",
  ]);
});

test("5. POST /mcp initialize negotiates protocol version and exposes capabilities", async () => {
  const req = makeJsonRpcRequest({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test-client", version: "1.0.0" },
    },
  });
  const res = await handleRequest(req, {}, null, makeOfflineOverrides());
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("MCP-Protocol-Version"), "2025-06-18");
  const json = await res.json();
  assert.equal(json.jsonrpc, "2.0");
  assert.equal(json.id, 1);
  assert.equal(json.result.protocolVersion, "2025-06-18");
  assert.equal(json.result.serverInfo.name, "dutymeter-mcp");
  assert.ok(json.result.capabilities.tools);
});

test("6. POST /mcp notifications/initialized returns 202 Accepted and ping returns empty result", async () => {
  const notifReq = makeJsonRpcRequest({
    jsonrpc: "2.0",
    method: "notifications/initialized",
  });
  const notifRes = await handleRequest(notifReq, {}, null, makeOfflineOverrides());
  assert.equal(notifRes.status, 202);

  const pingReq = makeJsonRpcRequest({
    jsonrpc: "2.0",
    id: "ping-1",
    method: "ping",
  });
  const pingRes = await handleRequest(pingReq, {}, null, makeOfflineOverrides());
  assert.equal(pingRes.status, 200);
  const pingJson = await pingRes.json();
  assert.deepEqual(pingJson, { jsonrpc: "2.0", id: "ping-1", result: {} });
});

test("7. POST /mcp tools/list returns all 4 tools with valid schemas", async () => {
  const req = makeJsonRpcRequest({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  const res = await handleRequest(req, {}, null, makeOfflineOverrides());
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.result.tools.length, 4);
  assert.equal(MCP_TOOLS.length, 4);
  for (const tool of json.result.tools) {
    assert.ok(tool.name);
    assert.ok(tool.description);
    assert.equal(tool.inputSchema.type, "object");
  }
});

test("8. tools/call calculate_landed_cost CN -> DE models EU €3×2 HS lines + €2 UHF + 19% VAT", async () => {
  resetFxCacheForTests();
  const req = makeJsonRpcRequest({
    jsonrpc: "2.0",
    id: 10,
    method: "tools/call",
    params: {
      name: "calculate_landed_cost",
      arguments: {
        origin_country: "CN",
        destination_country: "DE",
        item_price: 65,
        shipping_cost: 14,
        currency: "EUR",
        category_id: "apparel_knit",
        effective_date: "2026-11-15",
        distinct_item_lines: 2,
      },
    },
  });
  const res = await handleRequest(req, {}, null, makeOfflineOverrides());
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.result.isError, false);

  const sc = json.result.structuredContent;
  assert.equal(sc.destCurrency, "EUR");
  assert.equal(sc.cifDest, 79);
  assert.equal(sc.flatDutyDest, 6); // €3 x 2 HS lines
  assert.equal(sc.unionHandlingFeeDest, 2); // €2 direct UHF
  assert.equal(sc.vatOrGstDest, 16.53); // (79 + 6 + 2) * 0.19 = 16.53
  assert.equal(sc.totalTaxesAndFeesDest, 24.53);
  assert.equal(sc.totalLandedCostDest, 103.53);
  assert.match(sc.permalinkUrl, /^https:\/\/dutymeter\.com\/\?.*origin=CN.*dest=DE.*utm_source=mcp/);
  assert.match(json.result.content[0].text, /https:\/\/dutymeter\.com\/\?/);
});

test("9. tools/call calculate_landed_cost CN -> US models Sec 321 repeal + MFN + Sec 301 + $2.77 FY2027 MPF", async () => {
  resetFxCacheForTests();
  const req = makeJsonRpcRequest({
    jsonrpc: "2.0",
    id: 11,
    method: "tools/call",
    params: {
      name: "calculate_landed_cost",
      arguments: {
        origin_country: "CN",
        destination_country: "US",
        item_price: 100,
        shipping_cost: 15,
        currency: "USD",
        category_id: "apparel_woven",
        effective_date: "2027-07-15",
      },
    },
  });
  const res = await handleRequest(req, {}, null, makeOfflineOverrides());
  assert.equal(res.status, 200);
  const json = await res.json();
  const sc = json.result.structuredContent;
  assert.equal(sc.deMinimisExempt, false);
  assert.equal(sc.adValoremDutyDest, 16.5); // 16.5% MFN on $100 FOB
  assert.equal(sc.additionalTariffDest, 7.5); // 7.5% default Sec 301
  assert.equal(sc.mpfDest, 2.77); // FY2027 informal MPF
  assert.equal(sc.totalTaxesAndFeesDest, 26.77);
  assert.equal(sc.totalLandedCostDest, 141.77);
  assert.match(sc.permalinkUrl, /^https:\/\/dutymeter\.com\/\?.*origin=CN.*dest=US.*utm_source=mcp/);
});

test("10. tools/call calculate_landed_cost JP personal 60% rule vs HS 61 knitwear mandatory exclusion", async () => {
  resetFxCacheForTests();
  // Non-excluded woven apparel <= ¥16,666 retail -> 60% = ¥9,000 <= ¥10,000 -> exempt!
  const exemptReq = makeJsonRpcRequest({
    jsonrpc: "2.0",
    id: 12,
    method: "tools/call",
    params: {
      name: "calculate_landed_cost",
      arguments: {
        origin_country: "CN",
        destination_country: "JP",
        item_price: 15000,
        shipping_cost: 1500,
        currency: "JPY",
        category_id: "apparel_woven",
        import_mode: "PERSONAL",
      },
    },
  });
  const exemptRes = await (await handleRequest(exemptReq, {}, null, makeOfflineOverrides())).json();
  assert.equal(exemptRes.result.structuredContent.deMinimisExempt, true);
  assert.equal(exemptRes.result.structuredContent.totalTaxesAndFeesDest, 0);

  // Excluded knitted apparel (HS 61) -> exemption disallowed even <= ¥10,000!
  const excludedReq = makeJsonRpcRequest({
    jsonrpc: "2.0",
    id: 13,
    method: "tools/call",
    params: {
      name: "calculate_landed_cost",
      arguments: {
        origin_country: "CN",
        destination_country: "JP",
        item_price: 15000,
        shipping_cost: 1500,
        currency: "JPY",
        category_id: "apparel_knit",
        import_mode: "PERSONAL",
      },
    },
  });
  const excludedRes = await (await handleRequest(excludedReq, {}, null, makeOfflineOverrides())).json();
  assert.equal(excludedRes.result.structuredContent.deMinimisExempt, false);
  assert.ok(excludedRes.result.structuredContent.adValoremDutyDest > 0);
  assert.ok(excludedRes.result.structuredContent.vatOrGstDest > 0);
});

test("11. tools/call compare_eu_ioss_3eur compares all 5 EU milestones and EU 3PL savings", async () => {
  resetFxCacheForTests();
  const req = makeJsonRpcRequest({
    jsonrpc: "2.0",
    id: 14,
    method: "tools/call",
    params: {
      name: "compare_eu_ioss_3eur",
      arguments: {
        origin_country: "CN",
        destination_country: "FR",
        item_price: 50,
        shipping_cost: 10,
        currency: "EUR",
        category_id: "cosmetics_skincare",
        distinct_item_lines: 2,
        annual_orders: 2000,
      },
    },
  });
  const res = await handleRequest(req, {}, null, makeOfflineOverrides());
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.result.isError, false);
  const sc = json.result.structuredContent;
  assert.equal(sc.destinationCountry, "FR");
  assert.equal(sc.vatRatePct, 20);
  assert.equal(sc.scenarios.preJul2026Legacy.flatDutyEur, 0);
  assert.equal(sc.scenarios.jul2026FlatDuty3Eur.flatDutyEur, 6);
  assert.equal(sc.scenarios.nov2026DirectParcel.uhfEur, 2);
  assert.equal(sc.scenarios.nov2026Eu3plWarehouse.uhfEur, 0.5);
  // Direct vs EU 3PL saves €1.50 UHF + 20% VAT on €1.50 = €1.80 per parcel
  assert.equal(sc.impactSummary.eu3plSavingsPerParcelEur, 1.8);
  assert.equal(sc.impactSummary.eu3plAnnualSavingsEur, 3600);
  // Consolidating 2 HS lines -> 1 saves €3 + 20% VAT = €3.60 per parcel
  assert.equal(sc.impactSummary.consolidationSavingsPerParcelEur, 3.6);
  assert.match(sc.permalinkUrl, /^https:\/\/dutymeter\.com\/\?.*dest=FR.*utm_source=mcp/);
});

test("12. tools/call lookup_de_minimis_market handles single market, EU bloc, UK alias, and Big-6 overview", async () => {
  const allReq = makeJsonRpcRequest({
    jsonrpc: "2.0",
    id: 15,
    method: "tools/call",
    params: { name: "lookup_de_minimis_market", arguments: {} },
  });
  const allJson = await (await handleRequest(allReq, {}, null, makeOfflineOverrides())).json();
  assert.equal(allJson.result.structuredContent.mode, "ALL_BIG6_MARKETS");
  assert.equal(allJson.result.structuredContent.supportedMarketCount, 32);
  assert.equal(allJson.result.structuredContent.markets.length, 6);
  assert.match(allJson.result.structuredContent.permalinkUrl, /utm_source=mcp/);

  const ukReq = makeJsonRpcRequest({
    jsonrpc: "2.0",
    id: 16,
    method: "tools/call",
    params: { name: "lookup_de_minimis_market", arguments: { destination_country: "UK" } },
  });
  const ukJson = await (await handleRequest(ukReq, {}, null, makeOfflineOverrides())).json();
  assert.equal(ukJson.result.structuredContent.countryCode, "GB");
  assert.equal(ukJson.result.structuredContent.taxDeMinimis.standardVatPct, 20);

  const euReq = makeJsonRpcRequest({
    jsonrpc: "2.0",
    id: 17,
    method: "tools/call",
    params: { name: "lookup_de_minimis_market", arguments: { destination_country: "EU" } },
  });
  const euJson = await (await handleRequest(euReq, {}, null, makeOfflineOverrides())).json();
  assert.equal(euJson.result.structuredContent.euMemberCount, 27);
});

test("13. tools/call solve_ddp_price converges accurately to target net margin", async () => {
  resetFxCacheForTests();
  const req = makeJsonRpcRequest({
    jsonrpc: "2.0",
    id: 18,
    method: "tools/call",
    params: {
      name: "solve_ddp_price",
      arguments: {
        origin_country: "CN",
        destination_country: "US",
        unit_cogs: 18,
        shipping_cost: 7,
        target_margin_pct: 50,
        currency: "USD",
        category_id: "apparel_woven",
        effective_date: "2026-11-15",
      },
    },
  });
  const res = await handleRequest(req, {}, null, makeOfflineOverrides());
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.result.isError, false);
  const sc = json.result.structuredContent;
  assert.equal(sc.converged, true);
  assert.equal(sc.feasible, true);
  assert.ok(sc.recommendedDdpPriceDest > 50);
  assert.ok(Math.abs(sc.achievedMarginPct - 50) < 0.25);
  assert.match(sc.permalinkUrl, /^https:\/\/dutymeter\.com\/\?.*incoterm=DDP.*utm_source=mcp/);
});

test("14. Live FX fetch caches for 12h in Edge Cache and falls back gracefully on upstream outage", async () => {
  resetFxCacheForTests();
  let fetchCalls = 0;
  const mockEdgeStore = new Map();
  const mockCache = {
    async match(req) {
      return mockEdgeStore.get(req.url)?.clone();
    },
    async put(req, res) {
      mockEdgeStore.set(req.url, res.clone());
    },
  };
  const customFx = {
    base: "EUR",
    date: "2026-12-29",
    source: "Mock Live ECB Feed",
    rates: { ...DEFAULT_FX_SNAPSHOT.rates, USD: 1.2 },
  };
  const mockFetch = async () => {
    fetchCalls += 1;
    return new Response(JSON.stringify(customFx), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  // First call hits live mockFetch and populates edge cache
  const makeReq = (id) =>
    makeJsonRpcRequest({
      jsonrpc: "2.0",
      id,
      method: "tools/call",
      params: {
        name: "calculate_landed_cost",
        arguments: {
          origin_country: "CN",
          destination_country: "US",
          item_price: 100,
          currency: "EUR",
          category_id: "toys_games",
        },
      },
    });
  const res1 = await (await handleRequest(makeReq(20), {}, null, { fetchImpl: mockFetch, cache: mockCache, nowMs: 1000 })).json();
  assert.equal(fetchCalls, 1);
  assert.equal(res1.result.structuredContent.fxDate, "2026-12-29");
  assert.equal(res1.result.structuredContent.goodsDest, 120); // 100 EUR * 1.20

  // Reset isolate cache only -> second call should hit edge cache (no second fetch!)
  resetFxCacheForTests();
  const res2 = await (await handleRequest(makeReq(21), {}, null, { fetchImpl: mockFetch, cache: mockCache, nowMs: 5000 })).json();
  assert.equal(fetchCalls, 1);
  assert.equal(res2.result.structuredContent.fxDate, "2026-12-29");

  // Outage with empty cache -> falls back cleanly to bundled snapshot
  resetFxCacheForTests();
  const res3 = await (
    await handleRequest(makeReq(22), {}, null, {
      fetchImpl: async () => new Response("upstream 503", { status: 503 }),
      cache: null,
      nowMs: 10000,
    })
  ).json();
  assert.equal(res3.result.structuredContent.fxDate, DEFAULT_FX_SNAPSHOT.date);
  assert.equal(res3.result.structuredContent.goodsDest, Math.round(100 * DEFAULT_FX_SNAPSHOT.rates.USD * 100) / 100);
});

test("16. UK £135, Canada CUSMA vs non-CUSMA, Australia AUD 1,000, and GET /health", async () => {
  resetFxCacheForTests();
  const ukRes = await (
    await handleRequest(
      makeJsonRpcRequest({
        jsonrpc: "2.0",
        id: 50,
        method: "tools/call",
        params: {
          name: "calculate_landed_cost",
          arguments: { origin_country: "CN", destination_country: "UK", item_price: 100, shipping_cost: 10, currency: "GBP" },
        },
      }),
      {},
      null,
      makeOfflineOverrides()
    )
  ).json();
  assert.equal(ukRes.result.structuredContent.destinationCountry, "GB");
  assert.equal(ukRes.result.structuredContent.adValoremDutyDest, 0);
  assert.equal(ukRes.result.structuredContent.vatOrGstDest, 22); // 20% of £110 CIF

  const caCusmaRes = await (
    await handleRequest(
      makeJsonRpcRequest({
        jsonrpc: "2.0",
        id: 51,
        method: "tools/call",
        params: {
          name: "calculate_landed_cost",
          arguments: { origin_country: "US", destination_country: "CA", item_price: 100, currency: "CAD" },
        },
      }),
      {},
      null,
      makeOfflineOverrides()
    )
  ).json();
  assert.equal(caCusmaRes.result.structuredContent.deMinimisExempt, true);
  assert.equal(caCusmaRes.result.structuredContent.adValoremDutyDest, 0);
  assert.equal(caCusmaRes.result.structuredContent.vatOrGstDest, 5); // > CAD 40 -> 5% GST

  const auRes = await (
    await handleRequest(
      makeJsonRpcRequest({
        jsonrpc: "2.0",
        id: 52,
        method: "tools/call",
        params: {
          name: "calculate_landed_cost",
          arguments: { origin_country: "CN", destination_country: "AU", item_price: 200, shipping_cost: 20, currency: "AUD" },
        },
      }),
      {},
      null,
      makeOfflineOverrides()
    )
  ).json();
  assert.equal(auRes.result.structuredContent.adValoremDutyDest, 0);
  assert.equal(auRes.result.structuredContent.vatOrGstDest, 22); // 10% GST on AUD 220 CIF

  const healthRes = await handleRequest(new Request("https://mcp.dutymeter.com/health"), {}, null, makeOfflineOverrides());
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.status, "ok");
  assert.equal(health.service, "dutymeter-mcp");
});

test("15. JSON-RPC error handling: parse error, unknown method, unknown tool, invalid country, and batch requests", async () => {
  // Parse error
  const badJsonRes = await handleRequest(makeJsonRpcRequest("{not json"), {}, null, makeOfflineOverrides());
  assert.equal(badJsonRes.status, 400);
  assert.equal((await badJsonRes.json()).error.code, -32700);

  // Unknown method
  const badMethodRes = await handleRequest(
    makeJsonRpcRequest({ jsonrpc: "2.0", id: 30, method: "resources/unknown" }),
    {},
    null,
    makeOfflineOverrides()
  );
  assert.equal(badMethodRes.status, 200);
  assert.equal((await badMethodRes.json()).error.code, -32601);

  // Unknown tool
  const badToolRes = await handleRequest(
    makeJsonRpcRequest({ jsonrpc: "2.0", id: 31, method: "tools/call", params: { name: "nope", arguments: {} } }),
    {},
    null,
    makeOfflineOverrides()
  );
  assert.equal((await badToolRes.json()).error.code, -32602);

  // Invalid destination country -> MCP tool-level isError: true
  const badCountryRes = await handleRequest(
    makeJsonRpcRequest({
      jsonrpc: "2.0",
      id: 32,
      method: "tools/call",
      params: {
        name: "calculate_landed_cost",
        arguments: { destination_country: "ZZ", item_price: 50 },
      },
    }),
    {},
    null,
    makeOfflineOverrides()
  );
  const badCountryJson = await badCountryRes.json();
  assert.equal(badCountryJson.result.isError, true);
  assert.match(badCountryJson.result.content[0].text, /Unsupported destination country/);

  // Batch JSON-RPC request
  const batchRes = await handleRequest(
    makeJsonRpcRequest([
      { jsonrpc: "2.0", id: 40, method: "ping" },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 41, method: "tools/list" },
    ]),
    {},
    null,
    makeOfflineOverrides()
  );
  assert.equal(batchRes.status, 200);
  const batchJson = await batchRes.json();
  assert.equal(batchJson.length, 2);
  assert.equal(batchJson[0].id, 40);
  assert.equal(batchJson[1].id, 41);
  assert.equal(batchJson[1].result.tools.length, 4);

  // Verify default export works + catalog completeness
  assert.equal(typeof worker.fetch, "function");
  assert.equal(Object.keys(DESTINATION_COUNTRIES).length, 32);
  assert.equal(Object.keys(PRODUCT_CATEGORIES).length, 14);
});
