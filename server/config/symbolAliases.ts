export const SYMBOL_ALIASES: Record<string, string> = {
  // Commodities
  XAUUSD: 'GC=F',
  XAU: 'GC=F',
  GOLD: 'GC=F',
  GC: 'GC=F',
  XAGUSD: 'SI=F',
  XAG: 'SI=F',
  SILVER: 'SI=F',
  SI: 'SI=F',
  CRUDE: 'CL=F',
  CRUDEOIL: 'CL=F',
  WTI: 'CL=F',
  OIL: 'CL=F',
  CL: 'CL=F',
  NATGAS: 'NG=F',
  NATURALGAS: 'NG=F',
  GAS: 'NG=F',
  COPPER: 'HG=F',

  // Indices
  NIFTY: '^NSEI',
  NIFTY50: '^NSEI',
  NSEI: '^NSEI',
  BANKNIFTY: '^NSEBANK',
  NIFTYBANK: '^NSEBANK',
  NSEBANK: '^NSEBANK',
  FINNIFTY: 'NIFTY_FIN_SERVICE.NS',
  MIDCPNIFTY: '^NSEMDCP50',
  SENSEX: '^BSESN',
  BSESN: '^BSESN',
  BSE: '^BSESN',
  DOW: '^DJI',
  DJI: '^DJI',
  US30: '^DJI',
  SPX: '^GSPC',
  SP500: '^GSPC',
  US500: '^GSPC',
  NASDAQ: '^IXIC',
  NDX: '^IXIC',
  NAS100: '^IXIC',
  US100: '^IXIC',

  // Crypto
  BTC: 'BTC-USD',
  BTCUSD: 'BTC-USD',
  BITCOIN: 'BTC-USD',
  ETH: 'ETH-USD',
  ETHUSD: 'ETH-USD',
  ETHEREUM: 'ETH-USD',
  SOL: 'SOL-USD',
  SOLUSD: 'SOL-USD',
  SOLANA: 'SOL-USD',

  // Currencies
  USDINR: 'USDINR=X',
  EURUSD: 'EURUSD=X',
  GBPUSD: 'GBPUSD=X',

  // Indian Stocks
  RELIANCE: 'RELIANCE.NS',
  RIL: 'RELIANCE.NS',
  TCS: 'TCS.NS',
  HDFCBANK: 'HDFCBANK.NS',
  HDFC: 'HDFCBANK.NS',
  ICICIBANK: 'ICICIBANK.NS',
  ICICI: 'ICICIBANK.NS',
  SBIN: 'SBIN.NS',
  SBI: 'SBIN.NS',
  INFY: 'INFY.NS',
  INFOSYS: 'INFY.NS',
  BHARTIARTL: 'BHARTIARTL.NS',
  AIRTEL: 'BHARTIARTL.NS',
  TATAMOTORS: 'TATAMOTORS.NS',
  TATASTEEL: 'TATASTEEL.NS',
  ITC: 'ITC.NS',
  KOTAKBANK: 'KOTAKBANK.NS',
  KOTAK: 'KOTAKBANK.NS',
  LT: 'LT.NS',
  LARSEN: 'LT.NS',
  AXISBANK: 'AXISBANK.NS',
  AXIS: 'AXISBANK.NS',
  MARUTI: 'MARUTI.NS',
  BAJFINANCE: 'BAJFINANCE.NS',
  ASIANPAINT: 'ASIANPAINT.NS',
  TITAN: 'TITAN.NS',

  // US Stocks
  APPLE: 'AAPL',
  MICROSOFT: 'MSFT',
  NVIDIA: 'NVDA',
  TESLA: 'TSLA',
  GOOGLE: 'GOOGL',
  ALPHABET: 'GOOGL',
  AMAZON: 'AMZN',
  META: 'META',
};

export function resolveSymbolAlias(sym: string): string {
  if (!sym) return '';
  const clean = String(sym).trim().toUpperCase();
  if (SYMBOL_ALIASES[clean]) return SYMBOL_ALIASES[clean];
  const noSpace = clean.replace(/[\s\-_/]/g, '');
  if (SYMBOL_ALIASES[noSpace]) return SYMBOL_ALIASES[noSpace];
  return sym.trim();
}
