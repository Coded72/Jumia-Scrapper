import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BENCHMARK_PRODUCTS,
  BENCHMARK_SEARCH_TERMS,
  JUMIA_CATEGORY_PRESETS,
} from '../data/benchmarkMarketData';
import {
  clampSyncIntervalMinutes,
  getSyncBatch,
  mergeAndPruneProducts,
  refreshSearchTermsFromProducts,
} from './liveFeedHelpers';

test('clampSyncIntervalMinutes enforces safe bounds [5, 120]', () => {
  assert.equal(clampSyncIntervalMinutes(1), 5);
  assert.equal(clampSyncIntervalMinutes(500), 120);
  assert.equal(clampSyncIntervalMinutes('invalid'), 15);
  assert.equal(clampSyncIntervalMinutes(20), 20);
});

test('getSyncBatch rotates across all Jumia Nigeria categories cleanly', () => {
  const b0 = getSyncBatch(JUMIA_CATEGORY_PRESETS, 0, 8);
  const b1 = getSyncBatch(JUMIA_CATEGORY_PRESETS, 1, 8);
  const b2 = getSyncBatch(JUMIA_CATEGORY_PRESETS, 2, 8);
  const b3 = getSyncBatch(JUMIA_CATEGORY_PRESETS, 3, 8);

  assert.equal(b0.length, 8);
  assert.equal(b1.length, 8);
  assert.equal(b2.length, 8);
  assert.equal(b3[0].slug, b0[0].slug);

  const combinedSlugs = new Set([...b0, ...b1, ...b2].map((p) => p.slug));
  assert.equal(combinedSlugs.size, JUMIA_CATEGORY_PRESETS.length);
});

test('mergeAndPruneProducts drops expired live items and updates existing SKUs', () => {
  const now = Date.parse('2026-11-28T12:00:00.000Z');
  const freshItem = {
    ...BENCHMARK_PRODUCTS[0],
    sku: 'LIVE-1',
    priceNgn: 15000,
    source: 'live-scrape' as const,
    scrapedAt: '2026-11-28T11:30:00.000Z',
  };
  const expiredItem = {
    ...BENCHMARK_PRODUCTS[1],
    sku: 'LIVE-OLD',
    source: 'live-scrape' as const,
    scrapedAt: '2026-11-26T01:00:00.000Z',
  };
  const updatedFresh = { ...freshItem, priceNgn: 14200 };

  const merged = mergeAndPruneProducts([freshItem, expiredItem, BENCHMARK_PRODUCTS[2]], [updatedFresh], {
    replaceBenchmarks: true,
    maxAgeMs: 24 * 60 * 60 * 1000,
    nowMs: now,
  });

  assert.equal(merged.length, 1);
  assert.equal(merged[0].sku, 'LIVE-1');
  assert.equal(merged[0].priceNgn, 14200);
});

test('refreshSearchTermsFromProducts updates avgPage1PriceNgn from matching live products', () => {
  const livePowerBank = {
    ...BENCHMARK_PRODUCTS[0],
    sku: 'LIVE-PB-1',
    name: 'Oraimo Power Bank 20000mAh Fast Charge',
    brand: 'Oraimo',
    priceNgn: 19500,
    source: 'live-scrape' as const,
  };
  const updated = refreshSearchTermsFromProducts(BENCHMARK_SEARCH_TERMS, [livePowerBank]);
  const pbTerm = updated.find((t) => t.term.includes('oraimo power bank'));
  assert.ok(pbTerm);
  assert.equal(pbTerm.avgPage1PriceNgn, 19500);
});
