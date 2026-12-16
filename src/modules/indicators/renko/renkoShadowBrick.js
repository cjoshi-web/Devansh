/**
 * Renko TP/SL Indicator (5 Take-Profit Targets + 2-Brick Reversal Stop-Loss)
 *
 * Projects 5 Take-Profit levels (TP1–TP5) and a 2-brick Reversal Stop-Loss
 * ahead of the live bar as dotted Shadow Bricks & horizontal price lines on
 * Renko, Candlesticks, and Heikin Ashi charts.
 */

import { getIndicatorTimeframeOptions } from '../../../core/timeframes.js';
import {
  RENKO_BOX_DEFAULT_PARAMS,
  buildResolvedRenkoInfo,
  createRenkoSizingSchema,
  extractRenkoOpts,
  projectRenkoPointsToBars,
} from '../shared/renkoConfig.js';

function hexToRgba(hex, alpha) {
  const clean = String(hex || '#059669').replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return `rgba(5, 150, 105, ${alpha})`;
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

function computeTpSlStates(sourceBricks, boxMode, boxSize, pctValue, slBricks, tpBricksList) {
  const safeBox = Math.max(0.0001, Number(boxSize) || 1);
  const pctFrac = Math.max(0.0002, Math.min(0.5, (Number(pctValue) || 0.25) / 100));
  const isComp = boxMode === 'pct_compounding';
  const slCount = Math.max(1, Math.min(10, Math.floor(Number(slBricks) || 2)));

  return sourceBricks.map((b) => {
    const dir = b.close >= b.open ? 1 : -1;
    const brickLow = Math.min(b.open, b.close);
    const brickHigh = Math.max(b.open, b.close);

    let flipLevel;
    const tpLevels = [];

    if (dir === 1) {
      flipLevel = isComp ? brickHigh * Math.pow(1 - pctFrac, slCount) : brickHigh - slCount * safeBox;
      for (const n of tpBricksList) {
        tpLevels.push(isComp ? brickHigh * Math.pow(1 + pctFrac, n) : brickHigh + n * safeBox);
      }
    } else {
      flipLevel = isComp ? brickLow * Math.pow(1 + pctFrac, slCount) : brickLow + slCount * safeBox;
      for (const n of tpBricksList) {
        tpLevels.push(isComp ? brickLow * Math.pow(1 - pctFrac, n) : brickLow - n * safeBox);
      }
    }

    return {
      time: b.time,
      realTime: b.realTime ?? b.time,
      dir,
      brickLow,
      brickHigh,
      safeBox,
      contLevel: tpLevels[0],
      flipLevel,
      tpLevels,
    };
  });
}

function projectStatesToBars(states, displayBars) {
  return projectRenkoPointsToBars(states, displayBars, (st, bar) => ({
    time: bar.time,
    dir: st.dir,
    value: st.flipLevel,
    contLevel: st.contLevel,
    flipLevel: st.flipLevel,
    tpLevels: st.tpLevels,
  }));
}

export const renkoShadowBrickIndicator = {
  id: 'renko_shadow_brick',
  name: 'Renko TP/SL',
  shortName: 'Renko TP/SL',
  category: 'Renko & Volatility',
  description: '5 Take-Profit targets (TP1–TP5) & 2-Brick Reversal Stop-Loss projected on Renko & Candlesticks',
  defaultParams: {
    timeframe: 'chart',
    ...RENKO_BOX_DEFAULT_PARAMS,
    slBricks: 2,
    tp1Bricks: 1,
    tp2Bricks: 2,
    tp3Bricks: 3,
    tp4Bricks: 4,
    tp5Bricks: 5,
    showShadowBoxes: true,
    showPriceLines: true,
    showTrailingSL: false,
    shadowWidthPx: 62,
    contColor: '#059669',
    flipColor: '#e11d48',
  },
  paramSchema: [
    {
      key: 'timeframe',
      label: 'Timeframe (Renko Base)',
      type: 'timeframe',
      tab: 'Inputs',
      options: getIndicatorTimeframeOptions,
    },
    ...createRenkoSizingSchema(),
    {
      key: 'slBricks',
      label: 'Stop-Loss Reversal (Bricks)',
      type: 'number',
      min: 1,
      max: 10,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'tp1Bricks',
      label: 'TP1 Target (Bricks)',
      type: 'number',
      min: 1,
      max: 30,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'tp2Bricks',
      label: 'TP2 Target (Bricks)',
      type: 'number',
      min: 1,
      max: 40,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'tp3Bricks',
      label: 'TP3 Target (Bricks)',
      type: 'number',
      min: 1,
      max: 50,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'tp4Bricks',
      label: 'TP4 Target (Bricks)',
      type: 'number',
      min: 1,
      max: 60,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'tp5Bricks',
      label: 'TP5 Target (Bricks)',
      type: 'number',
      min: 1,
      max: 80,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'shadowWidthPx',
      label: 'Target Box Width (px)',
      type: 'number',
      min: 34,
      max: 120,
      step: 2,
      tab: 'Style',
    },
    {
      key: 'showShadowBoxes',
      label: 'Show TP1–TP5 & SL Shadow Boxes',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showPriceLines',
      label: 'Show TP1–TP5 & SL Price Lines',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showTrailingSL',
      label: 'Show Historical Trailing SL Line',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'contColor',
      label: 'Take-Profit (TP) Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'flipColor',
      label: 'Stop-Loss (SL) Color',
      type: 'color',
      tab: 'Style',
    },
  ],

  calculate(displayBars, params = {}, context = {}) {
    if (!Array.isArray(displayBars) || displayBars.length === 0) {
      return { lines: [], markers: [], zones: [], priceLines: [], legendMap: new Map(), latestSummary: null };
    }

    const tf = params.timeframe || 'chart';
    const renkoOpts = extractRenkoOpts(params);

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
        renkoInfo: buildResolvedRenkoInfo(renkoOpts, renkoResult),
      };
    }

    const slBricks = Math.max(1, Math.min(10, Math.floor(Number(params.slBricks ?? 2))));
    const tpBricksList = [
      Math.max(1, Math.floor(Number(params.tp1Bricks ?? 1))),
      Math.max(1, Math.floor(Number(params.tp2Bricks ?? 2))),
      Math.max(1, Math.floor(Number(params.tp3Bricks ?? 3))),
      Math.max(1, Math.floor(Number(params.tp4Bricks ?? 4))),
      Math.max(1, Math.floor(Number(params.tp5Bricks ?? 5))),
    ];

    const showShadowBoxes = params.showShadowBoxes !== false;
    const showPriceLines = params.showPriceLines !== false;
    const showTrailingSL = Boolean(params.showTrailingSL);
    const widthPx = Math.max(34, Math.min(120, Number(params.shadowWidthPx ?? 62)));

    const contColor = params.contColor || '#059669';
    const flipColor = params.flipColor || '#e11d48';

    const effBoxMode = renkoResult?.boxMode || renkoOpts.boxMode;
    const effPctValue = renkoResult?.pctValue ?? renkoOpts.pctValue;

    const states = computeTpSlStates(
      sourceBricks,
      effBoxMode,
      renkoResult.boxSize,
      effPctValue,
      slBricks,
      tpBricksList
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
          tpLevels: s.tpLevels,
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
            id: `tpsl-trail-${lines.length}`,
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
        tpLevels: pt.tpLevels,
        displayText: `SL ${formatCompactPrice(pt.flipLevel)} · TP1 ${formatCompactPrice(pt.tpLevels[0])} → TP5 ${formatCompactPrice(pt.tpLevels[4])}`,
      });
    }
    if (showTrailingSL && seg && seg.data.length > 0) lines.push(seg);

    const last = states.at(-1);
    const lastBarTime = displayBars[displayBars.length - 1].time;
    const zones = [];
    const priceLines = [];

    if (last) {
      const isBull = last.dir === 1;
      const tpColor = isBull ? contColor : flipColor;
      const slColor = isBull ? flipColor : contColor;

      if (showShadowBoxes) {
        // Draw 5 Take-Profit Shadow Brick Boxes (TP1..TP5)
        let prevEdge = isBull ? last.brickHigh : last.brickLow;
        let prevBricks = 0;

        for (let i = 0; i < last.tpLevels.length; i++) {
          const tpPrice = last.tpLevels[i];
          const nBricks = tpBricksList[i];
          const isConsecutive = nBricks > prevBricks && nBricks - prevBricks <= 2;

          let pTop;
          let pBot;
          if (isBull) {
            pTop = tpPrice;
            pBot = isConsecutive ? prevEdge : tpPrice - last.safeBox;
          } else {
            pBot = tpPrice;
            pTop = isConsecutive ? prevEdge : tpPrice + last.safeBox;
          }
          prevEdge = tpPrice;
          prevBricks = nBricks;

          const fillAlpha = Math.max(0.06, 0.14 - i * 0.015);
          zones.push({
            isShadowBox: true,
            gapPx: 10,
            widthPx,
            x1: lastBarTime,
            pTop,
            pBot,
            pMid: (pTop + pBot) / 2,
            fillColor: hexToRgba(tpColor, fillAlpha),
            lineColor: hexToRgba(tpColor, 0.85),
            lineWidth: 1.25,
            dashed: true,
            showBorder: true,
            label: `TP${i + 1}`,
            labelPos: 'center',
            labelColor: tpColor,
          });
        }

        // Draw Reversal Stop-Loss Shadow Box
        const slTop = isBull
          ? slBricks === 1
            ? last.brickHigh
            : last.brickLow
          : last.flipLevel;
        const slBot = isBull
          ? last.flipLevel
          : slBricks === 1
            ? last.brickLow
            : last.brickHigh;

        zones.push({
          isShadowBox: true,
          gapPx: 10,
          widthPx,
          x1: lastBarTime,
          pTop: slTop,
          pBot: slBot,
          pMid: (slTop + slBot) / 2,
          fillColor: hexToRgba(slColor, 0.14),
          lineColor: hexToRgba(slColor, 0.92),
          lineWidth: 1.5,
          dashed: true,
          showBorder: true,
          label: `SL ${slBricks}B`,
          labelPos: 'center',
          labelColor: slColor,
        });
      }

      if (showPriceLines) {
        for (let i = 0; i < last.tpLevels.length; i++) {
          priceLines.push({
            price: last.tpLevels[i],
            color: tpColor,
            lineWidth: 1,
            lineStyle: 1, // Dotted
            axisLabelVisible: true,
            title: `TP${i + 1} (+${tpBricksList[i]}B)`,
          });
        }
        priceLines.push({
          price: last.flipLevel,
          color: slColor,
          lineWidth: 2,
          lineStyle: 2, // Dashed
          axisLabelVisible: true,
          title: `SL (${slBricks}B)`,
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
          tpLevels: latestPt.tpLevels,
          displayText: `SL ${formatCompactPrice(latestPt.flipLevel)} · TP1 ${formatCompactPrice(latestPt.tpLevels[0])} → TP5 ${formatCompactPrice(latestPt.tpLevels[4])}`,
        }
      : null;

    return {
      lines,
      markers: [],
      zones,
      priceLines,
      legendMap,
      latestSummary,
      renkoInfo: buildResolvedRenkoInfo(renkoOpts, renkoResult),
    };
  },
};
