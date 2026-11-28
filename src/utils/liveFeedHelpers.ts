import type { JumiaCategoryPreset } from '../data/benchmarkMarketData';
import type { JumiaProduct, SearchDemandTerm } from '../types/market';

export const MIN_AUTO_SYNC_MINUTES = 5;
export const MAX_AUTO_SYNC_MINUTES = 120;
export const DEFAULT_AUTO_SYNC_MINUTES = 15;

export function clampSyncIntervalMinutes(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return DEFAULT_AUTO_SYNC_MINUTES;
  return Math.min(MAX_AUTO_SYNC_MINUTES, Math.max(MIN_AUTO_SYNC_MINUTES, Math.round(num)));
}

export function getSyncBatch(
  presets: JumiaCategoryPreset[],
  cycleIndex: number,
  batchSize = 8
): JumiaCategoryPreset[] {
  if (presets.length === 0) return [];
  const safeSize = Math.max(1, Math.min(batchSize, presets.length));
  const totalBatches = Math.ceil(presets.length / safeSize);
  const normalizedIdx = ((cycleIndex % totalBatches) + totalBatches) % totalBatches;
  const start = normalizedIdx * safeSize;
  return presets.slice(start, start + safeSize);
}

export function mergeAndPruneProducts(
  existing: JumiaProduct[],
  incoming: JumiaProduct[],
  options: {
    replaceBenchmarks?: boolean;
    maxAgeMs?: number;
    nowMs?: number;
  } = {}
): JumiaProduct[] {
  const replaceBenchmarks = options.replaceBenchmarks ?? false;
  const maxAgeMs = options.maxAgeMs ?? 24 * 60 * 60 * 1000;
  const nowMs = options.nowMs ?? Date.now();

  const bySku = new Map<string, JumiaProduct>();
  for (const item of incoming) {
    bySku.set(item.sku, item);
  }

  for (const item of existing) {
    if (replaceBenchmarks && item.source === 'benchmark') continue;
    if (bySku.has(item.sku)) continue;

    if (item.source !== 'benchmark') {
      const scrapedMs = Date.parse(item.scrapedAt);
      if (Number.isFinite(scrapedMs) && nowMs - scrapedMs > maxAgeMs) {
        continue;
      }
    }
    bySku.set(item.sku, item);
  }

  return Array.from(bySku.values());
}

export function refreshSearchTermsFromProducts(
  terms: SearchDemandTerm[],
  products: JumiaProduct[]
): SearchDemandTerm[] {
  const liveProducts = products.filter((p) => p.source !== 'benchmark' && p.priceNgn > 0);
  if (liveProducts.length === 0) return terms;

  return terms.map((term) => {
    const tokens = term.term
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !['inch', 'pack', 'with'].includes(w));

    const matched = liveProducts.filter((p) => {
      const hay = `${p.name} ${p.brand} ${p.category} ${p.subCategory}`.toLowerCase();
      const tokenHits = tokens.filter((tk) => hay.includes(tk)).length;
      return tokenHits >= Math.min(2, tokens.length);
    });

    if (matched.length === 0) return term;

    const avgPrice = Math.round(matched.reduce((s, p) => s + p.priceNgn, 0) / matched.length);
    const brandCounts = new Map<string, number>();
    for (const m of matched) {
      if (m.brand) brandCounts.set(m.brand, (brandCounts.get(m.brand) ?? 0) + 1);
    }
    const topBrand =
      Array.from(brandCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? term.topBrand;

    return {
      ...term,
      avgPage1PriceNgn: avgPrice,
      topBrand,
      competingListings: Math.max(term.competingListings, matched.length),
    };
  });
}

export function countDistinctCategories(products: JumiaProduct[]): number {
  return new Set(
    products.filter((p) => p.source !== 'benchmark' && p.category).map((p) => p.category)
  ).size;
}
