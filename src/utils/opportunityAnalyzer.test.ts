import test from 'node:test';
import assert from 'node:assert/strict';
import { BENCHMARK_PRODUCTS } from '../data/benchmarkMarketData';
import { analyzeProductOpportunity } from './opportunityAnalyzer';

test('analyzeProductOpportunity computes quartiles, sell probability, and monthly forecast', () => {
  const powerBanks = BENCHMARK_PRODUCTS.filter((p) => p.subCategory === 'Portable Power Banks');
  const report = analyzeProductOpportunity({
    query: '20000mah power bank',
    mode: 'product',
    competitors: powerBanks,
    totalCatalogListings: 312,
    proposedPriceNgn: 11800,
    unitCostNgn: 7800,
    useExpress: true,
  });

  assert.equal(report.competitorCount, powerBanks.length);
  assert.ok(report.priceStats.minPriceNgn <= report.priceStats.medianPriceNgn);
  assert.ok(report.priceStats.medianPriceNgn <= report.priceStats.maxPriceNgn);
  assert.ok(report.sellProbabilityPct >= 50 && report.sellProbabilityPct <= 96);
  assert.equal(report.factors.length, 4);
  assert.ok(report.forecast.monthlyUnitsMid > 0);
  assert.ok(report.forecast.monthlyUnitsLow <= report.forecast.monthlyUnitsMid);
  assert.ok(report.forecast.monthlyUnitsHigh >= report.forecast.monthlyUnitsMid);
  assert.ok(report.forecast.monthlyProfitNgn !== null);
});

test('analyzeProductOpportunity penalizes overpriced entry compared to undercut price', () => {
  const phones = BENCHMARK_PRODUCTS.filter((p) => p.category === 'Phones & Tablets');
  const competitive = analyzeProductOpportunity({
    query: 'Phones & Tablets',
    mode: 'category',
    competitors: phones,
    totalCatalogListings: 1200,
    proposedPriceNgn: 12000,
    useExpress: true,
  });
  const overpriced = analyzeProductOpportunity({
    query: 'Phones & Tablets',
    mode: 'category',
    competitors: phones,
    totalCatalogListings: 1200,
    proposedPriceNgn: 400000,
    useExpress: false,
  });

  assert.ok(competitive.sellProbabilityPct > overpriced.sellProbabilityPct);
  assert.ok(competitive.forecast.monthlyUnitsMid > overpriced.forecast.monthlyUnitsMid);
});

test('analyzeProductOpportunity handles empty competitor list gracefully', () => {
  const emptyReport = analyzeProductOpportunity({
    query: 'unknown niche item',
    mode: 'product',
    competitors: [],
  });
  assert.equal(emptyReport.competitorCount, 0);
  assert.equal(emptyReport.sellProbabilityPct, 0);
  assert.equal(emptyReport.forecast.monthlyUnitsMid, 0);
});
