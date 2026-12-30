# DutyMeter Remote MCP Server (`https://mcp.dutymeter.com/mcp`)

<!-- mcp-name: io.github.folkkey/dutymeter-mcp-server -->

[![Remote MCP Endpoint](https://img.shields.io/badge/MCP-Streamable%20HTTP-0f766e)](https://mcp.dutymeter.com/mcp)
[![Zero Auth](https://img.shields.io/badge/auth-none%20(free)-brightgreen)](https://mcp.dutymeter.com/)
[![Markets](https://img.shields.io/badge/markets-32%20(US%20%7C%20EU--27%20%7C%20UK%20%7C%20JP%20%7C%20CA%20%7C%20AU)-blue)](https://dutymeter.com/?utm_source=mcp)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Zero-auth, zero-install **Remote Streamable-HTTP Model Context Protocol (MCP) Server** hosted on Cloudflare Workers at **`https://mcp.dutymeter.com/mcp`**.

Connect **ChatGPT**, **Claude**, **Cursor**, **Windsurf**, **VS Code Copilot**, or any AI e-commerce agent directly to [DutyMeter](https://dutymeter.com/?utm_source=mcp)'s deterministic **2026–2028 cross-border landed-cost engine** covering **32 destination markets** (`US`, all **27 EU Member States**, `UK/GB`, `JP`, `CA`, `AU`) and **14 HS product categories**, backed by live 12-hour edge-cached ECB FX rates (`https://dutymeter.com/data/fx-latest.json`).

Every tool response returns verified 2026–2028 numbers **and** a canonical interactive permalink on [`https://dutymeter.com/`](https://dutymeter.com/?utm_source=mcp).

---

## Live Endpoints

| Endpoint | Purpose |
| :--- | :--- |
| **`https://mcp.dutymeter.com/mcp`** | Streamable-HTTP MCP JSON-RPC 2.0 endpoint (`POST`, `GET` info, `OPTIONS` CORS `*`) |
| **`https://mcp.dutymeter.com/.well-known/mcp/server-card.json`** | Machine-readable MCP discovery card |
| **`https://mcp.dutymeter.com/`** | Interactive setup docs & 1-click config copy |
| **`https://dutymeter.com/`** | Full DutyMeter web calculator, 10k-SKU Bulk CSV simulator & Commercial Invoice PDF generator |

---

## 1-Click Client Setup (Zero Install, No API Key)

### Cursor (`.cursor/mcp.json`) & Windsurf

```json
{
  "mcpServers": {
    "dutymeter": {
      "url": "https://mcp.dutymeter.com/mcp"
    }
  }
}
```

### Claude / Streamable-HTTP MCP Clients

```json
{
  "mcpServers": {
    "dutymeter": {
      "type": "streamable-http",
      "url": "https://mcp.dutymeter.com/mcp"
    }
  }
}
```

### Quick Test via `curl`

```bash
# 1. MCP initialize handshake
curl -sS -X POST https://mcp.dutymeter.com/mcp \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"curl","version":"1.0"}}}'

# 2. List tools
curl -sS -X POST https://mcp.dutymeter.com/mcp \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}'

# 3. Calculate CN -> DE (EU €3×2 HS lines + €2 UHF + 19% VAT)
curl -sS -X POST https://mcp.dutymeter.com/mcp \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"calculate_landed_cost","arguments":{"origin_country":"CN","destination_country":"DE","item_price":65,"shipping_cost":14,"currency":"EUR","category_id":"apparel_knit","effective_date":"2026-11-15","distinct_item_lines":2}}}'
```

---

## Exposed MCP Tools

### 1. `calculate_landed_cost`
Deterministic 2026–2028 import duty, VAT/GST/JCT, and customs fee calculator across 32 markets & 14 HS categories:
- **US:** Section 321 repeal timeline (`EO 14256`, `EO 14324`, `CBP IFR`, Jul 1, 2027 Statutory Repeal) + Section 301 defaults + FY2027 MPF (`$2.77` automated informal, `$7.61` postal, `0.3464%` min `$34.58` / max `$670.86` formal entry `> $2,500`).
- **EU (27 Member States):** Jul 1, 2026 `€3.00 × distinct HS6 lines` flat customs duty (`<= €150`), Nov 1, 2026 proposed `€2.00` direct / `€0.50` EU 3PL Union Handling Fee (UHF), Jul 1, 2028 EU Customs Data Hub full TARIC MFN ad valorem, and exact member-state VAT (standard, reduced food, reduced book).
- **Japan:** `¥10,000` threshold, `60%` personal-use retail valuation (`<= ¥16,666`) vs `100%` B2C CIF, mandatory exclusions (`HS 61` knitwear, `HS 4202` leather bags, `HS 64` footwear), and statutory 2-step JCT truncation (`7.8%` National + `22/78` Local).
- **UK (`£135`), Canada (`CUSMA CAD 40/150` vs `CAD 20`), Australia (`AUD 1,000` + `10%` GST).**

### 2. `compare_eu_ioss_3eur`
Side-by-side 5-milestone EU IOSS reform simulator (**Pre-Jul 2026 Legacy** vs **Jul 2026 `€3`/line** vs **Nov 2026 Direct `€2` UHF** vs **Nov 2026 EU 3PL `€0.50` UHF** vs **Jul 2028 Customs Data Hub**) with per-parcel and annualized EU 3PL & HS-line consolidation savings.

### 3. `lookup_de_minimis_market`
Instant 2026–2028 de minimis threshold, customs valuation basis (`FOB` / `CIF` / `JP 60%`), VAT/GST/JCT rates, MPF/UHF surcharges, and reform dates for any of the 32 markets (or omit `destination_country` for the Big-6 global summary).

### 4. `solve_ddp_price`
Inverse fixed-point DDP retail pricing solver: given `unit_cogs`, `shipping_cost`, and `target_margin_pct`, solves for the exact DDP retail price in destination currency that preserves your target margin after paying all 2026–2028 import duties, fees, and VAT/GST.

---

## Self-Hosting & Verification

Zero external dependencies — runs on Cloudflare Workers Free Tier or standard Node.js 20+:

```bash
node --test test/worker.test.mjs
npx wrangler deploy
```

## Companion DutyMeter Tools

- **[DutyMeter Interactive Calculator](https://dutymeter.com/?utm_source=mcp)** — Interactive 32-market 2026–2028 landed cost & timeline simulator
- **[10k-SKU Bulk CSV Margin Simulator](https://dutymeter.com/bulk-csv/?utm_source=mcp)** — 100% client-side browser RAM CSV audit (0 server uploads)
- **[Commercial Invoice PDF Generator](https://dutymeter.com/commercial-invoice-generator/?utm_source=mcp)** — CBP / EU IOSS compliant PDF commercial invoices

## Disclaimer

Figures produced by this server are **reference estimates for 2026–2028 cross-border tariff planning** based on published statutory rules and ECB reference FX rates. They do not constitute legal, customs brokerage, or tax advice. Verify final HS classifications and binding rulings with a licensed customs broker.

## License

MIT © DutyMeter — [https://dutymeter.com/](https://dutymeter.com/)

## Glama MCP Directory & Online Inspector

[![folkkey/dutymeter-mcp-server MCP server](https://glama.ai/mcp/servers/folkkey/dutymeter-mcp-server/badges/score.svg)](https://glama.ai/mcp/servers/folkkey/dutymeter-mcp-server)

[![Glama MCP Server](https://glama.ai/mcp/connectors/io.github.folkkey/dutymeter-mcp/badge.svg)](https://glama.ai/mcp/connectors/io.github.folkkey/dutymeter-mcp)

Browse tools, inspect the server score, and test DutyMeter online via [Glama MCP Inspector](https://glama.ai/mcp/connectors/io.github.folkkey/dutymeter-mcp).
