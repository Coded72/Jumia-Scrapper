const ALLOWED_HOSTS = new Set(['www.jumia.com.ng', 'jumia.com.ng']);

const DISALLOWED_PATH_PREFIXES = ['/mobapi/', '/en/'];

export interface UrlValidationResult {
  valid: boolean;
  normalizedUrl?: string;
  error?: string;
}

export function validateJumiaUrl(rawInput: string): UrlValidationResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { valid: false, error: 'Enter a Jumia Nigeria URL or select a category preset.' };
  }

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { valid: false, error: 'The provided URL format is invalid.' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'Only HTTPS jumia.com.ng URLs are permitted.' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, error: 'URLs containing embedded credentials are not allowed.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_HOSTS.has(host)) {
    return {
      valid: false,
      error: 'Host not permitted. Only www.jumia.com.ng or jumia.com.ng URLs can be scraped.',
    };
  }

  if (parsed.port && parsed.port !== '443') {
    return { valid: false, error: 'Custom ports are not permitted.' };
  }

  const lowerPath = parsed.pathname.toLowerCase();
  for (const prefix of DISALLOWED_PATH_PREFIXES) {
    if (lowerPath.startsWith(prefix)) {
      return {
        valid: false,
        error: `Path "${prefix}" is disallowed by jumia.com.ng robots.txt.`,
      };
    }
  }

  // Canonicalize to www.jumia.com.ng
  parsed.hostname = 'www.jumia.com.ng';
  return { valid: true, normalizedUrl: parsed.toString() };
}

export function buildJumiaSearchUrl(query: string, page = 1): string {
  const clean = query.trim().slice(0, 120);
  const url = new URL('https://www.jumia.com.ng/catalog/');
  url.searchParams.set('q', clean);
  url.searchParams.set('sort', 'popularity');
  if (page > 1) {
    url.searchParams.set('page', String(page));
  }
  return url.toString();
}

export function buildPagedUrl(baseUrl: string, page: number): string {
  const url = new URL(baseUrl);
  if (!url.searchParams.has('sort')) {
    url.searchParams.set('sort', 'popularity');
  }
  if (page > 1) {
    url.searchParams.set('page', String(page));
  } else {
    url.searchParams.delete('page');
  }
  return url.toString();
}
