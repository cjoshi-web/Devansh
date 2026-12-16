export const PORT = Number(process.env.PORT) || 3000;
export const IS_PROD = process.env.NODE_ENV === 'production';

export const ALLOWED_RANGES = new Set([
  '1d',
  '5d',
  '1mo',
  '3mo',
  '6mo',
  '1y',
  '2y',
  '5y',
  '10y',
  'max',
]);

export const DEFAULT_RANGE_BY_INTERVAL: Record<string, string> = {
  '1m': '5d',
  '2m': '1mo',
  '5m': '1mo',
  '15m': '1mo',
  '30m': '1mo',
  '60m': '6mo',
  '1h': '6mo',
  '1d': '5y',
  '1wk': '10y',
  '1mo': 'max',
};

export const SYMBOL_REGEX = /^[A-Za-z0-9.^=\-_]{1,30}$/;
export const INTERVAL_REGEX = /^(\d{1,3})(m|h|d|wk|mo)$/;

export const YAHOO_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  Accept: 'application/json',
};

export const YAHOO_HOSTS = [
  'https://query1.finance.yahoo.com',
  'https://query2.finance.yahoo.com',
];
