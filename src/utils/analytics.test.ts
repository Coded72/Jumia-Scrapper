import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BENCHMARK_PRODUCTS,
  BENCHMARK_SEARCH_TERMS,
  JUMIA_CATEGORY_GROUPS,
  JUMIA_CATEGORY_PRESETS,
} from '../data/benchmarkMarketData';
import {
  computePageClickStats,
  formatNaira,
  sanitizeCsvCell,
  serializeProductsToCsv,
  simulateVendorMargin,
  summarizeCategories,
  summarizePricingStrategies,
} from './analytics';
import { validateJumiaUrl } from './urlValidator';

test('validateJumiaUrl allows jumia.com.ng HTTPS and blocks SSRF/disallowed paths', () => {
  assert.equal(validateJumiaUrl('https://www.jumia.com.ng/phones-tablets/').valid, true);
  assert.equal(validateJumiaUrl('jumia.com.ng/electronics/').valid, true);
  assert.equal(validateJumiaUrl('http://127.0.0.1:3000/').valid, false);
  assert.equal(validateJumiaUrl('https://169.254.169.254/latest/meta-data').valid, false);
  assert.equal(validateJumiaUrl('https://evil.example.com/jumia.com.ng').valid, false);
  assert.equal(validateJumiaUrl('https://www.jumia.com.ng/mobapi/v1/test').valid, false);
});

test('summarizeCategories aggregates revenue, sales, and search volume', () => {
  const cats = summarizeCategories(BENCHMARK_PRODUCTS, BENCHMARK_SEARCH_TERMS);
  assert.ok(cats.length >= 5);
  assert.ok(cats[0].totalEstimatedSales >= cats[1].totalEstimatedSales);
  const phones = cats.find((c) => c.category === 'Phones & Tablets');
  assert.ok(phones);
  assert.ok(phones.searchVolume > 100000);
});

test('computePageClickStats produces 5 pages summing to 100% click share', () => {
  const pages = computePageClickStats(BENCHMARK_PRODUCTS);
  assert.equal(pages.length, 5);
  const totalShare = pages.reduce((sum, p) => sum + p.estimatedClickSharePct, 0);
  assert.equal(Number(totalShare.toFixed(1)), 100);
  assert.ok(pages[0].estimatedClickSharePct > pages[1].estimatedClickSharePct);
});

test('summarizePricingStrategies accounts for all products', () => {
  const strategies = summarizePricingStrategies(BENCHMARK_PRODUCTS);
  const totalCount = strategies.reduce((sum, s) => sum + s.productCount, 0);
  assert.equal(totalCount, BENCHMARK_PRODUCTS.length);
});

test('simulateVendorMargin calculates Naira net profit and positioning', () => {
  const sim = simulateVendorMargin({
    targetPriceNgn: 15500,
    unitCostNgn: 10500,
    commissionPct: 10,
    fulfillmentFeeNgn: 1000,
    marketMedianPriceNgn: 16990,
  });
  assert.equal(sim.commissionNgn, 1550);
  assert.equal(sim.netProfitNgn, 2450);
  assert.equal(sim.positioningLabel, 'Aggressive Undercut');
});

test('CSV export neutralizes formula injection payloads', () => {
  assert.equal(sanitizeCsvCell('=cmd|"/C calc"!A0'), "'=cmd|\"/C calc\"!A0".includes('"') ? `"'=cmd|""/C calc""!A0"` : `'=cmd`);
  const csv = serializeProductsToCsv(BENCHMARK_PRODUCTS.slice(0, 2));
  assert.ok(csv.startsWith('SKU,Product Name,Brand'));
  assert.equal(formatNaira(16990), '₦16,990');
});

test('JUMIA_CATEGORY_PRESETS covers full Jumia NG catalog with unique slugs and valid URLs', () => {
  assert.ok(JUMIA_CATEGORY_PRESETS.length >= 20);
  const slugs = new Set(JUMIA_CATEGORY_PRESETS.map((c) => c.slug));
  assert.equal(slugs.size, JUMIA_CATEGORY_PRESETS.length);
  for (const group of JUMIA_CATEGORY_GROUPS) {
    assert.ok(JUMIA_CATEGORY_PRESETS.some((c) => c.group === group));
  }
  for (const preset of JUMIA_CATEGORY_PRESETS) {
    const check = validateJumiaUrl(preset.url);
    assert.equal(check.valid, true, `Invalid category URL for ${preset.label}`);
  }
});
