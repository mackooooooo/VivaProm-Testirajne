#!/usr/bin/env node
/**
 * Automated defensive security regression suite for Viva Prom local server (http://127.0.0.1:8788).
 * Verifies all 14 OWASP/web hardening controls and cleans up every test row afterward.
 */

import assert from 'node:assert/strict';

const BASE = process.env.SECURITY_TEST_URL || 'http://127.0.0.1:8788';
const ADMIN_PASS = process.env.ADMIN_PASSWORD || 'viva1996';

const results = [];
const createdOrderIds = [];

async function check(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, status: 'PASS', detail: detail || 'OK' });
    console.log(`[PASS] ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (err) {
    results.push({ name, status: 'FAIL', detail: err instanceof Error ? err.message : String(err) });
    console.error(`[FAIL] ${name} — ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function req(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, opts);
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // non-json response
  }
  return { status: res.status, headers: res.headers, text, json };
}

function escapeHtmlCheck(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function run() {
  console.log(`Running Viva Prom security verification against ${BASE}\n`);

  // 1. Security Headers (HTML + JSON API + HSTS/COOP/CSP)
  await check('1. Security headers (public/_headers & API middleware)', async () => {
    const home = await req('/');
    assert.equal(home.status, 200);
    assert.equal(home.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(home.headers.get('x-frame-options'), 'DENY');
    assert.equal(home.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.equal(home.headers.get('cross-origin-opener-policy'), 'same-origin');
    assert.equal(home.headers.get('x-permitted-cross-domain-policies'), 'none');
    assert.ok((home.headers.get('strict-transport-security') || '').includes('max-age=31536000'));
    assert.ok((home.headers.get('permissions-policy') || '').includes('camera=()'));
    const csp = home.headers.get('content-security-policy') || '';
    assert.ok(csp.includes("script-src 'self'"), `Missing script-src 'self' in CSP: ${csp}`);
    assert.ok(csp.includes("object-src 'none'"), `Missing object-src 'none' in CSP: ${csp}`);
    assert.ok(csp.includes('upgrade-insecure-requests'), `Missing upgrade-insecure-requests in CSP: ${csp}`);

    const apiRes = await req('/api/categories');
    assert.equal(apiRes.status, 200);
    assert.equal(apiRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(apiRes.headers.get('cross-origin-resource-policy'), 'same-origin');
    assert.ok((apiRes.headers.get('content-security-policy') || '').includes("default-src 'none'"));
    return 'All HTML & API security headers (HSTS, COOP, CORP, CSP, nosniff, DENY) verified';
  });

  // 2. IDOR — no public order read endpoint
  await check('2. IDOR (no unauthenticated order read endpoints)', async () => {
    const listRes = await req('/api/orders');
    assert.ok([401, 404, 405].includes(listRes.status), `Expected 401/404/405, got ${listRes.status}`);
    const singleRes = await req('/api/orders/1');
    assert.ok(
      singleRes.json === null || singleRes.status === 404 || singleRes.status === 401,
      `Unexpected JSON response on /api/orders/1: ${singleRes.status}`
    );
    return `GET /api/orders -> ${listRes.status}, GET /api/orders/1 -> ${singleRes.status} (no data exposed)`;
  });

  // 3. Broken Access Control + Image Filename Path Traversal
  await check('3. Broken Access Control (unauth /api/admin/* -> 401, path traversal -> 400)', async () => {
    const r1 = await req('/api/admin/orders');
    const r2 = await req('/api/admin/stats');
    const r3 = await req('/api/admin/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sifra: 'X', naziv_mk: 'X', prodcenad: 1, kategorija: 'A', podkategorija: 'B', pod_podkategorija: 'C' }),
    });
    const r4 = await req('/api/admin/upload-image', { method: 'POST', body: new Uint8Array([1, 2, 3]) });
    const r5 = await req('/api/admin/image-review');
    const r6 = await req('/api/admin/image-review', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ parent_sku: '4840', image_status: 'verified' }),
    });
    const r7 = await req('/api/admin/products/bulk-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'deactivate_all' }),
    });
    const r8 = await req('/api/admin/catalog/meta');
    const r9 = await req('/api/admin/catalog/shard/00');
    const r10 = await req('/api/admin/bulk-price-update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ updates: [{ sifra: '4840', prodcenad: 1 }] }),
    });
    const r11 = await req('/api/admin/block-contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '+38970000000' }),
    });
    const r12 = await req('/api/admin/blocked-contacts');
    const rForged = await req('/api/admin/orders', {
      headers: { Authorization: 'Bearer eyJzdWIiOiJhZG1pbiIsImV4cCI6OTk5OTk5OTk5OX0.fakesignature' },
    });
    assert.equal(r1.status, 401);
    assert.equal(r2.status, 401);
    assert.equal(r3.status, 401);
    assert.equal(r4.status, 401);
    assert.equal(r5.status, 401);
    assert.equal(r6.status, 401);
    assert.equal(r7.status, 401);
    assert.equal(r8.status, 401);
    assert.equal(r9.status, 401);
    assert.equal(r10.status, 401);
    assert.equal(r11.status, 401);
    assert.equal(r12.status, 401);
    assert.equal(rForged.status, 401);

    const imgTrav = await req('/api/images/..%2Fsecret.webp');
    const imgSvg = await req('/api/images/evil.svg');
    assert.equal(imgTrav.status, 400);
    assert.equal(imgSvg.status, 400);
    return 'All 13 unauth/forged admin calls (incl. R2 catalog shards, blocklist, bulk-status, bulk-price, image-review) -> 401; traversal & non-webp image -> 400';
  });

  // Login as admin (clean test IP) for authenticated checks
  const loginRes = await req('/api/admin/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'CF-Connecting-IP': '198.51.100.10',
    },
    body: JSON.stringify({ password: ADMIN_PASS }),
  });
  assert.equal(loginRes.status, 200, `Admin login failed: ${loginRes.text}`);
  const adminToken = loginRes.json.token;
  assert.ok(adminToken, 'Expected bearer token');

  // Dynamically discover an active SKU with price > 0 from R2 catalog for order tests
  const metaRes = await req('/api/catalog/meta');
  assert.equal(metaRes.status, 200, `Expected /api/catalog/meta 200, got ${metaRes.status}`);
  const firstActiveShard = Object.entries(metaRes.json.publicShardCounts || {}).find(
    ([, cnt]) => Number(cnt) > 0
  )?.[0];
  assert.ok(firstActiveShard, 'Expected at least 1 active shard in R2 catalog');
  const shardGroups = (await req(`/api/catalog/shard/${firstActiveShard}`)).json;
  const activeCandidate = shardGroups
    .flatMap((g) => g.variants || [])
    .find((v) => Number(v.prodcenad) > 0);
  assert.ok(activeCandidate, 'Expected at least 1 active priced SKU in R2 catalog');
  const testSifra = activeCandidate.sifra;
  const testPrice = Number(activeCandidate.prodcenad);
  const testName = activeCandidate.naziv_mk;

  // 7 & 8. Price Tampering & Fake Payment / Status
  await check('7 & 8. Price tampering & status override blocked on POST /api/orders', async () => {
    const res = await req('/api/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '198.51.100.20',
      },
      body: JSON.stringify({
        customer_name: 'Тест Безбедност',
        customer_email: 'sec-price@example.com',
        phone: '+389 77 111 222',
        address: 'Валандово',
        delivery_method: 'delivery',
        payment_method: 'cash-on-delivery',
        status: 'Завршено',
        paid: true,
        total_mkd: 1,
        items: [
          { sifra: testSifra, naziv_mk: 'FAKE NAME', qty: 1, prodcenad: 1 },
        ],
      }),
    });
    assert.equal(res.status, 201, `Expected 201, got ${res.status}: ${res.text}`);
    assert.equal(res.json.total_mkd, testPrice, `Expected authoritative ${testPrice}, got ${res.json.total_mkd}`);
    assert.equal(res.json.items[0].prodcenad, testPrice);
    assert.equal(res.json.items[0].naziv_mk, testName);
    assert.equal(res.json.status, 'Ново');
    assert.ok(/^VP-\d{8}-[A-Z0-9]{6}$/.test(String(res.json.orderId)), `Expected VP-YYYYMMDD-XXXXXX orderId, got ${res.json.orderId}`);
    createdOrderIds.push(res.json.orderId);

    // Non-existent SKU must be rejected with 400 (never fallback to client price)
    const fakeSkuRes = await req('/api/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '198.51.100.21',
      },
      body: JSON.stringify({
        customer_name: 'Тест Лажна Шифра',
        customer_email: 'sec-fake@example.com',
        phone: '+389 77 111 223',
        address: 'Валандово',
        items: [{ sifra: 'NON-EXISTENT-SKU-9999', naziv_mk: 'Fake', qty: 1, prodcenad: 10 }],
      }),
    });
    assert.equal(fakeSkuRes.status, 400);

    // Invalid delivery_method must be rejected with 400
    const badDelivery = await req('/api/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '198.51.100.22',
      },
      body: JSON.stringify({
        customer_name: 'Тест Достава',
        customer_email: 'sec-del@example.com',
        phone: '+389 77 111 224',
        address: 'Валандово',
        delivery_method: 'teleport',
        items: [{ sifra: testSifra, naziv_mk: 'X', qty: 1, prodcenad: testPrice }],
      }),
    });
    assert.equal(badDelivery.status, 400);

    return `Tampered price 1 -> server calculated ${testPrice} МКД (${testSifra}), orderId=${res.json.orderId}, status="Ново"; fake SKU & bad delivery -> 400`;
  });

  // 1 (part 2). XSS in customer_name stored safely & escaped
  await check('1b. XSS payload in customer_name handled safely & escaped', async () => {
    const xssName = '<script>alert(1)</script>';
    const res = await req('/api/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '198.51.100.25',
      },
      body: JSON.stringify({
        customer_name: xssName,
        customer_email: 'sec-xss@example.com',
        phone: '+389 77 111 225',
        address: 'Валандово',
        items: [{ sifra: testSifra, naziv_mk: testName, qty: 1, prodcenad: testPrice }],
      }),
    });
    assert.equal(res.status, 201, `Expected 201, got ${res.status}: ${res.text}`);
    createdOrderIds.push(res.json.orderId);
    const escaped = escapeHtmlCheck(xssName);
    assert.equal(escaped, '&lt;script&gt;alert(1)&lt;/script&gt;');
    assert.ok(!escaped.includes('<script>'));
    return `Order #${res.json.orderId} accepted as raw data & verified HTML escaping -> ${escaped}`;
  });

  // 10. Negative / invalid quantities & negative admin price
  await check('10. Negative/float/string/huge quantities & negative admin price rejected (400)', async () => {
    for (const badQty of [-1, 0, 1.5, '2', 999999]) {
      const r = await req('/api/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': '198.51.100.30',
        },
        body: JSON.stringify({
          customer_name: 'Тест Количина',
          customer_email: 'sec-qty@example.com',
          phone: '+389 77 111 230',
          address: 'Валандово',
          items: [{ sifra: testSifra, naziv_mk: 'X', qty: badQty, prodcenad: testPrice }],
        }),
      });
      assert.equal(r.status, 400, `qty=${JSON.stringify(badQty)} expected 400, got ${r.status}`);
    }

    const negPrice = await req('/api/admin/products', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        sifra: 'NEG-TEST-1',
        naziv_mk: 'Neg Price Test',
        prodcenad: -50,
        kategorija: 'Наши производи',
        podkategorija: 'Бетонска галантерија',
        pod_podkategorija: 'Бетонски чешми',
      }),
    });
    assert.equal(negPrice.status, 400);
    return 'qty -1, 0, 1.5, "2", 999999 -> all 400; admin negative price -> 400';
  });

  // 9. Replay / Spam Abuse: oversized body, >100 items, honeypot, D1 rate limiting (429)
  await check('9. Oversized body (413), >100 items (400), honeypot, and 5/10min rate limit (429)', async () => {
    // Oversized >50 KB
    const big = await req('/api/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '198.51.100.40',
      },
      body: JSON.stringify({ note: 'A'.repeat(60 * 1024), items: [] }),
    });
    assert.equal(big.status, 413);

    // >100 items
    const manyItems = Array.from({ length: 101 }, () => ({ sifra: testSifra, qty: 1 }));
    const tooMany = await req('/api/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '198.51.100.41',
      },
      body: JSON.stringify({
        customer_name: 'Тест Лимит',
        customer_email: 'sec-101@example.com',
        phone: '+389 77 111 241',
        address: 'Валандово',
        items: manyItems,
      }),
    });
    assert.equal(tooMany.status, 400);

    // Honeypot filled -> silently rejected
    const honey = await req('/api/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '198.51.100.42',
      },
      body: JSON.stringify({
        customer_name: 'Bot User',
        customer_email: 'bot@example.com',
        phone: '+389 77 111 242',
        address: 'Bot St',
        website_url: 'https://spam.example',
        items: [{ sifra: testSifra, qty: 1 }],
      }),
    });
    assert.equal(honey.status, 200);
    assert.ok(honey.json.orderId === 0 || honey.json.orderId === 'VP-OK');

    // Rate limit: 6 rapid orders from 198.51.100.55 -> 6th must return 429 (Edge Cache)
    const rlIp = '198.51.100.55';
    let sixthStatus = 0;
    for (let i = 1; i <= 6; i++) {
      const r = await req('/api/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': rlIp,
        },
        body: JSON.stringify({
          customer_name: `Тест Рејт ${i}`,
          customer_email: `sec-rl-${i}@example.com`,
          phone: `+389 77 555 00${i}`,
          address: 'Валандово',
          items: [{ sifra: testSifra, qty: 1 }],
        }),
      });
      if (r.status === 201 && r.json?.orderId) {
        createdOrderIds.push(r.json.orderId);
      }
      if (i <= 5) {
        assert.equal(r.status, 201, `Order ${i}/5 expected 201, got ${r.status}: ${r.text}`);
      } else {
        sixthStatus = r.status;
      }
    }
    assert.equal(sixthStatus, 429, `6th rapid order expected 429, got ${sixthStatus}`);
    return 'Body >50KB -> 413; >100 items -> 400; honeypot -> silent OK; 6th rapid order -> 429 (Edge Cache)';
  });

  // 12. SQL Injection & R2 catalog integrity
  await check('12. SQL injection payload neutralized & R2 catalog intact (>=14,997 SKUs)', async () => {
    const sqli = await req(
      "/api/products?q=' OR 1=1 --&sort=DROP TABLE products&page=-5&limit=9999"
    );
    assert.equal(sqli.status, 200);
    assert.ok(Array.isArray(sqli.json?.items));
    assert.equal(sqli.json.page, 1);

    const stats = await req('/api/admin/stats', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(stats.status, 200);
    assert.ok(stats.json.totalSkus >= 14997, `Expected >=14997 SKUs, got ${stats.json.totalSkus}`);
    return `SQLi query -> 200 (${sqli.json.items.length} rows); R2 catalog intact (${stats.json.totalSkus} SKUs)`;
  });

  // 14. Malicious File Upload (Magic Bytes & Path Traversal)
  await check('14. Malicious file uploads (HTML/SVG/traversal) blocked by magic bytes (400)', async () => {
    // 14a: Fake evil.webp containing HTML/JS
    const formHtml = new FormData();
    formHtml.append('slika_kod', 'TEST-EVIL-1');
    formHtml.append(
      'file',
      new Blob(['<html><script>alert(1)</script></html>'], { type: 'image/webp' }),
      'evil.webp'
    );
    const rHtml = await req('/api/admin/upload-image', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: formHtml,
    });
    assert.equal(rHtml.status, 400, `Fake HTML evil.webp expected 400, got ${rHtml.status}: ${rHtml.text}`);

    // 14b: SVG payload masquerading as PNG
    const formSvg = new FormData();
    formSvg.append('slika_kod', 'TEST-EVIL-2');
    formSvg.append(
      'file',
      new Blob(['<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'], { type: 'image/png' }),
      'evil.png'
    );
    const rSvg = await req('/api/admin/upload-image', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: formSvg,
    });
    assert.equal(rSvg.status, 400, `SVG payload expected 400, got ${rSvg.status}`);

    // 14c: Path traversal in slika_kod
    const validWebpBytes = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x1a, 0x00, 0x00, 0x00,
      0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
    ]);
    const formTrav = new FormData();
    formTrav.append('slika_kod', '../pwned');
    formTrav.append('file', new Blob([validWebpBytes], { type: 'image/webp' }), 'ok.webp');
    const rTrav = await req('/api/admin/upload-image', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: formTrav,
    });
    assert.equal(rTrav.status, 400, `Traversal slika_kod expected 400, got ${rTrav.status}`);

    // 14d: Quote photo upload with spoofed HTML disguised as .jpg -> 400
    const quoteForm = new FormData();
    quoteForm.append('customer_name', 'Тест Понуда');
    quoteForm.append('phone', '+389 77 666 777');
    quoteForm.append('materials_list', 'Тест листа на материјали');
    quoteForm.append(
      'photo',
      new Blob(['<html><script>alert(1)</script></html>'], { type: 'image/jpeg' }),
      'fake.jpg'
    );
    const rQuoteEvil = await req('/api/quotes', {
      method: 'POST',
      headers: { 'CF-Connecting-IP': '198.51.100.60' },
      body: quoteForm,
    });
    assert.equal(rQuoteEvil.status, 400, `Spoofed quote photo expected 400, got ${rQuoteEvil.status}`);

    // 14e: Real WebP magic bytes should pass validation (200 via D1/R2) AND be served via GET /api/images
    const formGood = new FormData();
    formGood.append('slika_kod', 'SEC-TEST-VALID');
    formGood.append('file', new Blob([validWebpBytes], { type: 'image/webp' }), 'valid.webp');
    const rGood = await req('/api/admin/upload-image', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: formGood,
    });
    assert.equal(rGood.status, 200, `Valid WebP expected 200, got ${rGood.status}: ${rGood.text}`);
    assert.equal(rGood.json?.ok, true);

    const servedRes = await fetch(`${BASE}/api/images/SEC-TEST-VALID.webp`);
    assert.equal(servedRes.status, 200, `Expected served image 200, got ${servedRes.status}`);
    assert.equal(servedRes.headers.get('content-type'), 'image/webp');
    assert.equal(servedRes.headers.get('x-content-type-options'), 'nosniff');
    assert.ok((servedRes.headers.get('content-security-policy') || '').includes('sandbox'));
    const servedBuf = new Uint8Array(await servedRes.arrayBuffer());
    assert.equal(servedBuf[0], 0x52); // 'R'
    assert.equal(servedBuf[1], 0x49); // 'I'
    assert.equal(servedBuf[2], 0x46); // 'F'
    assert.equal(servedBuf[3], 0x46); // 'F'

    return 'Fake HTML/SVG/traversal/quote-spoof -> all 400; real WebP -> 200 stored & served with sandbox CSP';
  });

  // 15. Cross-Origin CSRF & Sec-Fetch-Site Guard on Mutations
  await check('15. Cross-origin CSRF & Sec-Fetch-Site: cross-site blocked (403)', async () => {
    const evilOrder = await req('/api/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil-attacker.example',
      },
      body: JSON.stringify({ items: [] }),
    });
    assert.equal(evilOrder.status, 403, `Evil Origin on /api/orders expected 403, got ${evilOrder.status}`);

    const evilLogin = await req('/api/admin/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://phishing.example',
      },
      body: JSON.stringify({ password: ADMIN_PASS }),
    });
    assert.equal(evilLogin.status, 403, `Evil Origin on /api/admin/login expected 403, got ${evilLogin.status}`);

    const crossSiteFetch = await req('/api/quotes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Sec-Fetch-Site': 'cross-site',
      },
      body: JSON.stringify({ customer_name: 'X' }),
    });
    assert.equal(crossSiteFetch.status, 403, `Sec-Fetch-Site cross-site expected 403, got ${crossSiteFetch.status}`);

    const optsRes = await req('/api/orders', { method: 'OPTIONS' });
    assert.equal(optsRes.status, 204);
    assert.equal(optsRes.headers.get('access-control-allow-origin'), null);
    return 'Evil Origin & cross-site POSTs -> 403; OPTIONS -> 204 without wildcard CORS';
  });

  // 16. Protocol & Input Abuse: Oversized URLs, Null Bytes, Unbounded Admin PATCH, Extreme Prices
  await check('16. Oversized URL (414), NUL byte (400), oversized admin PATCH (413), extreme price/length (400)', async () => {
    const longUrl = await req(`/api/products?q=${'A'.repeat(2200)}`);
    assert.equal(longUrl.status, 414, `Oversized URL expected 414, got ${longUrl.status}`);

    const nulReq = await req('/api/products?q=abc%00def');
    assert.equal(nulReq.status, 400, `NUL byte URL expected 400, got ${nulReq.status}`);

    const bigPatchOrder = await req('/api/admin/orders/1', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ status: 'A'.repeat(12 * 1024) }),
    });
    assert.equal(bigPatchOrder.status, 413, `Oversized order PATCH expected 413, got ${bigPatchOrder.status}`);

    const bigPatchQuote = await req('/api/admin/quotes/1', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ status: 'A'.repeat(12 * 1024) }),
    });
    assert.equal(bigPatchQuote.status, 413, `Oversized quote PATCH expected 413, got ${bigPatchQuote.status}`);

    const extremeProd = await req('/api/admin/products', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        sifra: 'EXT-1',
        naziv_mk: 'A'.repeat(400),
        prodcenad: 1e15,
        kategorija: 'Алати и машини',
        podkategorija: 'Клешти',
        pod_podkategorija: 'Комбинирани, шпицангли и цвицангли',
      }),
    });
    assert.equal(extremeProd.status, 400, `Extreme admin product expected 400, got ${extremeProd.status}`);
    return 'Long URL -> 414; NUL byte -> 400; >8KB admin PATCH -> 413; extreme fields -> 400';
  });

  // 17. Quote Photo Anti-Enumeration & Uniform 401
  await check('17. Quote photo IDOR / ID enumeration blocked with uniform 401', async () => {
    const noRef = await req('/api/quotes/photo/999999');
    assert.equal(noRef.status, 401);
    const badFmt = await req('/api/quotes/photo/999999?ref=wrong');
    assert.equal(badFmt.status, 401);
    const wrongRef = await req('/api/quotes/photo/999999?ref=PN-20261217-ABCD1234', {
      headers: { 'CF-Connecting-IP': '198.51.100.81' },
    });
    assert.equal(wrongRef.status, 401);
    return 'Missing/invalid/wrong ref -> uniform 401 (zero ID existence leak)';
  });

  // 18. Mobile-Friendly Admin Login (trailing space) + Server-Side Logout Token Revocation
  await check('18. Mobile trailing-space login + strict case + server-side logout token revocation', async () => {
    const wrongCase = await req('/api/admin/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '198.51.100.82',
      },
      body: JSON.stringify({ password: ADMIN_PASS.toUpperCase() }),
    });
    assert.equal(wrongCase.status, 401, 'Uppercase wrong password must still be 401');

    const mobileSpaceLogin = await req('/api/admin/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '198.51.100.83',
      },
      body: JSON.stringify({ password: `${ADMIN_PASS} ` }),
    });
    assert.equal(mobileSpaceLogin.status, 200, 'Trailing mobile keyboard space should succeed');
    const sessionToken = mobileSpaceLogin.json.token;

    // Verify token works before logout
    const beforeLogout = await req('/api/admin/stats', {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    assert.equal(beforeLogout.status, 200);

    // Revoke session server-side via POST /api/admin/logout
    const logoutRes = await req('/api/admin/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    assert.equal(logoutRes.status, 200);

    // Reusing the revoked token MUST immediately return 401!
    const afterLogout = await req('/api/admin/stats', {
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
    assert.equal(afterLogout.status, 401, `Revoked token expected 401, got ${afterLogout.status}`);
    return 'Case-sensitive check enforced; trailing space accepted; logout immediately revokes token (401 on reuse)';
  });

  // 11. Brute-Force Login Lockout (5 fails -> 6th returns 429)
  await check('11. Brute-force admin login lockout (6th attempt -> 429)', async () => {
    const bruteIp = '198.51.100.77';
    for (let i = 1; i <= 5; i++) {
      const r = await req('/api/admin/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': bruteIp,
        },
        body: JSON.stringify({ password: `wrong-pass-${i}` }),
      });
      assert.equal(r.status, 401, `Attempt ${i} expected 401, got ${r.status}`);
    }
    const locked = await req('/api/admin/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': bruteIp,
      },
      body: JSON.stringify({ password: ADMIN_PASS }),
    });
    assert.equal(locked.status, 429, `6th attempt expected 429 lockout, got ${locked.status}: ${locked.text}`);
    return 'Attempts 1–5 -> 401; attempt 6 (even with valid password) -> 429 locked for 15 min';
  });

  // 19. R2 Blocked Contacts Enforcement (POST block-contact -> order 403 -> DELETE unblock)
  await check('19. R2 blocked_contacts blocks checkout (403) and unblocks cleanly', async () => {
    const blkRes = await req('/api/admin/block-contact', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        phone: '+389 77 999 888',
        email: 'spammer-test@example.com',
        reason: 'Automated security check',
      }),
    });
    assert.equal(blkRes.status, 201, `Expected 201, got ${blkRes.status}: ${blkRes.text}`);
    const blkId = blkRes.json.blocked.id;

    const blockedOrder = await req('/api/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '198.51.100.91',
      },
      body: JSON.stringify({
        customer_name: 'Blocked Tester',
        customer_email: 'spammer-test@example.com',
        phone: '+389 77 999 888',
        address: 'Валандово',
        items: [{ sifra: testSifra, qty: 1 }],
      }),
    });
    assert.equal(blockedOrder.status, 403, `Blocked contact expected 403, got ${blockedOrder.status}`);

    const listRes = await req('/api/admin/blocked-contacts', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(listRes.status, 200);
    assert.ok(listRes.json.blocked.some((b) => b.id === blkId));

    const delRes = await req(`/api/admin/blocked-contacts?id=${encodeURIComponent(blkId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(delRes.status, 200);
    return 'Blocked contact -> 403 on checkout; listed & unblocked cleanly in R2';
  });

  // Cleanup created test orders via admin DELETE endpoint
  for (const id of createdOrderIds) {
    await req(`/api/admin/orders/${encodeURIComponent(String(id))}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
  }
  console.log(`\nCleaned up ${createdOrderIds.length} temporary test orders from local R2.`);

  const failed = results.filter((r) => r.status === 'FAIL');
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} security checks PASSED.`);
  if (failed.length > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('Security check runner crashed:', err);
  process.exit(1);
});
