import type { JumiaProduct, PricingStrategy, PricingStrategySummary } from '../types/market.ts';
import { simulateVendorMargin, summarizePricingStrategies } from './analytics.ts';

export interface OpportunityFactor {
  label: string;
  score: number;
  maxScore: number;
  evidenceText: string;
}

export interface OpportunityAnalysisResult {
  query: string;
  mode: 'product' | 'category';
  competitorCount: number;
  totalCatalogListings: number;
  effectivePriceNgn: number;
  recommendedPriceNgn: number;
  recommendedStrategy: PricingStrategy;
  priceStats: {
    minPriceNgn: number;
    p25PriceNgn: number;
    medianPriceNgn: number;
    p75PriceNgn: number;
    maxPriceNgn: number;
    avgDiscountPct: number;
  };
  marketVelocity: {
    totalMonthlySales: number;
    avgMonthlySales: number;
    medianMonthlySales: number;
    topCompetitorSales: number;
    totalMonthlyRevenueNgn: number;
    avgRating: number;
  };
  competitiveStructure: {
    officialStoreSharePct: number;
    expressSharePct: number;
    sponsoredSharePct: number;
    lowStockSharePct: number;
    lowOrOutOfStockCount: number;
  };
  sellProbabilityPct: number;
  verdictLabel:
    | 'High Sell Probability'
    | 'Solid Entry Opportunity'
    | 'Price-Sensitive Competition'
    | 'High Saturation Risk';
  factors: OpportunityFactor[];
  forecast: {
    monthlyUnitsLow: number;
    monthlyUnitsMid: number;
    monthlyUnitsHigh: number;
    monthlyRevenueNgn: number;
    monthlyProfitNgn: number | null;
    unitNetProfitNgn: number | null;
    netMarginPct: number | null;
    positioningLabel: string;
  };
  strategies: PricingStrategySummary[];
  competitors: JumiaProduct[];
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return Math.round(sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo));
}

function snapToThresholdPrice(rawPrice: number): number {
  if (rawPrice <= 1500) return Math.round(rawPrice / 50) * 50;
  if (rawPrice < 20000) return Math.max(1000, Math.floor(rawPrice / 500) * 500 - 10);
  return Math.max(2000, Math.floor(rawPrice / 1000) * 1000 - 10);
}

export function analyzeProductOpportunity(params: {
  query: string;
  mode: 'product' | 'category';
  competitors: JumiaProduct[];
  totalCatalogListings?: number;
  proposedPriceNgn?: number | null;
  unitCostNgn?: number | null;
  useExpress?: boolean;
}): OpportunityAnalysisResult {
  const {
    query,
    mode,
    competitors,
    totalCatalogListings = competitors.length,
    proposedPriceNgn,
    unitCostNgn,
    useExpress = true,
  } = params;

  const count = competitors.length;
  if (count === 0) {
    return {
      query,
      mode,
      competitorCount: 0,
      totalCatalogListings: 0,
      effectivePriceNgn: proposedPriceNgn || 0,
      recommendedPriceNgn: proposedPriceNgn || 0,
      recommendedStrategy: 'Value Penetration',
      priceStats: {
        minPriceNgn: 0,
        p25PriceNgn: 0,
        medianPriceNgn: 0,
        p75PriceNgn: 0,
        maxPriceNgn: 0,
        avgDiscountPct: 0,
      },
      marketVelocity: {
        totalMonthlySales: 0,
        avgMonthlySales: 0,
        medianMonthlySales: 0,
        topCompetitorSales: 0,
        totalMonthlyRevenueNgn: 0,
        avgRating: 0,
      },
      competitiveStructure: {
        officialStoreSharePct: 0,
        expressSharePct: 0,
        sponsoredSharePct: 0,
        lowStockSharePct: 0,
        lowOrOutOfStockCount: 0,
      },
      sellProbabilityPct: 0,
      verdictLabel: 'High Saturation Risk',
      factors: [],
      forecast: {
        monthlyUnitsLow: 0,
        monthlyUnitsMid: 0,
        monthlyUnitsHigh: 0,
        monthlyRevenueNgn: 0,
        monthlyProfitNgn: null,
        unitNetProfitNgn: null,
        netMarginPct: null,
        positioningLabel: 'No Market Data',
      },
      strategies: [],
      competitors: [],
    };
  }

  const sortedPrices = competitors.map((c) => c.priceNgn).sort((a, b) => a - b);
  const minPriceNgn = sortedPrices[0];
  const p25PriceNgn = percentile(sortedPrices, 0.25);
  const medianPriceNgn = percentile(sortedPrices, 0.5);
  const p75PriceNgn = percentile(sortedPrices, 0.75);
  const maxPriceNgn = sortedPrices[sortedPrices.length - 1];
  const avgDiscountPct = Math.round(competitors.reduce((s, c) => s + c.discountPct, 0) / count);

  const sortedSales = competitors.map((c) => c.estimatedMonthlySales).sort((a, b) => a - b);
  const totalMonthlySales = sortedSales.reduce((s, v) => s + v, 0);
  const avgMonthlySales = Math.round(totalMonthlySales / count);
  const medianMonthlySales = percentile(sortedSales, 0.5);
  const topCompetitorSales = sortedSales[sortedSales.length - 1];
  const totalMonthlyRevenueNgn = competitors.reduce((s, c) => s + c.estimatedMonthlyRevenueNgn, 0);
  const avgRating = Number(
    (competitors.reduce((s, c) => s + c.rating, 0) / count).toFixed(1)
  );

  const officialCount = competitors.filter((c) => c.isOfficialStore).length;
  const expressCount = competitors.filter((c) => c.isExpress).length;
  const sponsoredCount = competitors.filter((c) => c.isSponsored).length;
  const lowOrOutOfStockCount = competitors.filter(
    (c) =>
      c.stockStatus === 'Critical Low' ||
      c.stockStatus === 'Low Stock' ||
      c.stockStatus === 'Out of Stock'
  ).length;

  const officialStoreSharePct = Math.round((officialCount / count) * 100);
  const expressSharePct = Math.round((expressCount / count) * 100);
  const sponsoredSharePct = Math.round((sponsoredCount / count) * 100);
  const lowStockSharePct = Math.round((lowOrOutOfStockCount / count) * 100);

  const recommendedPriceNgn = snapToThresholdPrice(Math.round(p25PriceNgn * 0.4 + medianPriceNgn * 0.6));
  const effectivePriceNgn =
    proposedPriceNgn && proposedPriceNgn > 0 ? Math.round(proposedPriceNgn) : medianPriceNgn;

  // 1. Demand Velocity (0-35)
  const demandScorePts = Math.min(
    35,
    Math.max(
      8,
      Math.round((Math.log10(Math.max(10, medianMonthlySales) + 1) / 3.4) * 26) +
        Math.round((avgRating / 5) * 9)
    )
  );

  // 2. Price Competitiveness (0-25)
  const priceRatio = medianPriceNgn > 0 ? effectivePriceNgn / medianPriceNgn : 1;
  let pricePts = 16;
  if (priceRatio <= 0.85) pricePts = 25;
  else if (priceRatio <= 0.96) pricePts = 22;
  else if (priceRatio <= 1.04) pricePts = 17;
  else if (priceRatio <= 1.15) pricePts = 11;
  else pricePts = 5;

  // 3. Competitive Entry Room (0-25)
  const listingPenalty =
    totalCatalogListings > 5000 ? 8 : totalCatalogListings > 1500 ? 5 : totalCatalogListings > 400 ? 2 : 0;
  const officialPenalty = Math.round((officialStoreSharePct / 100) * 9);
  const expressEdge = useExpress ? (expressSharePct < 60 ? 6 : 3) : 0;
  const entryRoomPts = Math.max(4, Math.min(25, 22 - listingPenalty - officialPenalty + expressEdge));

  // 4. Supply Gap & Stock Depletion Opportunity (0-15)
  const supplyGapPts = Math.min(15, Math.max(3, Math.round(3 + (lowStockSharePct / 100) * 18)));

  const sellProbabilityPct = Math.min(
    96,
    Math.max(12, demandScorePts + pricePts + entryRoomPts + supplyGapPts)
  );

  let verdictLabel: OpportunityAnalysisResult['verdictLabel'] = 'Solid Entry Opportunity';
  if (sellProbabilityPct >= 75) verdictLabel = 'High Sell Probability';
  else if (sellProbabilityPct >= 55) verdictLabel = 'Solid Entry Opportunity';
  else if (sellProbabilityPct >= 38) verdictLabel = 'Price-Sensitive Competition';
  else verdictLabel = 'High Saturation Risk';

  // Monthly Unit Forecast for a new/active vendor
  const captureShareBase = sellProbabilityPct / 100;
  const priceMultiplier =
    priceRatio <= 0.9 ? 1.25 : priceRatio <= 1.0 ? 1.05 : priceRatio <= 1.12 ? 0.78 : 0.45;
  const expressMultiplier = useExpress ? 1.22 : 0.78;
  const monthlyUnitsMid = Math.max(
    6,
    Math.round(medianMonthlySales * 0.45 * captureShareBase * priceMultiplier * expressMultiplier)
  );
  const monthlyUnitsLow = Math.max(3, Math.round(monthlyUnitsMid * 0.62));
  const monthlyUnitsHigh = Math.max(monthlyUnitsMid + 4, Math.round(monthlyUnitsMid * 1.48));
  const monthlyRevenueNgn = monthlyUnitsMid * effectivePriceNgn;

  const isTech = /phone|tablet|laptop|tv|speaker|earbud|power bank|compute|smartwatch/i.test(
    `${query} ${competitors[0]?.category ?? ''}`
  );
  const marginSim = simulateVendorMargin({
    targetPriceNgn: effectivePriceNgn,
    unitCostNgn: unitCostNgn && unitCostNgn > 0 ? unitCostNgn : 0,
    commissionPct: isTech ? 8 : 11,
    fulfillmentFeeNgn: useExpress ? 1400 : 1100,
    marketMedianPriceNgn: medianPriceNgn,
  });

  const hasCost = typeof unitCostNgn === 'number' && unitCostNgn > 0;
  const strategies = summarizePricingStrategies(competitors);
  const top10Strategies = summarizePricingStrategies(
    [...competitors].sort((a, b) => b.estimatedMonthlySales - a.estimatedMonthlySales).slice(0, 10)
  );
  const recommendedStrategy = top10Strategies[0]?.strategy ?? strategies[0]?.strategy ?? 'Value Penetration';

  const factors: OpportunityFactor[] = [
    {
      label: 'Buyer Demand & Review Velocity',
      score: demandScorePts,
      maxScore: 35,
      evidenceText: `Median competitor moves ~${medianMonthlySales.toLocaleString()} units/mo (${avgRating}★ avg rating).`,
    },
    {
      label: 'Price Positioning vs Competitors',
      score: pricePts,
      maxScore: 25,
      evidenceText: `Your price ₦${effectivePriceNgn.toLocaleString()} vs market median ₦${medianPriceNgn.toLocaleString()} (P25: ₦${p25PriceNgn.toLocaleString()}).`,
    },
    {
      label: 'Competition & Channel Entry Room',
      score: entryRoomPts,
      maxScore: 25,
      evidenceText: `${totalCatalogListings.toLocaleString()} total listings · ${officialStoreSharePct}% Official Store · ${expressSharePct}% Express.`,
    },
    {
      label: 'Competitor Stock Depletion Gap',
      score: supplyGapPts,
      maxScore: 15,
      evidenceText: `${lowOrOutOfStockCount} of ${count} top listings (${lowStockSharePct}%) are low or out of stock.`,
    },
  ];

  return {
    query,
    mode,
    competitorCount: count,
    totalCatalogListings,
    effectivePriceNgn,
    recommendedPriceNgn,
    recommendedStrategy,
    priceStats: {
      minPriceNgn,
      p25PriceNgn,
      medianPriceNgn,
      p75PriceNgn,
      maxPriceNgn,
      avgDiscountPct,
    },
    marketVelocity: {
      totalMonthlySales,
      avgMonthlySales,
      medianMonthlySales,
      topCompetitorSales,
      totalMonthlyRevenueNgn,
      avgRating,
    },
    competitiveStructure: {
      officialStoreSharePct,
      expressSharePct,
      sponsoredSharePct,
      lowStockSharePct,
      lowOrOutOfStockCount,
    },
    sellProbabilityPct,
    verdictLabel,
    factors,
    forecast: {
      monthlyUnitsLow,
      monthlyUnitsMid,
      monthlyUnitsHigh,
      monthlyRevenueNgn,
      monthlyProfitNgn: hasCost ? marginSim.netProfitNgn * monthlyUnitsMid : null,
      unitNetProfitNgn: hasCost ? marginSim.netProfitNgn : null,
      netMarginPct: hasCost ? marginSim.marginPct : null,
      positioningLabel: marginSim.positioningLabel,
    },
    strategies,
    competitors: [...competitors].sort((a, b) => b.estimatedMonthlySales - a.estimatedMonthlySales),
  };
}
