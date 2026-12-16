/**
 * Pure Formatting & Bar-Lookup Helpers shared across Chart modules
 */
import { isIntradayTimeframe } from './timeframes.js';

export function getLineStyleEnum(styleStr) {
  const ls = window.LightweightCharts?.LineStyle;
  if (!ls) return 0;
  if (styleStr === 'dotted') return ls.Dotted;
  if (styleStr === 'dashed') return ls.Dashed;
  return ls.Solid;
}

export function formatRealTimestamp(unixSeconds, isIntraday, compact = false) {
  if (!Number.isFinite(unixSeconds)) return '';
  const date = new Date(unixSeconds * 1000);
  if (isIntraday) {
    if (compact) {
      return date.toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
    }
    return date.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }
  return date.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: compact ? '2-digit' : 'numeric',
  });
}

export function findNearestBarByRealTime(pane, targetRealTime) {
  const bars = pane?.renderedBars;
  if (!bars || bars.length === 0 || !Number.isFinite(targetRealTime)) return null;
  let lo = 0;
  let hi = bars.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const rt = pane.realTimeMap.get(bars[mid].time) ?? bars[mid].realTime ?? bars[mid].time;
    if (rt < targetRealTime) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0) {
    const rtCur = pane.realTimeMap.get(bars[lo].time) ?? bars[lo].realTime ?? bars[lo].time;
    const rtPrev = pane.realTimeMap.get(bars[lo - 1].time) ?? bars[lo - 1].realTime ?? bars[lo - 1].time;
    if (Math.abs(targetRealTime - rtPrev) < Math.abs(rtCur - targetRealTime)) {
      return bars[lo - 1];
    }
  }
  return bars[lo];
}

export function filterCandlesByExtendedHours(candles, sessionCfg, interval) {
  if (!Array.isArray(candles) || candles.length === 0) return [];
  if (!isIntradayTimeframe(interval)) return candles;
  const showPre = Boolean(sessionCfg?.showPreMarket);
  const showPost = Boolean(sessionCfg?.showAfterMarket);
  if (showPre && showPost) return candles;
  const filtered = candles.filter((c) => {
    const phase = c.sessionPhase || 'regular';
    if (phase === 'pre') return showPre;
    if (phase === 'post') return showPost;
    return true;
  });
  return filtered.length > 0 ? filtered : candles;
}
