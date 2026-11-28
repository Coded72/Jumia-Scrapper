import * as cheerio from 'cheerio';
import type { DataSourceType, JumiaProduct, PricingStrategy, StockStatus } from '../types/market';

export function parseNairaAmount(raw: string | number | null | undefined): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Math.round(raw) : 0;
  }
  if (!raw) return 0;
  const cleaned = String(raw).replace(/[^\d.]/g, '');
  if (!cleaned) return 0;
  const num = Number.parseFloat(cleaned);
  return Number.isFinite(num) ? Math.round(num) : 0;
}

export function parseReviewText(raw: string): { rating: number; reviewCount: number } {
  const normalized = raw.replace(/\s+/g, ' ').trim();
  const ratingMatch = normalized.match(/(\d(?:\.\d)?)/);
  const countMatch = normalized.match(/\((\d[\d,]*)\)/);
  const rating = ratingMatch ? Math.min(5, Math.max(0, Number.parseFloat(ratingMatch[1]))) : 0;
  const reviewCount = countMatch ? Number.parseInt(countMatch[1].replace(/,/g, ''), 10) : 0;
  return {
    rating: Number.isFinite(rating) ? rating : 0,
    reviewCount: Number.isFinite(reviewCount) ? reviewCount : 0,
  };
}

export function parseStockSignal(
  stockTextRaw: string,
  isBuyable = true
): { status: StockStatus; units: number | null; stockText: string } {
  const text = stockTextRaw.replace(/\s+/g, ' ').trim();
  if (!isBuyable || /out of stock|unavailable|sold out/i.test(text)) {
    return { status: 'Out of Stock', units: 0, stockText: text || 'Out of stock' };
  }

  const unitsMatch = text.match(/(\d+)\s*(?:unit|units|item|items)\s*left/i);
  if (unitsMatch) {
    const units = Number.parseInt(unitsMatch[1], 10);
    if (units <= 0) {
      return { status: 'Out of Stock', units: 0, stockText: text };
    }
    if (units <= 5) {
      return { status: 'Critical Low', units, stockText: `${units} units left` };
    }
    if (units <= 15) {
      return { status: 'Low Stock', units, stockText: `${units} units left` };
    }
    return { status: 'Healthy', units, stockText: `${units} units left` };
  }

  if (/few\s*units?\s*left|almost\s*gone|low\s*stock/i.test(text)) {
    return { status: 'Low Stock', units: 6, stockText: text };
  }

  return { status: 'Healthy', units: null, stockText: text || 'In stock' };
}

export function classifyPricingStrategy(params: {
  priceNgn: number;
  oldPriceNgn: number | null;
  discountPct: number;
  isExpress: boolean;
  isFlashOrDeal: boolean;
}): PricingStrategy {
  const { priceNgn, discountPct, isExpress, isFlashOrDeal } = params;
  if (isFlashOrDeal) return 'Flash Deal';
  if (discountPct >= 30) return 'Anchor Strikethrough';
  const mod1000 = priceNgn % 1000;
  const mod100 = priceNgn % 100;
  if (priceNgn >= 2000 && (mod1000 >= 900 || mod100 === 99 || mod100 === 90 || mod100 === 95)) {
    return 'Threshold .990';
  }
  if (isExpress && discountPct < 18) return 'Express Premium';
  return 'Value Penetration';
}

export function estimateSalesAndDemand(params: {
  reviewCount: number;
  rating: number;
  pageNumber: number;
  pagePosition: number;
  discountPct: number;
  stockStatus: StockStatus;
  isExpress: boolean;
}): { estimatedMonthlySales: number; demandScore: number } {
  const { reviewCount, rating, pageNumber, pagePosition, discountPct, stockStatus, isExpress } = params;

  // Transparent heuristic: on Jumia NG, roughly 1 in 8-14 buyers leaves a rating over 6-12 months,
  // weighted by current page-1 popularity placement and Express fulfillment conversion boost.
  const rankFactor = Math.max(0.25, 1.45 - (pageNumber - 1) * 0.28 - (pagePosition - 1) * 0.012);
  const baseVelocity = Math.max(12, Math.round(reviewCount * 0.24 * rankFactor));
  const expressLift = isExpress ? 1.18 : 1.0;
  const stockDepletionBoost =
    stockStatus === 'Critical Low' ? 1.25 : stockStatus === 'Out of Stock' ? 1.15 : stockStatus === 'Low Stock' ? 1.12 : 1.0;

  const estimatedMonthlySales = Math.round(baseVelocity * expressLift * stockDepletionBoost);

  // Demand Score (0-100): 40% review velocity, 25% page rank prominence, 20% stock depletion pressure, 15% rating & discount appeal
  const reviewComponent = Math.min(40, Math.round((Math.log10(Math.max(1, reviewCount) + 1) / 4.5) * 40));
  const rankComponent = Math.max(4, Math.min(25, Math.round(25 - (pageNumber - 1) * 5 - (pagePosition - 1) * 0.35)));
  const stockComponent =
    stockStatus === 'Critical Low' ? 20 : stockStatus === 'Out of Stock' ? 18 : stockStatus === 'Low Stock' ? 14 : 8;
  const qualityComponent = Math.min(
    15,
    Math.round((rating / 5) * 10 + Math.min(5, discountPct / 10))
  );

  const demandScore = Math.min(99, Math.max(12, reviewComponent + rankComponent + stockComponent + qualityComponent));
  return { estimatedMonthlySales, demandScore };
}

interface RawStoreProduct {
  sku?: string;
  displayName?: string;
  name?: string;
  brand?: string;
  sellerId?: number;
  isShopExpress?: boolean;
  isBuyable?: boolean;
  isSponsored?: boolean;
  categories?: string[];
  tags?: string;
  url?: string;
  image?: string;
  prices?: {
    rawPrice?: string;
    price?: string;
    oldPrice?: string;
    discount?: string;
  };
  rating?: {
    average?: number;
    totalRatings?: number;
  };
  badges?: {
    campaign?: { name?: string; identifier?: string };
  };
  simples?: Array<{
    stockInfo?: { text?: string; type?: string };
  }>;
}

export function extractProductsFromJumiaHtml(
  html: string,
  options: {
    pageNumber?: number;
    source?: DataSourceType;
    fallbackCategory?: string;
    nowIso?: string;
  } = {}
): JumiaProduct[] {
  const pageNumber = options.pageNumber ?? 1;
  const source: DataSourceType = options.source ?? 'live-scrape';
  const fallbackCategory = options.fallbackCategory ?? 'General Marketplace';
  const nowIso = options.nowIso ?? new Date().toISOString();

  const results: JumiaProduct[] = [];
  const seenSkus = new Set<string>();

  // 1. Primary extraction: Jumia embeds full structured catalog JSON in window.__STORE__
  const storeMatch = html.match(/window\.__STORE__\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
  if (storeMatch) {
    try {
      const store = JSON.parse(storeMatch[1]) as { products?: RawStoreProduct[] };
      if (Array.isArray(store.products) && store.products.length > 0) {
        store.products.forEach((p, idx) => {
          const sku = (p.sku || `JM-${pageNumber}-${idx + 1}`).trim();
          if (seenSkus.has(sku)) return;
          seenSkus.add(sku);

          const priceNgn = parseNairaAmount(p.prices?.rawPrice ?? p.prices?.price);
          if (priceNgn <= 0) return;

          const oldPriceParsed = parseNairaAmount(p.prices?.oldPrice);
          const oldPriceNgn = oldPriceParsed > priceNgn ? oldPriceParsed : null;
          const discountPct =
            parseNairaAmount(p.prices?.discount) ||
            (oldPriceNgn ? Math.round(((oldPriceNgn - priceNgn) / oldPriceNgn) * 100) : 0);

          const tags = p.tags ?? '';
          const isOfficialStore = /\bJMALL\b/i.test(tags);
          const isExpress = Boolean(p.isShopExpress);
          const isFlashOrDeal = /\b(DOW|FLS|JBF|BLF)\b/i.test(tags) || /flash|deal/i.test(p.badges?.campaign?.name ?? '');

          const simpleStock = p.simples?.[0]?.stockInfo;
          const stockTextRaw = simpleStock?.text || (p.isBuyable === false ? 'Out of stock' : 'In stock');
          const stock = parseStockSignal(stockTextRaw, p.isBuyable !== false);

          const reviewCount = Math.max(0, Math.round(p.rating?.totalRatings ?? 0));
          const rating = Math.min(5, Math.max(0, Number(p.rating?.average ?? 0)));
          const pagePosition = idx + 1;

          const { estimatedMonthlySales, demandScore } = estimateSalesAndDemand({
            reviewCount,
            rating,
            pageNumber,
            pagePosition,
            discountPct,
            stockStatus: stock.status,
            isExpress,
          });

          const category = p.categories?.[0] || fallbackCategory;
          const subCategory = p.categories?.[1] || p.categories?.[0] || 'Featured';
          const pricingStrategy = classifyPricingStrategy({
            priceNgn,
            oldPriceNgn,
            discountPct,
            isExpress,
            isFlashOrDeal,
          });

          const relUrl = p.url ? (p.url.startsWith('http') ? p.url : `https://www.jumia.com.ng${p.url}`) : 'https://www.jumia.com.ng/';

          results.push({
            sku,
            name: (p.displayName || p.name || 'Jumia Product').trim(),
            brand: (p.brand || 'Generic').trim(),
            category,
            subCategory,
            priceNgn,
            oldPriceNgn,
            discountPct,
            rating,
            reviewCount,
            isExpress,
            isOfficialStore,
            isSponsored: Boolean(p.isSponsored) || /\bTBOOST\b/i.test(tags),
            pageNumber,
            pagePosition,
            sellerLabel: isOfficialStore
              ? 'Official Store'
              : isExpress
                ? 'Jumia Express Vendor'
                : 'Marketplace Vendor',
            stockStatus: stock.status,
            stockUnits: stock.units,
            stockText: stock.stockText,
            estimatedMonthlySales,
            estimatedMonthlyRevenueNgn: estimatedMonthlySales * priceNgn,
            demandScore,
            pricingStrategy,
            url: relUrl,
            imageUrl: p.image || null,
            source,
            scrapedAt: nowIso,
          });
        });
      }
    } catch {
      // Fall back to DOM cheerio parsing below
    }
  }

  if (results.length > 0) {
    return results;
  }

  // 2. DOM Cheerio extraction fallback (works on article.prd cards from saved HTML snippets or partial pages)
  const $ = cheerio.load(html);
  $('article.prd').each((idx, el) => {
    const card = $(el);
    const core = card.find('a.core').first();
    const name = (core.attr('data-gtm-name') || card.find('.name').text()).trim();
    const priceNgn = parseNairaAmount(card.find('.prc').text());
    if (!name || priceNgn <= 0) return;

    const sku = (core.attr('data-gtm-id') || `DOM-${pageNumber}-${idx + 1}`).trim();
    if (seenSkus.has(sku)) return;
    seenSkus.add(sku);

    const oldParsed = parseNairaAmount(card.find('.old').text());
    const oldPriceNgn = oldParsed > priceNgn ? oldParsed : null;
    const discountPct =
      parseNairaAmount(card.find('.bdg._dsct').text()) ||
      (oldPriceNgn ? Math.round(((oldPriceNgn - priceNgn) / oldPriceNgn) * 100) : 0);

    const revParsed = parseReviewText(card.find('.rev').text());
    const rating = Number(core.attr('data-gtm-dimension27')) || revParsed.rating;
    const reviewCount = Number(core.attr('data-gtm-dimension26')) || revParsed.reviewCount;

    const tags = core.attr('data-ga4-tags') || core.attr('data-gtm-dimension43') || '';
    const isOfficialStore = /\bJMALL\b/i.test(tags) || card.find('.bdg._mall').length > 0;
    const isExpress = card.find('[aria-label*="Express"], .ic.xprss, .xprss').length > 0;
    const isFlashOrDeal = /\b(DOW|FLS|JBF|BLF)\b/i.test(tags) || /flash|deal/i.test(card.find('.bdg').text());
    const isSponsored = /\bTBOOST\b/i.test(tags) || card.find('.-spnsrd, .s-lbl').length > 0;

    const stockRaw = card.find('.stk, ._s, .stock').text().trim();
    const stock = parseStockSignal(stockRaw || 'In stock', true);

    const catPath = (core.attr('data-gtm-category') || '').split('/').filter(Boolean);
    const category = core.attr('data-ga4-item_category') || catPath[0] || fallbackCategory;
    const subCategory = core.attr('data-ga4-item_category2') || catPath[1] || 'Featured';
    const brand = (core.attr('data-gtm-brand') || core.attr('data-ga4-item_brand') || name.split(' ')[0] || 'Generic').trim();
    const pagePosition = Number(core.attr('data-gtm-position')) || idx + 1;

    const { estimatedMonthlySales, demandScore } = estimateSalesAndDemand({
      reviewCount,
      rating,
      pageNumber,
      pagePosition,
      discountPct,
      stockStatus: stock.status,
      isExpress,
    });

    const pricingStrategy = classifyPricingStrategy({
      priceNgn,
      oldPriceNgn,
      discountPct,
      isExpress,
      isFlashOrDeal,
    });

    const href = core.attr('href') || '';
    const url = href.startsWith('http') ? href : href ? `https://www.jumia.com.ng${href}` : 'https://www.jumia.com.ng/';
    const imageUrl = card.find('img').attr('data-src') || card.find('img').attr('src') || null;

    results.push({
      sku,
      name,
      brand,
      category,
      subCategory,
      priceNgn,
      oldPriceNgn,
      discountPct,
      rating,
      reviewCount,
      isExpress,
      isOfficialStore,
      isSponsored,
      pageNumber,
      pagePosition,
      sellerLabel: isOfficialStore
        ? 'Official Store'
        : isExpress
          ? 'Jumia Express Vendor'
          : 'Marketplace Vendor',
      stockStatus: stock.status,
      stockUnits: stock.units,
      stockText: stock.stockText,
      estimatedMonthlySales,
      estimatedMonthlyRevenueNgn: estimatedMonthlySales * priceNgn,
      demandScore,
      pricingStrategy,
      url,
      imageUrl,
      source,
      scrapedAt: nowIso,
    });
  });

  return results;
}

export function extractTotalListingsFromHtml(html: string): number | null {
  const match = html.match(/(\d[\d,]*)\s+products?\s+found/i);
  if (!match) return null;
  const parsed = Number.parseInt(match[1].replace(/,/g, ''), 10);
  return Number.isFinite(parsed) ? parsed : null;
}

export function extractProductPageStockInfo(html: string): {
  status: StockStatus;
  units: number | null;
  stockText: string;
} | null {
  const storeMatch = html.match(/window\.__STORE__\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
  if (storeMatch) {
    try {
      const store = JSON.parse(storeMatch[1]) as { products?: RawStoreProduct[] };
      const prod = store.products?.[0];
      const stockInfo = prod?.simples?.[0]?.stockInfo;
      if (stockInfo?.text) {
        return parseStockSignal(stockInfo.text, prod?.isBuyable !== false);
      }
      if (prod && prod.isBuyable === false) {
        return parseStockSignal('Out of stock', false);
      }
    } catch {
      // Fallback to text match below
    }
  }
  const lowMatch = html.match(/(\d+\s+(?:unit|units|item|items)\s+left|Few\s+units\s+left|Out\s+of\s+stock)/i);
  if (lowMatch) {
    return parseStockSignal(lowMatch[1], !/out\s+of\s+stock/i.test(lowMatch[1]));
  }
  return null;
}

