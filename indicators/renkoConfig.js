/**
 * Shared Renko Brick Sizing Configuration & Helpers for All Renko Indicators
 */

import { RENKO_AUTO_PRESETS } from '../js/chartTypes.js';

export const VALID_RENKO_BOX_MODES = new Set([
  'atr',
  'auto_vol',
  'fixed',
  'pct_ltp',
  'pct_compounding',
]);

export const RENKO_BOX_DEFAULT_PARAMS = {
  renkoBoxMode: 'atr',
  renkoAutoPreset: 'intraday',
  renkoBricksPerDay: 14,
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
        { value: 'auto_vol', label: 'Auto Volatility (Daily ATR)' },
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
  const boxMode = VALID_RENKO_BOX_MODES.has(params.renkoBoxMode) ? params.renkoBoxMode : 'atr';
  const autoPreset = params.renkoAutoPreset || 'intraday';
  const defaultPresetVal = RENKO_AUTO_PRESETS[autoPreset] || 14;
  const rawBricks = Number(params.renkoBricksPerDay);
  const autoBricksPerDay =
    autoPreset === 'custom'
      ? Math.max(2, Math.min(120, Number.isFinite(rawBricks) && rawBricks > 0 ? rawBricks : 14))
      : Number.isFinite(rawBricks) && rawBricks >= 2 && rawBricks <= 120
        ? rawBricks
        : defaultPresetVal;

  return {
    boxMode,
    autoPreset,
    autoBricksPerDay,
    atrLength: Math.max(1, Number(params.renkoAtrLength ?? 5)),
    fixedBoxSize: Math.max(0.01, Number(params.renkoFixedBoxSize ?? 50)),
    pctValue: Math.max(0.02, Math.min(50, Number(params.renkoPctValue ?? 0.25))),
  };
}
