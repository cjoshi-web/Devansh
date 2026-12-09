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

export const FRIENDLY_SYMBOL_NAMES = {
  '^NSEI': 'NIFTY 50',
  '^NSEBANK': 'NIFTY Bank',
  '^BSESN': 'Sensex',
  'GC=F': 'Gold',
  'SI=F': 'Silver',
  'CL=F': 'Crude Oil',
  'BTC-USD': 'Bitcoin',
  'ETH-USD': 'Ethereum',
  'RELIANCE.NS': 'Reliance',
  'TCS.NS': 'TCS',
  'HDFCBANK.NS': 'HDFC Bank',
  'INFY.NS': 'Infosys',
  'ICICIBANK.NS': 'ICICI Bank',
  'SBIN.NS': 'SBI',
  'BHARTIARTL.NS': 'Airtel',
  'TATAMOTORS.NS': 'Tata Motors',
  'ITC.NS': 'ITC',
  'AAPL': 'Apple',
  'MSFT': 'Microsoft',
  'NVDA': 'NVIDIA',
  'GOOGL': 'Google',
  'TSLA': 'Tesla',
};

export function getFriendlySymbolName(sym, fallbackName = '') {
  if (!sym) return fallbackName || 'NIFTY 50';
  const upper = String(sym).toUpperCase();
  if (FRIENDLY_SYMBOL_NAMES[upper]) return FRIENDLY_SYMBOL_NAMES[upper];
  if (fallbackName && fallbackName !== sym) {
    return fallbackName.replace(/ Limited$| Ltd\.?$| Inc\.?$| Corporation$| Corp\.?$/i, '');
  }
  return sym.replace(/^\^/, '').replace(/\.NS$/, '');
}

export const QUICK_SYMBOLS = [
  { symbol: '^NSEI', name: 'NIFTY 50', exchange: 'NSE', type: 'Index' },
  { symbol: '^NSEBANK', name: 'NIFTY Bank', exchange: 'NSE', type: 'Index' },
  { symbol: '^BSESN', name: 'Sensex', exchange: 'BSE', type: 'Index' },
  { symbol: 'GC=F', name: 'Gold', exchange: 'COMEX', type: 'Commodity' },
  { symbol: 'BTC-USD', name: 'Bitcoin', exchange: 'CCC', type: 'Crypto' },
  { symbol: 'RELIANCE.NS', name: 'Reliance', exchange: 'NSE', type: 'Equity' },
  { symbol: 'TCS.NS', name: 'TCS', exchange: 'NSE', type: 'Equity' },
  { symbol: 'HDFCBANK.NS', name: 'HDFC Bank', exchange: 'NSE', type: 'Equity' },
  { symbol: 'INFY.NS', name: 'Infosys', exchange: 'NSE', type: 'Equity' },
  { symbol: 'AAPL', name: 'Apple', exchange: 'NASDAQ', type: 'Equity' },
];
