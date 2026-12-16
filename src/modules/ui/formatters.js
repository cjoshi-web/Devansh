export function formatPrice(value) {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  const decimals = abs >= 100 ? 2 : abs >= 1 ? 2 : 4;
  return value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function getCandlePointsDisplay(bar) {
  if (!bar || !Number.isFinite(bar.open) || !Number.isFinite(bar.close)) return null;
  const isUp = bar.close >= bar.open;
  const bodyDiff = bar.close - bar.open;
  const high = Number.isFinite(bar.high) ? bar.high : Math.max(bar.open, bar.close);
  const low = Number.isFinite(bar.low) ? bar.low : Math.min(bar.open, bar.close);
  const rangePts = Math.max(0, high - low);
  const isBox = Math.abs(rangePts - Math.abs(bodyDiff)) < 1e-6;
  const sign = bodyDiff >= 0 ? '+' : '';
  const text = isBox
    ? `${sign}${formatPrice(bodyDiff)} pts`
    : `${formatPrice(rangePts)} pts (${sign}${formatPrice(bodyDiff)})`;
  return {
    isUp,
    cls: isUp ? 'candle-pts-up' : 'candle-pts-down',
    rangePts,
    bodyDiff,
    text,
  };
}
