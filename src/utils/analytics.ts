import type {
  CategorySummary,
  JumiaProduct,
  PageClickStat,
  PricingStrategy,
  PricingStrategySummary,
  SearchDemandTerm,
} from '../types/market';

export function formatNaira(amount: number): string {
  return `₦${Math.round(amount).toLocaleString('en-NG')}`;
}

export function formatCompactNumber(num: number): string {
  if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(1)}B`;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return String(Math.round(num));
}

export function summarizeCategories(
  products: JumiaProduct[],
  searchTerms: SearchDemandTerm[]
): CategorySummary[] {
  const byCat = new Map<string, JumiaProduct[]>();
  for (const p of products) {
    const list = byCat.get(p.category) ?? [];
    list.push(p);
    byCat.set(p.category, list);
  }

  const searchByCat = new Map<string, number>();
  for (const term of searchTerms) {
    searchByCat.set(term.category, (searchByCat.get(term.category) ?? 0) + term.monthlySearchVolume);
  }

  const summaries: CategorySummary[] = [];
  for (const [category, items] of byCat.entries()) {
    const count = items.length;
    const avgPriceNgn = Math.round(items.reduce((s, p) => s + p.priceNgn, 0) / count);
    const avgDiscountPct = Math.round(items.reduce((s, p) => s + p.discountPct, 0) / count);
    const totalEstimatedSales = items.reduce((s, p) => s + p.estimatedMonthlySales, 0);
    const totalEstimatedRevenueNgn = items.reduce((s, p) => s + p.estimatedMonthlyRevenueNgn, 0);
    const lowStockCount = items.filter(
      (p) => p.stockStatus === 'Critical Low' || p.stockStatus === 'Low Stock' || p.stockStatus === 'Out of Stock'
    ).length;
    const expressSharePct = Math.round((items.filter((p) => p.isExpress).length / count) * 100);
    const avgDemandScore = Math.round(items.reduce((s, p) => s + p.demandScore, 0) / count);

    summaries.push({
      category,
      productCount: count,
      avgPriceNgn,
      avgDiscountPct,
      totalEstimatedSales,
      totalEstimatedRevenueNgn,
      searchVolume: searchByCat.get(category) ?? totalEstimatedSales * 4,
      lowStockCount,
      expressSharePct,
      avgDemandScore,
    });
  }

  return summaries.sort((a, b) => b.totalEstimatedSales - a.totalEstimatedSales);
}

const BASELINE_PAGE_CTR_WEIGHTS: Record<number, { total: number; organic: number; sponsored: number }> = {
  1: { total: 64.2, organic: 48.6, sponsored: 15.6 },
  2: { total: 21.4, organic: 17.2, sponsored: 4.2 },
  3: { total: 8.9, organic: 7.4, sponsored: 1.5 },
  4: { total: 3.6, organic: 3.1, sponsored: 0.5 },
  5: { total: 1.9, organic: 1.7, sponsored: 0.2 },
};

export function computePageClickStats(products: JumiaProduct[]): PageClickStat[] {
  const stats: PageClickStat[] = [];

  for (let page = 1; page <= 5; page++) {
    const pageItems = products.filter((p) => p.pageNumber === page);
    const count = pageItems.length;
    const baseline = BASELINE_PAGE_CTR_WEIGHTS[page];

    const avgDiscountPct =
      count > 0 ? Math.round(pageItems.reduce((s, p) => s + p.discountPct, 0) / count) : Math.max(8, 32 - page * 5);
    const avgReviews =
      count > 0 ? Math.round(pageItems.reduce((s, p) => s + p.reviewCount, 0) / count) : Math.max(18, 950 - page * 210);

    const sponsoredInPage = count > 0 ? pageItems.filter((p) => p.isSponsored).length / count : baseline.sponsored / baseline.total;
    const sponsoredSharePct = Number((baseline.total * Math.min(0.42, Math.max(0.08, sponsoredInPage))).toFixed(1));
    const organicSharePct = Number((baseline.total - sponsoredSharePct).toFixed(1));

    stats.push({
      pageNumber: page,
      label: page === 5 ? 'Page 5+ (Positions 161+)' : `Page ${page} (Positions ${(page - 1) * 40 + 1}–${page * 40})`,
      estimatedClickSharePct: baseline.total,
      organicSharePct,
      sponsoredSharePct,
      avgDiscountPct,
      avgReviews,
      productCount: count,
    });
  }

  return stats;
}

const STRATEGY_NOTES: Record<PricingStrategy, string> = {
  'Anchor Strikethrough': 'Sets an inflated list price and displays a 30%+ discount badge to win deal-conscious shoppers.',
  'Threshold .990': 'Ends prices just below round Naira milestones (e.g. ₦14,990 vs ₦15,000) to improve click-through.',
  'Express Premium': 'Charges 6–12% above lowest 3P sellers by leveraging next-day Jumia Express warehouse delivery.',
  'Value Penetration': 'Undercuts category median with modest discounts (<18%) to capture high-volume organic search traffic.',
  'Flash Deal': 'Participates in Deal of the Week / Black Friday / Flash campaigns for homepage and page-1 boost.',
};

export function summarizePricingStrategies(products: JumiaProduct[]): PricingStrategySummary[] {
  const total = Math.max(1, products.length);
  const strategies: PricingStrategy[] = [
    'Anchor Strikethrough',
    'Flash Deal',
    'Threshold .990',
    'Express Premium',
    'Value Penetration',
  ];

  return strategies
    .map((strategy) => {
      const matched = products.filter((p) => p.pricingStrategy === strategy);
      const count = matched.length;
      if (count === 0) {
        return {
          strategy,
          productCount: 0,
          sharePct: 0,
          avgDiscountPct: 0,
          avgEstimatedSales: 0,
          avgRating: 0,
          tacticNote: STRATEGY_NOTES[strategy],
        };
      }
      return {
        strategy,
        productCount: count,
        sharePct: Math.round((count / total) * 100),
        avgDiscountPct: Math.round(matched.reduce((s, p) => s + p.discountPct, 0) / count),
        avgEstimatedSales: Math.round(matched.reduce((s, p) => s + p.estimatedMonthlySales, 0) / count),
        avgRating: Number((matched.reduce((s, p) => s + p.rating, 0) / count).toFixed(1)),
        tacticNote: STRATEGY_NOTES[strategy],
      };
    })
    .sort((a, b) => b.productCount - a.productCount);
}

export function simulateVendorMargin(params: {
  targetPriceNgn: number;
  unitCostNgn: number;
  commissionPct?: number;
  fulfillmentFeeNgn?: number;
  marketMedianPriceNgn: number;
}): {
  commissionNgn: number;
  netProfitNgn: number;
  marginPct: number;
  priceGapPct: number;
  positioningLabel: string;
} {
  const commissionPct = params.commissionPct ?? 11;
  const fulfillmentFeeNgn = params.fulfillmentFeeNgn ?? 1200;
  const commissionNgn = Math.round((params.targetPriceNgn * commissionPct) / 100);
  const netProfitNgn = Math.round(params.targetPriceNgn - params.unitCostNgn - commissionNgn - fulfillmentFeeNgn);
  const marginPct = params.targetPriceNgn > 0 ? Number(((netProfitNgn / params.targetPriceNgn) * 100).toFixed(1)) : 0;

  const priceGapPct =
    params.marketMedianPriceNgn > 0
      ? Number((((params.targetPriceNgn - params.marketMedianPriceNgn) / params.marketMedianPriceNgn) * 100).toFixed(1))
      : 0;

  let positioningLabel = 'At Market Median';
  if (priceGapPct <= -8) positioningLabel = 'Aggressive Undercut';
  else if (priceGapPct < -2) positioningLabel = 'Competitive Edge';
  else if (priceGapPct > 8) positioningLabel = 'Premium Above Market';

  return {
    commissionNgn,
    netProfitNgn,
    marginPct,
    priceGapPct,
    positioningLabel,
  };
}

export function sanitizeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const needsFormulaGuard = /^[=+\-@\t\r]/.test(raw);
  const safe = needsFormulaGuard ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function serializeProductsToCsv(products: JumiaProduct[]): string {
  const headers = [
    'SKU',
    'Product Name',
    'Brand',
    'Category',
    'Subcategory',
    'Price (NGN)',
    'Original Price (NGN)',
    'Discount (%)',
    'Pricing Strategy',
    'Rating',
    'Reviews',
    'Est. Monthly Sales',
    'Est. Monthly Revenue (NGN)',
    'Demand Score',
    'Page Number',
    'Page Position',
    'Seller Type',
    'Jumia Express',
    'Stock Status',
    'Stock Text',
    'Source',
    'URL',
  ];

  const rows = products.map((p) =>
    [
      p.sku,
      p.name,
      p.brand,
      p.category,
      p.subCategory,
      p.priceNgn,
      p.oldPriceNgn ?? '',
      p.discountPct,
      p.pricingStrategy,
      p.rating,
      p.reviewCount,
      p.estimatedMonthlySales,
      p.estimatedMonthlyRevenueNgn,
      p.demandScore,
      p.pageNumber,
      p.pagePosition,
      p.sellerLabel,
      p.isExpress ? 'Yes' : 'No',
      p.stockStatus,
      p.stockText,
      p.source,
      p.url,
    ]
      .map(sanitizeCsvCell)
      .join(',')
  );

  return [headers.map(sanitizeCsvCell).join(','), ...rows].join('\n');
}
