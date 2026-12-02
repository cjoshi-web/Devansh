/**
 * Renko Shadow Brick & Flip Projection (Overlay on Renko & Candlesticks)
 *
 * Draws two dotted 4-sided "Shadow Bricks" ahead of the live bar/brick plus
 * exact horizontal trigger price lines:
 *   1. Next Continuation Shadow Brick (exact price where the next trend brick forms)
 *   2. 2x Reversal Flip Shadow Brick (exact price where Renko flips color — ideal for Trailing SL)
 *   3. Optional historical Trailing 2-Brick Reversal Step Line
 */

import { getIndicatorTimeframeOptions } from '../js/timeframes.js';

function hexToRgba(hex, alpha) {
  const clean = String(hex || '#089981').replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return `rgba(8, 153, 129, ${alpha})`;
  return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
}

function formatCompactPrice(val) {
  if (!Number.isFinite(val)) return '';
  const abs = Math.abs(val);
  const decimals = abs >= 100 ? 1 : abs >= 1 ? 2 : 4;
  return val.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function computeShadowStates(sourceBricks, boxMode, boxSize, pctValue) {
  const safeBox = Math.max(0.0001, Number(boxSize) || 1);
  const pctFrac = Math.max(0.0002, Math.min(0.5, (Number(pctValue) || 0.25) / 100));
  const isComp = boxMode === 'pct_compounding';

  return sourceBricks.map((b) => {
    const dir = b.close >= b.open ? 1 : -1;
    const brickLow = Math.min(b.open, b.close);
    const brickHigh = Math.max(b.open, b.close);

    let contLevel;
    let flipLevel;
    if (dir === 1) {
      contLevel = isComp ? brickHigh * (1 + pctFrac) : brickHigh + safeBox;
      flipLevel = isComp ? brickLow * (1 - pctFrac) : brickLow - safeBox;
    } else {
      contLevel = isComp ? brickLow * (1 - pctFrac) : brickLow - safeBox;
      flipLevel = isComp ? brickHigh * (1 + pctFrac) : brickHigh + safeBox;
    }

    return {
      time: b.time,
      realTime: b.realTime ?? b.time,
      dir,
      brickLow,
      brickHigh,
      contLevel,
      flipLevel,
    };
  });
}

function projectStatesToBars(states, displayBars) {
  if (!states.length || !displayBars.length) return [];
  const out = [];
  let p = -1;
  for (const bar of displayBars) {
    const rt = bar.realTime ?? bar.time;
    while (p + 1 < states.length && states[p + 1].realTime <= rt) p++;
    if (p < 0) continue;
    out.push({
      time: bar.time,
      dir: states[p].dir,
      value: states[p].flipLevel,
      contLevel: states[p].contLevel,
      flipLevel: states[p].flipLevel,
    });
  }
  return out;
}

export const renkoShadowBrickIndicator = {
  id: 'renko_shadow_brick',
  name: 'Renko Shadow Brick & Flip Projection',
  shortName: 'Shadow Brick',
  category: 'Renko & Volatility',
  description: 'Dotted Next-Brick & 2x Reversal Shadow Bricks + Trailing SL trigger levels on Renko & Candlesticks',
  defaultParams: {
    timeframe: 'chart',
    renkoBoxMode: 'atr',
    renkoAtrLength: 5,
    renkoFixedBoxSize: 50,
    renkoPctValue: 0.25,
    showShadowBoxes: true,
    showPullbackZone: true,
    showPriceLines: true,
    showTrailingSL: false,
    shadowWidthPx: 58,
    contColor: '#089981',
    flipColor: '#f23645',
    pullbackColor: '#f59e0b',
  },
  paramSchema: [
    {
      key: 'timeframe',
      label: 'Timeframe (Renko Base)',
      type: 'timeframe',
      tab: 'Inputs',
      options: getIndicatorTimeframeOptions,
    },
    {
      key: 'renkoBoxMode',
      label: 'Renko Brick Method',
      type: 'select',
      tab: 'Inputs',
      options: [
        { value: 'atr', label: 'ATR' },
        { value: 'fixed', label: 'Fixed Size' },
        { value: 'pct_ltp', label: 'Percentage (LTP)' },
        { value: 'pct_compounding', label: 'Percentage (Compounding)' },
      ],
    },
    {
      key: 'renkoAtrLength',
      label: 'Renko ATR Length',
      type: 'number',
      min: 1,
      max: 100,
      step: 1,
      tab: 'Inputs',
      showWhen: { key: 'renkoBoxMode', equals: 'atr' },
    },
    {
      key: 'renkoFixedBoxSize',
      label: 'Renko Fixed Brick Size',
      type: 'number',
      min: 0.01,
      max: 100000,
      step: 'any',
      tab: 'Inputs',
      showWhen: { key: 'renkoBoxMode', equals: 'fixed' },
    },
    {
      key: 'renkoPctValue',
      label: 'Renko Percentage (%)',
      type: 'number',
      min: 0.02,
      max: 50,
      step: 0.05,
      tab: 'Inputs',
      showWhen: { key: 'renkoBoxMode', in: ['pct_ltp', 'pct_compounding'] },
    },
    {
      key: 'shadowWidthPx',
      label: 'Shadow Brick Width (px)',
      type: 'number',
      min: 30,
      max: 120,
      step: 2,
      tab: 'Inputs',
    },
    {
      key: 'showShadowBoxes',
      label: 'Show Dotted Shadow Brick Boxes',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showPullbackZone',
      label: 'Show 1-Brick Pullback Buffer Zone',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showPriceLines',
      label: 'Show Next Brick & 2x Flip Trigger Lines',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showTrailingSL',
      label: 'Show Historical Trailing 2x Flip Line',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'contColor',
      label: 'Next Brick Shadow Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'flipColor',
      label: '2x Reversal Flip Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'pullbackColor',
      label: '1-Brick Pullback Buffer Color',
      type: 'color',
      tab: 'Style',
    },
  ],

  calculate(displayBars, params = {}, context = {}) {
    if (!Array.isArray(displayBars) || displayBars.length === 0) {
      return { lines: [], markers: [], zones: [], priceLines: [], legendMap: new Map(), latestSummary: null };
    }

    const tf = params.timeframe || 'chart';
    const validModes = new Set(['atr', 'fixed', 'pct_ltp', 'pct_compounding']);
    const boxMode = validModes.has(params.renkoBoxMode) ? params.renkoBoxMode : 'atr';
    const renkoOpts = {
      boxMode,
      atrLength: Math.max(1, Number(params.renkoAtrLength ?? 5)),
      fixedBoxSize: Math.max(0.01, Number(params.renkoFixedBoxSize ?? 50)),
      pctValue: Math.max(0.02, Math.min(50, Number(params.renkoPctValue ?? 0.25))),
    };

    const renkoResult =
      typeof context.buildRenkoForIndicator === 'function'
        ? context.buildRenkoForIndicator(tf, renkoOpts)
        : { bars: context.renkoBars || [], boxSize: 0, atrValue: 0 };

    const sourceBricks = renkoResult?.bars || [];
    if (!Array.isArray(sourceBricks) || sourceBricks.length === 0) {
      return {
        lines: [],
        markers: [],
        zones: [],
        priceLines: [],
        legendMap: new Map(),
        latestSummary: null,
        renkoInfo: { ...renkoOpts, boxSize: 0, atrValue: 0 },
      };
    }

    const showShadowBoxes = params.showShadowBoxes !== false;
    const showPullbackZone = params.showPullbackZone !== false;
    const showPriceLines = params.showPriceLines !== false;
    const showTrailingSL = Boolean(params.showTrailingSL);
    const widthPx = Math.max(30, Math.min(120, Number(params.shadowWidthPx ?? 58)));

    const contColor = params.contColor || '#089981';
    const flipColor = params.flipColor || '#f23645';
    const pullbackColor = params.pullbackColor || '#f59e0b';

    const states = computeShadowStates(
      sourceBricks,
      renkoOpts.boxMode,
      renkoResult.boxSize,
      renkoOpts.pctValue
    );

    const isDirectMatch =
      tf === 'chart' &&
      context.chartType === 'renko' &&
      sourceBricks.length === displayBars.length &&
      sourceBricks[0]?.time === displayBars[0]?.time &&
      sourceBricks.at(-1)?.close === displayBars.at(-1)?.close;

    const projected = isDirectMatch
      ? states.map((s) => ({
          time: s.time,
          dir: s.dir,
          value: s.flipLevel,
          contLevel: s.contLevel,
          flipLevel: s.flipLevel,
        }))
      : projectStatesToBars(states, displayBars);

    const lines = [];
    const legendMap = new Map();

    let seg = null;
    let activeDir = null;
    for (const pt of projected) {
      if (activeDir !== pt.dir) {
        if (showTrailingSL && seg && seg.data.length > 0) lines.push(seg);
        if (showTrailingSL) {
          seg = {
            id: `shadow-trail-${lines.length}`,
            color: pt.dir === 1 ? flipColor : contColor,
            lineWidth: 2,
            lineType: 1,
            lineStyle: 2,
            lastValueVisible: false,
            data: [],
          };
        }
        activeDir = pt.dir;
      }
      if (showTrailingSL && seg) {
        seg.data.push({ time: pt.time, value: pt.flipLevel });
      }
      legendMap.set(pt.time, {
        value: pt.flipLevel,
        direction: pt.dir,
        contLevel: pt.contLevel,
        flipLevel: pt.flipLevel,
        displayText: `Next ${formatCompactPrice(pt.contLevel)} · Flip ${formatCompactPrice(pt.flipLevel)}`,
      });
    }
    if (showTrailingSL && seg && seg.data.length > 0) lines.push(seg);

    const last = states.at(-1);
    const lastBarTime = displayBars[displayBars.length - 1].time;
    const zones = [];
    const priceLines = [];

    if (last) {
      const isBull = last.dir === 1;
      const nextColor = isBull ? contColor : flipColor;
      const revColor = isBull ? flipColor : contColor;

      if (showShadowBoxes) {
        // 1. Next Continuation Shadow Brick
        const nextTop = isBull ? last.contLevel : last.brickLow;
        const nextBot = isBull ? last.brickHigh : last.contLevel;
        zones.push({
          isShadowBox: true,
          gapPx: 10,
          widthPx,
          x1: lastBarTime,
          pTop: nextTop,
          pBot: nextBot,
          pMid: (nextTop + nextBot) / 2,
          fillColor: hexToRgba(nextColor, 0.12),
          lineColor: hexToRgba(nextColor, 0.9),
          lineWidth: 1.5,
          dashed: true,
          showBorder: true,
          label: isBull ? 'Next ↑' : 'Next ↓',
          labelPos: 'center',
          labelColor: nextColor,
        });

        // 2. Optional 1-Brick Pullback Buffer (middle brick before flip)
        if (showPullbackZone) {
          zones.push({
            isShadowBox: true,
            gapPx: 10,
            widthPx,
            x1: lastBarTime,
            pTop: last.brickHigh,
            pBot: last.brickLow,
            pMid: (last.brickHigh + last.brickLow) / 2,
            fillColor: hexToRgba(pullbackColor, 0.08),
            lineColor: hexToRgba(pullbackColor, 0.65),
            lineWidth: 1,
            dashed: true,
            showBorder: true,
            label: '1x Zone',
            labelPos: 'center',
            labelColor: pullbackColor,
          });
        }

        // 3. 2x Reversal Flip Shadow Brick (the actual color-change trigger brick)
        const flipTop = isBull ? last.brickLow : last.flipLevel;
        const flipBot = isBull ? last.flipLevel : last.brickHigh;
        zones.push({
          isShadowBox: true,
          gapPx: 10,
          widthPx,
          x1: lastBarTime,
          pTop: flipTop,
          pBot: flipBot,
          pMid: (flipTop + flipBot) / 2,
          fillColor: hexToRgba(revColor, 0.14),
          lineColor: hexToRgba(revColor, 0.92),
          lineWidth: 1.5,
          dashed: true,
          showBorder: true,
          label: isBull ? 'Flip ↓ 2x' : 'Flip ↑ 2x',
          labelPos: 'center',
          labelColor: revColor,
        });
      }

      if (showPriceLines) {
        priceLines.push({
          price: last.contLevel,
          color: nextColor,
          lineWidth: 1,
          lineStyle: 1, // Dotted
          axisLabelVisible: true,
          title: isBull ? 'Next Brick ↑' : 'Next Brick ↓',
        });
        priceLines.push({
          price: last.flipLevel,
          color: revColor,
          lineWidth: 2,
          lineStyle: 2, // Dashed
          axisLabelVisible: true,
          title: isBull ? 'Flip SL ↓ (2x)' : 'Flip SL ↑ (2x)',
        });
      }
    }

    const latestPt = projected.at(-1);
    const latestSummary = latestPt
      ? {
          value: latestPt.flipLevel,
          direction: latestPt.dir,
          contLevel: latestPt.contLevel,
          flipLevel: latestPt.flipLevel,
          displayText: `Next ${formatCompactPrice(latestPt.contLevel)} · Flip ${formatCompactPrice(latestPt.flipLevel)}`,
        }
      : null;

    return {
      lines,
      markers: [],
      zones,
      priceLines,
      legendMap,
      latestSummary,
      renkoInfo: {
        ...renkoOpts,
        boxSize: renkoResult?.boxSize || 0,
        atrValue: renkoResult?.atrValue || 0,
      },
    };
  },
};
