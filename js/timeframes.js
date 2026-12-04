/**
 * Shared Timeframes & Custom Intervals Manager (Including Seconds)
 */

const CUSTOM_TF_STORAGE_KEY = 'chartview_custom_timeframes';
const FAVORITE_TF_STORAGE_KEY = 'devansh_favorite_timeframes_v1';

export const QUICK_TIMEFRAMES = ['5s', '15s', '30s', '1m', '5m', '15m', '30m', '1h', '1D', '1W'];

export const STANDARD_TIMEFRAME_GROUPS = [
  {
    group: 'Seconds',
    items: [
      { value: '1s', label: '1 second', code: '1s' },
      { value: '5s', label: '5 seconds', code: '5s' },
      { value: '15s', label: '15 seconds', code: '15s' },
      { value: '30s', label: '30 seconds', code: '30s' },
    ],
  },
  {
    group: 'Minutes',
    items: [
      { value: '1m', label: '1 minute', code: '1m' },
      { value: '2m', label: '2 minutes', code: '2m' },
      { value: '3m', label: '3 minutes', code: '3m' },
      { value: '5m', label: '5 minutes', code: '5m' },
      { value: '10m', label: '10 minutes', code: '10m' },
      { value: '15m', label: '15 minutes', code: '15m' },
      { value: '30m', label: '30 minutes', code: '30m' },
      { value: '45m', label: '45 minutes', code: '45m' },
    ],
  },
  {
    group: 'Hours',
    items: [
      { value: '1h', label: '1 hour', code: '1h' },
      { value: '2h', label: '2 hours', code: '2h' },
      { value: '3h', label: '3 hours', code: '3h' },
      { value: '4h', label: '4 hours', code: '4h' },
    ],
  },
  {
    group: 'Days & Above',
    items: [
      { value: '1d', label: '1 day', code: '1D' },
      { value: '1wk', label: '1 week', code: '1W' },
      { value: '1mo', label: '1 month', code: '1M' },
      { value: '3mo', label: '3 months', code: '3M' },
      { value: '6mo', label: '6 months', code: '6M' },
      { value: '12mo', label: '12 months', code: '1Y' },
    ],
  },
];

const STANDARD_VALUE_SET = new Set(
  STANDARD_TIMEFRAME_GROUPS.flatMap((g) => g.items.map((i) => i.value))
);

export const CUSTOM_UNITS = [
  { value: 's', label: 'Seconds', max: 60 },
  { value: 'm', label: 'Minutes', max: 240 },
  { value: 'h', label: 'Hours', max: 24 },
  { value: 'd', label: 'Days', max: 30 },
  { value: 'wk', label: 'Weeks', max: 52 },
  { value: 'mo', label: 'Months', max: 12 },
];

export function formatTimeframeCode(tf) {
  if (!tf) return '';
  if (tf === 'chart') return 'Chart';
  if (tf === '12mo') return '1Y';
  const match = /^(\d+)(s|m|h|d|wk|mo)$/i.exec(String(tf).trim());
  if (!match) return tf;
  const count = match[1];
  const unit = match[2].toLowerCase();
  if (unit === 's') return `${count}s`;
  if (unit === 'm') return `${count}m`;
  if (unit === 'h') return `${count}h`;
  if (unit === 'd') return `${count}D`;
  if (unit === 'wk') return `${count}W`;
  if (unit === 'mo') return `${count}M`;
  return `${count}${unit}`;
}

export function formatTimeframeLabel(tf) {
  for (const g of STANDARD_TIMEFRAME_GROUPS) {
    const found = g.items.find((i) => i.value === tf);
    if (found) return found.label;
  }
  const match = /^(\d+)(s|m|h|d|wk|mo)$/i.exec(String(tf).trim());
  if (!match) return tf;
  const n = Number(match[1]);
  const unit = match[2].toLowerCase();
  const names = {
    s: n === 1 ? 'second' : 'seconds',
    m: n === 1 ? 'minute' : 'minutes',
    h: n === 1 ? 'hour' : 'hours',
    d: n === 1 ? 'day' : 'days',
    wk: n === 1 ? 'week' : 'weeks',
    mo: n === 1 ? 'month' : 'months',
  };
  return `${n} ${names[unit] || unit}`;
}

export function isIntradayTimeframe(tf) {
  return /^(\d+)(s|m|h)$/i.test(String(tf || '').trim());
}

export function getStepSeconds(tf) {
  const match = /^(\d+)(s|m|h|d|wk|mo)$/i.exec(String(tf || '').trim());
  if (!match) return 86400;
  const n = Number(match[1]);
  const unit = match[2].toLowerCase();
  if (unit === 's') return n;
  if (unit === 'm') return n * 60;
  if (unit === 'h') return n * 3600;
  if (unit === 'd') return n * 86400;
  if (unit === 'wk') return n * 604800;
  return n * 2592000;
}

export function getCustomTimeframes() {
  try {
    const raw = localStorage.getItem(CUSTOM_TF_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((tf) => typeof tf === 'string' && /^(\d{1,3})(s|m|h|d|wk|mo)$/.test(tf));
  } catch {
    return [];
  }
}

export function addCustomTimeframe(rawCount, rawUnit) {
  const count = Math.floor(Number(rawCount));
  const unit = String(rawUnit || 'm').toLowerCase();
  const unitDef = CUSTOM_UNITS.find((u) => u.value === unit);
  if (!unitDef || !Number.isFinite(count) || count < 1 || count > unitDef.max) {
    return { ok: false, error: `Enter a value between 1 and ${unitDef?.max || 240}` };
  }

  const value = `${count}${unit}`;
  if (STANDARD_VALUE_SET.has(value)) {
    return { ok: true, value, alreadyExists: true };
  }

  const existing = getCustomTimeframes();
  if (!existing.includes(value)) {
    existing.push(value);
    try {
      localStorage.setItem(CUSTOM_TF_STORAGE_KEY, JSON.stringify(existing));
    } catch {
      // Ignore storage errors
    }
  }
  return { ok: true, value };
}

export function removeCustomTimeframe(value) {
  const next = getCustomTimeframes().filter((item) => item !== value);
  try {
    localStorage.setItem(CUSTOM_TF_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

export function getFavoriteTimeframes() {
  try {
    const raw = localStorage.getItem(FAVORITE_TF_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((tf) => typeof tf === 'string' && tf.trim().length > 0);
  } catch {
    return [];
  }
}

export function toggleFavoriteTimeframe(tf) {
  const list = getFavoriteTimeframes();
  const idx = list.indexOf(tf);
  if (idx >= 0) {
    list.splice(idx, 1);
  } else {
    list.push(tf);
  }
  try {
    localStorage.setItem(FAVORITE_TF_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage errors
  }
  return list;
}

export function getIndicatorTimeframeOptions() {
  const options = [{ value: 'chart', label: 'Chart (Same as chart)' }];
  for (const group of STANDARD_TIMEFRAME_GROUPS) {
    for (const item of group.items) {
      options.push({
        value: item.value,
        label: `${item.label} (${item.code})`,
      });
    }
  }
  for (const custom of getCustomTimeframes()) {
    options.push({
      value: custom,
      label: `${formatTimeframeLabel(custom)} (${formatTimeframeCode(custom)}) — Custom`,
    });
  }
  return options;
}
