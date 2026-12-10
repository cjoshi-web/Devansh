/**
 * Data Provider API Layer
 * Default source: Yahoo Finance via /api/chart and /api/search
 * Structured so additional data sources can be plugged in easily later.
 */

const DEFAULT_PROVIDER = 'yahoo';

export async function fetchChartData({ symbol, interval, range, provider = DEFAULT_PROVIDER }) {
  const resolvedSymbol = resolveSymbolAlias(symbol) || symbol;
  const params = new URLSearchParams({
    symbol: resolvedSymbol,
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

export const FRIENDLY_SYMBOL_NAMES = {
  '^NSEI': 'NIFTY 50',
  '^NSEBANK': 'NIFTY Bank',
  '^BSESN': 'Sensex',
  'GC=F': 'Gold',
  'SI=F': 'Silver',
  'CL=F': 'Crude Oil',
  'NG=F': 'Natural Gas',
  'HG=F': 'Copper',
  'BTC-USD': 'Bitcoin',
  'ETH-USD': 'Ethereum',
  'SOL-USD': 'Solana',
  'USDINR=X': 'USD/INR',
  'EURUSD=X': 'EUR/USD',
  'GBPUSD=X': 'GBP/USD',
  '^DJI': 'Dow Jones 30',
  '^GSPC': 'S&P 500',
  '^IXIC': 'Nasdaq',
  'NIFTY_FIN_SERVICE.NS': 'FINNIFTY',
  '^NSEMDCP50': 'NIFTY Midcap 50',
  'RELIANCE.NS': 'Reliance',
  'TCS.NS': 'TCS',
  'HDFCBANK.NS': 'HDFC Bank',
  'INFY.NS': 'Infosys',
  'ICICIBANK.NS': 'ICICI Bank',
  'SBIN.NS': 'SBI',
  'BHARTIARTL.NS': 'Airtel',
  'TATAMOTORS.NS': 'Tata Motors',
  'TATASTEEL.NS': 'Tata Steel',
  'ITC.NS': 'ITC',
  'KOTAKBANK.NS': 'Kotak Bank',
  'LT.NS': 'L&T',
  'AXISBANK.NS': 'Axis Bank',
  'MARUTI.NS': 'Maruti Suzuki',
  'BAJFINANCE.NS': 'Bajaj Finance',
  'ASIANPAINT.NS': 'Asian Paints',
  'TITAN.NS': 'Titan',
  'AAPL': 'Apple',
  'MSFT': 'Microsoft',
  'NVDA': 'NVIDIA',
  'GOOGL': 'Google',
  'TSLA': 'Tesla',
  'AMZN': 'Amazon',
  'META': 'Meta',
};

export const SYMBOL_ALIASES = {
  // Commodities
  'XAUUSD': 'GC=F',
  'XAU': 'GC=F',
  'GOLD': 'GC=F',
  'GC': 'GC=F',
  'XAGUSD': 'SI=F',
  'XAG': 'SI=F',
  'SILVER': 'SI=F',
  'SI': 'SI=F',
  'CRUDE': 'CL=F',
  'CRUDEOIL': 'CL=F',
  'WTI': 'CL=F',
  'OIL': 'CL=F',
  'CL': 'CL=F',
  'NATGAS': 'NG=F',
  'NATURALGAS': 'NG=F',
  'GAS': 'NG=F',
  'COPPER': 'HG=F',

  // Indices
  'NIFTY': '^NSEI',
  'NIFTY50': '^NSEI',
  'NSEI': '^NSEI',
  'BANKNIFTY': '^NSEBANK',
  'NIFTYBANK': '^NSEBANK',
  'NSEBANK': '^NSEBANK',
  'FINNIFTY': 'NIFTY_FIN_SERVICE.NS',
  'MIDCPNIFTY': '^NSEMDCP50',
  'SENSEX': '^BSESN',
  'BSESN': '^BSESN',
  'BSE': '^BSESN',
  'DOW': '^DJI',
  'DJI': '^DJI',
  'US30': '^DJI',
  'SPX': '^GSPC',
  'SP500': '^GSPC',
  'US500': '^GSPC',
  'NASDAQ': '^IXIC',
  'NDX': '^IXIC',
  'NAS100': '^IXIC',
  'US100': '^IXIC',

  // Crypto
  'BTC': 'BTC-USD',
  'BTCUSD': 'BTC-USD',
  'BITCOIN': 'BTC-USD',
  'ETH': 'ETH-USD',
  'ETHUSD': 'ETH-USD',
  'ETHEREUM': 'ETH-USD',
  'SOL': 'SOL-USD',
  'SOLUSD': 'SOL-USD',
  'SOLANA': 'SOL-USD',

  // FX
  'USDINR': 'USDINR=X',
  'EURUSD': 'EURUSD=X',
  'GBPUSD': 'GBPUSD=X',

  // Indian Stocks
  'RELIANCE': 'RELIANCE.NS',
  'RIL': 'RELIANCE.NS',
  'TCS': 'TCS.NS',
  'HDFCBANK': 'HDFCBANK.NS',
  'HDFC': 'HDFCBANK.NS',
  'ICICIBANK': 'ICICIBANK.NS',
  'ICICI': 'ICICIBANK.NS',
  'SBIN': 'SBIN.NS',
  'SBI': 'SBIN.NS',
  'INFY': 'INFY.NS',
  'INFOSYS': 'INFY.NS',
  'BHARTIARTL': 'BHARTIARTL.NS',
  'AIRTEL': 'BHARTIARTL.NS',
  'TATAMOTORS': 'TATAMOTORS.NS',
  'TATASTEEL': 'TATASTEEL.NS',
  'ITC': 'ITC.NS',
  'KOTAKBANK': 'KOTAKBANK.NS',
  'KOTAK': 'KOTAKBANK.NS',
  'LT': 'LT.NS',
  'LARSEN': 'LT.NS',
  'AXISBANK': 'AXISBANK.NS',
  'AXIS': 'AXISBANK.NS',
  'MARUTI': 'MARUTI.NS',
  'BAJFINANCE': 'BAJFINANCE.NS',
  'ASIANPAINT': 'ASIANPAINT.NS',
  'TITAN': 'TITAN.NS',

  // US Stocks
  'APPLE': 'AAPL',
  'MICROSOFT': 'MSFT',
  'NVIDIA': 'NVDA',
  'TESLA': 'TSLA',
  'GOOGLE': 'GOOGL',
  'ALPHABET': 'GOOGL',
  'AMAZON': 'AMZN',
  'META': 'META',
};

export function resolveSymbolAlias(sym) {
  if (!sym) return '';
  const str = String(sym).trim().toUpperCase();
  if (SYMBOL_ALIASES[str]) return SYMBOL_ALIASES[str];
  const noSpace = str.replace(/[\s\-_/]/g, '');
  if (SYMBOL_ALIASES[noSpace]) return SYMBOL_ALIASES[noSpace];
  return sym.trim();
}

export function getFriendlySymbolName(sym, fallbackName = '') {
  if (!sym) return fallbackName || 'NIFTY 50';
  const upper = String(sym).toUpperCase();
  if (FRIENDLY_SYMBOL_NAMES[upper]) return FRIENDLY_SYMBOL_NAMES[upper];
  if (fallbackName && fallbackName !== sym) {
    return fallbackName.replace(/ Limited$| Ltd\.?$| Inc\.?$| Corporation$| Corp\.?$/i, '');
  }
  return sym.replace(/^\^/, '').replace(/\.NS$/, '');
}

export const CURATED_SEARCH_CATALOG = [
  {
    symbol: 'GC=F',
    name: 'Gold',
    fullName: 'Gold Futures (COMEX) · XAU/USD',
    exchange: 'COMEX',
    type: 'Commodity',
    keywords: ['gold', 'xauusd', 'xau', 'gc=f', 'gc', 'gold futures', 'xau/usd', 'commodity', 'bullion', 'sonu'],
  },
  {
    symbol: 'SI=F',
    name: 'Silver',
    fullName: 'Silver Futures (COMEX) · XAG/USD',
    exchange: 'COMEX',
    type: 'Commodity',
    keywords: ['silver', 'xagusd', 'xag', 'si=f', 'si', 'silver futures', 'xag/usd', 'commodity', 'chandi'],
  },
  {
    symbol: 'CL=F',
    name: 'Crude Oil',
    fullName: 'Crude Oil WTI Futures (NYMEX)',
    exchange: 'NYMEX',
    type: 'Commodity',
    keywords: ['crude', 'oil', 'crudeoil', 'wti', 'cl=f', 'cl', 'brent', 'petroleum'],
  },
  {
    symbol: 'NG=F',
    name: 'Natural Gas',
    fullName: 'Natural Gas Futures (NYMEX)',
    exchange: 'NYMEX',
    type: 'Commodity',
    keywords: ['natgas', 'naturalgas', 'gas', 'ng=f'],
  },
  {
    symbol: 'HG=F',
    name: 'Copper',
    fullName: 'Copper Futures (COMEX)',
    exchange: 'COMEX',
    type: 'Commodity',
    keywords: ['copper', 'hg=f', 'metals'],
  },
  {
    symbol: '^NSEI',
    name: 'NIFTY 50',
    fullName: 'NIFTY 50 Benchmark Index',
    exchange: 'NSE',
    type: 'Index',
    keywords: ['nifty', 'nifty50', 'nifty 50', '^nsei', 'nsei', 'nse', 'index', 'india'],
  },
  {
    symbol: '^NSEBANK',
    name: 'NIFTY Bank',
    fullName: 'NIFTY Bank Sector Index',
    exchange: 'NSE',
    type: 'Index',
    keywords: ['banknifty', 'bank nifty', 'niftybank', 'nifty bank', '^nsebank', 'nsebank', 'banking'],
  },
  {
    symbol: 'NIFTY_FIN_SERVICE.NS',
    name: 'FINNIFTY',
    fullName: 'Nifty Financial Services Index',
    exchange: 'NSE',
    type: 'Index',
    keywords: ['finnifty', 'niftyfin', 'nifty fin services', 'financial'],
  },
  {
    symbol: '^NSEMDCP50',
    name: 'NIFTY Midcap 50',
    fullName: 'NIFTY Midcap 50 Index',
    exchange: 'NSE',
    type: 'Index',
    keywords: ['midcap', 'midcpnifty', 'nifty midcap', '^nsemdcp50'],
  },
  {
    symbol: '^BSESN',
    name: 'Sensex',
    fullName: 'S&P BSE SENSEX 30 Index',
    exchange: 'BSE',
    type: 'Index',
    keywords: ['sensex', 'bse', '^bsesn', 'bsesn', 'bse sensex', 'index', 'india'],
  },
  {
    symbol: 'BTC-USD',
    name: 'Bitcoin',
    fullName: 'Bitcoin USD (BTC/USD)',
    exchange: 'Crypto',
    type: 'Crypto',
    keywords: ['btc', 'btcusd', 'bitcoin', 'btc-usd', 'crypto'],
  },
  {
    symbol: 'ETH-USD',
    name: 'Ethereum',
    fullName: 'Ethereum USD (ETH/USD)',
    exchange: 'Crypto',
    type: 'Crypto',
    keywords: ['eth', 'ethusd', 'ethereum', 'eth-usd', 'crypto'],
  },
  {
    symbol: 'SOL-USD',
    name: 'Solana',
    fullName: 'Solana USD (SOL/USD)',
    exchange: 'Crypto',
    type: 'Crypto',
    keywords: ['sol', 'solusd', 'solana', 'sol-usd', 'crypto'],
  },
  {
    symbol: 'USDINR=X',
    name: 'USD/INR',
    fullName: 'USD to Indian Rupee Spot',
    exchange: 'CCY',
    type: 'Currency',
    keywords: ['usdinr', 'usd/inr', 'dollar rupee', 'usdinr=x', 'forex'],
  },
  {
    symbol: 'EURUSD=X',
    name: 'EUR/USD',
    fullName: 'Euro to US Dollar Spot',
    exchange: 'CCY',
    type: 'Currency',
    keywords: ['eurusd', 'eur/usd', 'euro', 'eurusd=x', 'forex'],
  },
  {
    symbol: '^DJI',
    name: 'Dow Jones 30',
    fullName: 'Dow Jones Industrial Average',
    exchange: 'DJI',
    type: 'Index',
    keywords: ['dow', 'dji', 'us30', 'dow jones', '^dji'],
  },
  {
    symbol: '^GSPC',
    name: 'S&P 500',
    fullName: 'S&P 500 Index',
    exchange: 'SNP',
    type: 'Index',
    keywords: ['spx', 'sp500', 's&p', 's&p 500', 'us500', '^gspc'],
  },
  {
    symbol: '^IXIC',
    name: 'Nasdaq',
    fullName: 'NASDAQ Composite Index',
    exchange: 'NASDAQ',
    type: 'Index',
    keywords: ['nasdaq', 'ndx', 'nas100', 'us100', 'qqq', '^ixic'],
  },
  {
    symbol: 'RELIANCE.NS',
    name: 'Reliance',
    fullName: 'Reliance Industries Limited',
    exchange: 'NSE',
    type: 'Equity',
    keywords: ['reliance', 'ril', 'reliance.ns', 'reliance industries'],
  },
  {
    symbol: 'TCS.NS',
    name: 'TCS',
    fullName: 'Tata Consultancy Services Ltd',
    exchange: 'NSE',
    type: 'Equity',
    keywords: ['tcs', 'tcs.ns', 'tata consultancy', 'tata'],
  },
  {
    symbol: 'HDFCBANK.NS',
    name: 'HDFC Bank',
    fullName: 'HDFC Bank Limited',
    exchange: 'NSE',
    type: 'Equity',
    keywords: ['hdfc', 'hdfcbank', 'hdfc bank', 'hdfcbank.ns'],
  },
  {
    symbol: 'ICICIBANK.NS',
    name: 'ICICI Bank',
    fullName: 'ICICI Bank Limited',
    exchange: 'NSE',
    type: 'Equity',
    keywords: ['icici', 'icicibank', 'icici bank', 'icicibank.ns'],
  },
  {
    symbol: 'SBIN.NS',
    name: 'SBI',
    fullName: 'State Bank of India',
    exchange: 'NSE',
    type: 'Equity',
    keywords: ['sbi', 'sbin', 'state bank', 'sbin.ns'],
  },
  {
    symbol: 'INFY.NS',
    name: 'Infosys',
    fullName: 'Infosys Limited',
    exchange: 'NSE',
    type: 'Equity',
    keywords: ['infy', 'infosys', 'infy.ns'],
  },
  {
    symbol: 'BHARTIARTL.NS',
    name: 'Airtel',
    fullName: 'Bharti Airtel Limited',
    exchange: 'NSE',
    type: 'Equity',
    keywords: ['airtel', 'bharti', 'bhartiartl', 'bhartiartl.ns'],
  },
  {
    symbol: 'TATAMOTORS.NS',
    name: 'Tata Motors',
    fullName: 'Tata Motors Limited',
    exchange: 'NSE',
    type: 'Equity',
    keywords: ['tatamotors', 'tata motors', 'tatamotors.ns'],
  },
  {
    symbol: 'TATASTEEL.NS',
    name: 'Tata Steel',
    fullName: 'Tata Steel Limited',
    exchange: 'NSE',
    type: 'Equity',
    keywords: ['tatasteel', 'tata steel', 'tatasteel.ns'],
  },
  {
    symbol: 'ITC.NS',
    name: 'ITC',
    fullName: 'ITC Limited',
    exchange: 'NSE',
    type: 'Equity',
    keywords: ['itc', 'itc.ns'],
  },
  {
    symbol: 'LT.NS',
    name: 'L&T',
    fullName: 'Larsen & Toubro Limited',
    exchange: 'NSE',
    type: 'Equity',
    keywords: ['lt', 'l&t', 'larsen', 'lt.ns'],
  },
  {
    symbol: 'KOTAKBANK.NS',
    name: 'Kotak Bank',
    fullName: 'Kotak Mahindra Bank Ltd',
    exchange: 'NSE',
    type: 'Equity',
    keywords: ['kotak', 'kotakbank', 'kotak bank', 'kotakbank.ns'],
  },
  {
    symbol: 'AXISBANK.NS',
    name: 'Axis Bank',
    fullName: 'Axis Bank Limited',
    exchange: 'NSE',
    type: 'Equity',
    keywords: ['axis', 'axisbank', 'axis bank', 'axisbank.ns'],
  },
  {
    symbol: 'MARUTI.NS',
    name: 'Maruti Suzuki',
    fullName: 'Maruti Suzuki India Limited',
    exchange: 'NSE',
    type: 'Equity',
    keywords: ['maruti', 'maruti suzuki', 'maruti.ns'],
  },
  {
    symbol: 'BAJFINANCE.NS',
    name: 'Bajaj Finance',
    fullName: 'Bajaj Finance Limited',
    exchange: 'NSE',
    type: 'Equity',
    keywords: ['bajfinance', 'bajaj finance', 'bajfinance.ns'],
  },
  {
    symbol: 'ASIANPAINT.NS',
    name: 'Asian Paints',
    fullName: 'Asian Paints Limited',
    exchange: 'NSE',
    type: 'Equity',
    keywords: ['asian paints', 'asianpaint', 'asianpaint.ns'],
  },
  {
    symbol: 'TITAN.NS',
    name: 'Titan',
    fullName: 'Titan Company Limited',
    exchange: 'NSE',
    type: 'Equity',
    keywords: ['titan', 'titan.ns'],
  },
  {
    symbol: 'AAPL',
    name: 'Apple',
    fullName: 'Apple Inc.',
    exchange: 'NASDAQ',
    type: 'Equity',
    keywords: ['aapl', 'apple', 'iphone'],
  },
  {
    symbol: 'MSFT',
    name: 'Microsoft',
    fullName: 'Microsoft Corporation',
    exchange: 'NASDAQ',
    type: 'Equity',
    keywords: ['msft', 'microsoft'],
  },
  {
    symbol: 'NVDA',
    name: 'NVIDIA',
    fullName: 'NVIDIA Corporation',
    exchange: 'NASDAQ',
    type: 'Equity',
    keywords: ['nvda', 'nvidia', 'gpu', 'ai'],
  },
  {
    symbol: 'TSLA',
    name: 'Tesla',
    fullName: 'Tesla, Inc.',
    exchange: 'NASDAQ',
    type: 'Equity',
    keywords: ['tsla', 'tesla'],
  },
  {
    symbol: 'GOOGL',
    name: 'Google',
    fullName: 'Alphabet Inc.',
    exchange: 'NASDAQ',
    type: 'Equity',
    keywords: ['googl', 'goog', 'google'],
  },
  {
    symbol: 'AMZN',
    name: 'Amazon',
    fullName: 'Amazon.com, Inc.',
    exchange: 'NASDAQ',
    type: 'Equity',
    keywords: ['amzn', 'amazon'],
  },
  {
    symbol: 'META',
    name: 'Meta',
    fullName: 'Meta Platforms, Inc.',
    exchange: 'NASDAQ',
    type: 'Equity',
    keywords: ['meta', 'facebook'],
  },
];

export const QUICK_SYMBOLS = CURATED_SEARCH_CATALOG.slice(0, 12).map((item) => ({
  symbol: item.symbol,
  name: item.name,
  fullName: item.fullName,
  exchange: item.exchange,
  type: item.type,
}));

export async function searchSymbols(query, provider = DEFAULT_PROVIDER) {
  const trimmed = String(query || '').trim();
  if (!trimmed) return QUICK_SYMBOLS;

  const qLower = trimmed.toLowerCase();
  const qUpper = trimmed.toUpperCase();
  const qClean = qLower.replace(/[\s\-_/]/g, '');

  // 1. Curated catalog search (friendly name, ticker, full name, aliases)
  const localMatches = CURATED_SEARCH_CATALOG.filter((item) => {
    const symLower = item.symbol.toLowerCase();
    const symClean = symLower.replace(/[\s\-_/]/g, '');
    const nameLower = (item.name || '').toLowerCase();
    const fullLower = (item.fullName || '').toLowerCase();

    if (symLower === qLower || symClean === qClean) return true;
    if (nameLower === qLower) return true;
    if (symLower.includes(qLower) || nameLower.includes(qLower) || fullLower.includes(qLower)) return true;
    return item.keywords.some((kw) => {
      const kwClean = kw.replace(/[\s\-_/]/g, '');
      return kw.includes(qLower) || qLower.includes(kw) || kwClean.includes(qClean) || qClean.includes(kwClean);
    });
  });

  // Sort exact symbol or name matches to front
  localMatches.sort((a, b) => {
    const aExact = a.symbol.toLowerCase() === qLower || a.name.toLowerCase() === qLower || a.keywords.includes(qLower) ? 1 : 0;
    const bExact = b.symbol.toLowerCase() === qLower || b.name.toLowerCase() === qLower || b.keywords.includes(qLower) ? 1 : 0;
    return bExact - aExact;
  });

  // 2. Fetch remote Yahoo results
  let remoteQuery = trimmed;
  const alias = resolveSymbolAlias(trimmed);
  if (alias && alias !== trimmed) {
    remoteQuery = alias;
  }

  let remoteResults = [];
  try {
    const params = new URLSearchParams({
      q: remoteQuery,
      provider,
    });
    const response = await fetch(`/api/search?${params.toString()}`);
    if (response.ok) {
      const payload = await response.json();
      if (Array.isArray(payload.results)) {
        remoteResults = payload.results;
      }
    }
  } catch {
    // Graceful fallback to local matches
  }

  // 3. Merge and deduplicate
  const seen = new Set();
  const results = [];

  for (const item of localMatches) {
    const s = item.symbol.toUpperCase();
    if (!seen.has(s)) {
      seen.add(s);
      results.push({
        symbol: item.symbol,
        name: item.name,
        fullName: item.fullName,
        exchange: item.exchange,
        type: item.type,
      });
    }
  }

  for (const item of remoteResults) {
    const s = String(item.symbol || '').toUpperCase();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    results.push({
      symbol: item.symbol,
      name: getFriendlySymbolName(item.symbol, item.name),
      fullName: item.name !== item.symbol ? item.name : '',
      exchange: item.exchange || '',
      type: item.type || '',
    });
  }

  return results;
}
