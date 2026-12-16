/**
 * Shared Renko Brick Sizing Configuration & Helpers for All Renko Indicators
 */

import { RENKO_AUTO_PRESETS } from '../../chart/chartTypes.js';

export const VALID_RENKO_BOX_MODES = new Set([
  'chart',
  'atr',
  'auto_vol',
  'dr_devendra',
  'fixed',
  'pct_ltp',
  'pct_compounding',
]);

export const RENKO_BOX_DEFAULT_PARAMS = {
  renkoBoxMode: 'chart',
  renkoAutoPreset: 'intraday',
  renkoBricksPerDay: 14,
  renkoDevendraDivisor: 12,
  renkoAtrLength: 5,
  renkoFixedBoxSize: 50,
  renkoPctValue: 0.25,
};

export function createRenkoSizingSchema({ showWhenSourceKey = null, showWhenSourceVal = null } = {}) {
  const wrapCond = (cond) => {
    if (!showWhenSourceKey) return cond;
    if (!cond) return { key: showWhenSourceKey, equals: showWhenSourceVal };
    return { ...cond, and: { key: showWhenSourceKey, equals: showWhenSourceVal } };
  };

  return [
    {
      key: 'renkoBoxMode',
      label: 'Renko Brick Method',
      type: 'select',
      tab: 'Inputs',
      showWhen: showWhenSourceKey ? { key: showWhenSourceKey, equals: showWhenSourceVal } : undefined,
      options: [
        { value: 'chart', label: 'Same as Chart Renko (Auto Sync)' },
        { value: 'auto_vol', label: 'Auto Volatility (Daily ATR)' },
        { value: 'dr_devendra', label: 'Dr. Devendra Brick Size' },
        { value: 'atr', label: 'ATR' },
        { value: 'fixed', label: 'Fixed Size' },
        { value: 'pct_ltp', label: 'Percentage (LTP)' },
        { value: 'pct_compounding', label: 'Percentage (Compounding)' },
      ],
    },
    {
      key: 'renkoAutoPreset',
      label: 'Auto Style Preset',
      type: 'select',
      tab: 'Inputs',
      showWhen: wrapCond({ key: 'renkoBoxMode', equals: 'auto_vol' }),
      options: [
        { value: 'scalp', label: 'Scalp (Fast · 24/day)' },
        { value: 'intraday', label: 'Intraday (Balanced · 14/day)' },
        { value: 'swing', label: 'Swing (Trend · 6/day)' },
        { value: 'custom', label: 'Custom Bricks / Day' },
      ],
    },
    {
      key: 'renkoBricksPerDay',
      label: 'Target Bricks / Day',
      type: 'number',
      min: 2,
      max: 120,
      step: 1,
      tab: 'Inputs',
      showWhen: wrapCond({ key: 'renkoBoxMode', equals: 'auto_vol' }),
    },
    {
      key: 'renkoDevendraDivisor',
      label: 'Dr. Devendra Divisor (Default 12)',
      type: 'number',
      min: 1,
      max: 200,
      step: 'any',
      tab: 'Inputs',
      showWhen: wrapCond({ key: 'renkoBoxMode', equals: 'dr_devendra' }),
    },
    {
      key: 'renkoAtrLength',
      label: 'Renko ATR Length',
      type: 'number',
      min: 1,
      max: 100,
      step: 1,
      tab: 'Inputs',
      showWhen: wrapCond({ key: 'renkoBoxMode', equals: 'atr' }),
    },
    {
      key: 'renkoFixedBoxSize',
      label: 'Renko Fixed Brick Size',
      type: 'number',
      min: 0.01,
      max: 100000,
      step: 'any',
      tab: 'Inputs',
      showWhen: wrapCond({ key: 'renkoBoxMode', equals: 'fixed' }),
    },
    {
      key: 'renkoPctValue',
      label: 'Renko Percentage (%)',
      type: 'number',
      min: 0.02,
      max: 50,
      step: 0.05,
      tab: 'Inputs',
      showWhen: wrapCond({ key: 'renkoBoxMode', in: ['pct_ltp', 'pct_compounding'] }),
    },
  ];
}

export function extractRenkoOpts(params = {}) {
  const boxMode = VALID_RENKO_BOX_MODES.has(params.renkoBoxMode) ? params.renkoBoxMode : 'chart';
  const autoPreset = params.renkoAutoPreset || 'intraday';
  const defaultPresetVal = RENKO_AUTO_PRESETS[autoPreset] || 14;
  const rawBricks = Number(params.renkoBricksPerDay);
  const autoBricksPerDay =
    autoPreset === 'custom'
      ? Math.max(2, Math.min(120, Number.isFinite(rawBricks) && rawBricks > 0 ? rawBricks : 14))
      : Number.isFinite(rawBricks) && rawBricks >= 2 && rawBricks <= 120
        ? rawBricks
        : defaultPresetVal;

  const rawDiv = Number(params.renkoDevendraDivisor);
  const devendraDivisor =
    Number.isFinite(rawDiv) && rawDiv >= 1 && rawDiv <= 200 ? rawDiv : 12;

  return {
    boxMode,
    autoPreset,
    autoBricksPerDay,
    devendraDivisor,
    atrLength: Math.max(1, Number(params.renkoAtrLength ?? 5)),
    fixedBoxSize: Math.max(0.01, Number(params.renkoFixedBoxSize ?? 50)),
    pctValue: Math.max(0.02, Math.min(50, Number(params.renkoPctValue ?? 0.25))),
  };
}

export function buildResolvedRenkoInfo(renkoOpts, renkoResult) {
  const isSyncedToChart = renkoOpts?.boxMode === 'chart';
  return {
    ...(renkoOpts || {}),
    boxMode: renkoResult?.boxMode || renkoOpts?.boxMode || 'atr',
    atrLength: renkoResult?.atrLength ?? renkoOpts?.atrLength ?? 5,
    pctValue: renkoResult?.pctValue ?? renkoOpts?.pctValue ?? 0.25,
    autoPreset: renkoResult?.autoPreset || renkoOpts?.autoPreset || 'intraday',
    autoBricksPerDay: renkoResult?.autoBricksPerDay ?? renkoOpts?.autoBricksPerDay ?? 14,
    devendraDivisor: renkoResult?.devendraDivisor ?? renkoOpts?.devendraDivisor ?? 12,
    devendraAtr6h: renkoResult?.devendraAtr6h || 0,
    boxSize: renkoResult?.boxSize || 0,
    atrValue: renkoResult?.atrValue || 0,
    dailyVol: renkoResult?.dailyVol || 0,
    isSyncedToChart,
  };
}

/**
 * Projects Renko-calculated points onto displayBars (Renko or Candlesticks).
 * When multiple display Renko bricks share the same candle timestamp (e.g. market
 * open gap or fast surge), maps proportionally across matching sourcePoints instead
 * of jumping directly to the final brick of that timestamp.
 */
export function projectRenkoPointsToBars(sourcePoints, displayBars, mapFn) {
  if (
    !Array.isArray(sourcePoints) ||
    sourcePoints.length === 0 ||
    !Array.isArray(displayBars) ||
    displayBars.length === 0
  ) {
    return [];
  }

  const out = [];
  let prevEnd = -1;
  let currEnd = -1;
  let i = 0;

  while (i < displayBars.length) {
    const rt = displayBars[i].realTime ?? displayBars[i].time;
    let j = i;
    while (
      j + 1 < displayBars.length &&
      (displayBars[j + 1].realTime ?? displayBars[j + 1].time) === rt
    ) {
      j++;
    }

    while (
      prevEnd + 1 < sourcePoints.length &&
      (sourcePoints[prevEnd + 1].realTime ?? sourcePoints[prevEnd + 1].time) < rt
    ) {
      prevEnd++;
    }
    if (currEnd < prevEnd) currEnd = prevEnd;
    while (
      currEnd + 1 < sourcePoints.length &&
      (sourcePoints[currEnd + 1].realTime ?? sourcePoints[currEnd + 1].time) <= rt
    ) {
      currEnd++;
    }

    const groupLen = j - i + 1;
    const newCount = currEnd - prevEnd;

    for (let k = 0; k < groupLen; k++) {
      const bar = displayBars[i + k];
      let srcIdx;
      if (newCount > 0) {
        if (groupLen === 1) {
          srcIdx = currEnd;
        } else {
          const rel = Math.round((k / (groupLen - 1)) * (newCount - 1));
          srcIdx = Math.min(currEnd, prevEnd + 1 + rel);
        }
      } else {
        srcIdx = currEnd;
      }
      if (srcIdx < 0) continue;
      const src = sourcePoints[srcIdx];
      out.push(
        mapFn
          ? mapFn(src, bar)
          : { ...src, time: bar.time, realTime: rt }
      );
    }

    prevEnd = currEnd;
    i = j + 1;
  }

  return out;
}
