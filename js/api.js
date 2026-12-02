/**
 * Data Provider API Layer
 * Default source: Yahoo Finance via /api/chart and /api/search
 * Structured so additional data sources can be plugged in easily later.
 */

const DEFAULT_PROVIDER = 'yahoo';

export async function fetchChartData({ symbol, interval, range, provider = DEFAULT_PROVIDER }) {
  const params = new URLSearchParams({
    symbol,
    interval,
    provider,
  });
  if (range) {
    params.set('range', range);
  }

  const response = await fetch(`/api/chart?${params.toString()}`);
  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload?.error || 'Failed to load market data');
  }

  return payload;
}

export async function searchSymbols(query, provider = DEFAULT_PROVIDER) {
  const trimmed = String(query || '').trim();
  if (!trimmed) return [];

  const params = new URLSearchParams({
    q: trimmed,
    provider,
  });

  const response = await fetch(`/api/search?${params.toString()}`);
  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload?.error || 'Search failed');
  }

  return Array.isArray(payload.results) ? payload.results : [];
}

export const QUICK_SYMBOLS = [
  { symbol: '^NSEI', name: 'NIFTY 50 Index', exchange: 'NSE', type: 'Index' },
  { symbol: '^NSEBANK', name: 'NIFTY Bank Index', exchange: 'NSE', type: 'Index' },
  { symbol: 'RELIANCE.NS', name: 'Reliance Industries Ltd', exchange: 'NSE', type: 'Equity' },
  { symbol: 'TCS.NS', name: 'Tata Consultancy Services', exchange: 'NSE', type: 'Equity' },
  { symbol: 'HDFCBANK.NS', name: 'HDFC Bank Limited', exchange: 'NSE', type: 'Equity' },
  { symbol: 'INFY.NS', name: 'Infosys Limited', exchange: 'NSE', type: 'Equity' },
  { symbol: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ', type: 'Equity' },
  { symbol: 'BTC-USD', name: 'Bitcoin USD', exchange: 'CCC', type: 'Crypto' },
];
