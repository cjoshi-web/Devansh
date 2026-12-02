/**
 * Renko Brick Zones Indicator (Support / Resistance Boxes on Candlesticks)
 *
 * Detects exact Renko swing extremes (trend-flip turning bricks) on any selected
 * timeframe & Renko brick sizing method, and projects them onto Candlesticks,
 * Heikin Ashi, or Renko charts as Demand (Support) & Supply (Resistance) zones.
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
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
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

function findBarIndexAtOrBefore(displayBars, targetRealTime) {
  let lo = 0;
  let hi = displayBars.length - 1;
  let ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const t = displayBars[mid].realTime ?? displayBars[mid].time;
    if (t <= targetRealTime) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

function findFirstBarIndexAfter(displayBars, targetRealTime) {
  let lo = 0;
  let hi = displayBars.length - 1;
  let ans = displayBars.length;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const t = displayBars[mid].realTime ?? displayBars[mid].time;
    if (t > targetRealTime) {
      ans = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  return ans;
}

export const renkoZonesIndicator = {
  id: 'renko_zones',
  name: 'Renko Brick Zones',
  shortName: 'Renko Zones',
  category: 'Support & Resistance',
  description: 'Support & Resistance flip boxes from Renko turning bricks projected onto Candlesticks',
  defaultParams: {
    timeframe: 'chart',
    renkoBoxMode: 'atr',
    renkoAtrLength: 5,
    renkoFixedBoxSize: 50,
    renkoPctValue: 0.25,
    minSwingBricks: 2,
    maxZones: 6,
    hideMitigated: true,
    extendRight: true,
    showLabels: true,
    supportColor: '#089981',
    resistanceColor: '#f23645',
    zoneOpacity: 18,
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
      key: 'minSwingBricks',
      label: 'Min Bricks Before Flip',
      type: 'number',
      min: 1,
      max: 15,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'maxZones',
      label: 'Max Displayed Zones',
      type: 'number',
      min: 2,
      max: 24,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'hideMitigated',
      label: 'Hide Broken (Mitigated) Zones',
      type: 'boolean',
      tab: 'Inputs',
    },
    {
      key: 'extendRight',
      label: 'Extend Active Zones Right',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'showLabels',
      label: 'Show Support / Resistance Labels',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'supportColor',
      label: 'Support (Demand) Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'resistanceColor',
      label: 'Resistance (Supply) Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'zoneOpacity',
      label: 'Zone Fill Opacity (%)',
      type: 'number',
      min: 5,
      max: 60,
      step: 1,
      tab: 'Style',
    },
  ],

  calculate(displayBars, params = {}, context = {}) {
    if (!Array.isArray(displayBars) || displayBars.length < 3) {
      return { lines: [], markers: [], zones: [], legendMap: new Map(), latestSummary: null };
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
    if (!Array.isArray(sourceBricks) || sourceBricks.length < 2) {
      return {
        lines: [],
        markers: [],
        zones: [],
        legendMap: new Map(),
        latestSummary: null,
        renkoInfo: { ...renkoOpts, boxSize: renkoResult?.boxSize || 0, atrValue: renkoResult?.atrValue || 0 },
      };
    }

    const minSwingBricks = Math.max(1, Math.floor(Number(params.minSwingBricks ?? 2)));
    const maxZones = Math.max(2, Math.min(24, Math.floor(Number(params.maxZones ?? 6))));
    const hideMitigated = params.hideMitigated !== false;
    const extendRight = params.extendRight !== false;
    const showLabels = params.showLabels !== false;
    const supportColor = params.supportColor || '#089981';
    const resistanceColor = params.resistanceColor || '#f23645';
    const fillAlpha = Math.max(0.05, Math.min(0.6, Number(params.zoneOpacity ?? 18) / 100));

    // Detect Renko flip extremes (turning bricks)
    const rawZones = [];
    let currentDir = sourceBricks[0].close >= sourceBricks[0].open ? 1 : -1;
    let runCount = 1;

    for (let i = 1; i < sourceBricks.length; i++) {
      const b = sourceBricks[i];
      const dir = b.close >= b.open ? 1 : -1;
      if (dir === currentDir) {
        runCount++;
      } else {
        if (runCount >= minSwingBricks) {
          const extremeBrick = sourceBricks[i - 1];
          const pTop = Math.max(extremeBrick.high, extremeBrick.low);
          const pBot = Math.min(extremeBrick.high, extremeBrick.low);
          rawZones.push({
            type: currentDir === 1 ? 'resistance' : 'support',
            pTop,
            pBot,
            startRealTime: extremeBrick.realTime ?? extremeBrick.time,
            confirmRealTime: b.realTime ?? b.time,
          });
        }
        currentDir = dir;
        runCount = 1;
      }
    }

    // Track mitigation against displayed bars (Candlesticks / Heikin Ashi / Renko)
    const lastBarIdx = displayBars.length - 1;
    const firstVisibleRealTime = displayBars[0].realTime ?? displayBars[0].time;
    const processedZones = [];

    for (const z of rawZones) {
      const startIdx = findBarIndexAtOrBefore(displayBars, z.startRealTime);
      const checkStartIdx = findFirstBarIndexAfter(displayBars, z.confirmRealTime);
      let mitigatedIdx = -1;

      for (let k = Math.max(startIdx + 1, checkStartIdx); k < displayBars.length; k++) {
        const bar = displayBars[k];
        if (z.type === 'resistance' && bar.close > z.pTop) {
          mitigatedIdx = k;
          break;
        }
        if (z.type === 'support' && bar.close < z.pBot) {
          mitigatedIdx = k;
          break;
        }
      }

      const isMitigated = mitigatedIdx >= 0;
      if (hideMitigated && isMitigated) continue;

      const endIdx = isMitigated
        ? mitigatedIdx
        : extendRight
          ? lastBarIdx
          : Math.min(lastBarIdx, startIdx + 14);

      if (endIdx < 0 || (displayBars[endIdx].realTime ?? displayBars[endIdx].time) < firstVisibleRealTime) {
        continue;
      }

      processedZones.push({
        ...z,
        startIdx,
        endIdx,
        isMitigated,
      });
    }

    const selectedZones = processedZones.slice(-maxZones);
    const zones = selectedZones.map((z) => {
      const isSup = z.type === 'support';
      const baseColor = isSup ? supportColor : resistanceColor;
      const pMid = (z.pTop + z.pBot) / 2;
      return {
        x1: displayBars[z.startIdx].time,
        x2: displayBars[z.endIdx].time,
        extendToRightEdge: !z.isMitigated && extendRight,
        pTop: z.pTop,
        pBot: z.pBot,
        pMid,
        fillColor: hexToRgba(baseColor, z.isMitigated ? fillAlpha * 0.45 : fillAlpha),
        lineColor: hexToRgba(baseColor, z.isMitigated ? 0.35 : 0.85),
        lineWidth: 1,
        showTop: true,
        showBot: true,
        showMid: false,
        label: showLabels
          ? `${isSup ? 'SUP' : 'RES'} ${formatCompactPrice(z.pBot)}–${formatCompactPrice(z.pTop)}`
          : '',
        labelColor: baseColor,
      };
    });

    // Compute nearest active Support & Resistance for legend summary
    const lastClose = displayBars[lastBarIdx].close;
    const activeOnly = processedZones.filter((z) => !z.isMitigated);
    let nearestSup = null;
    let nearestRes = null;
    for (const z of activeOnly) {
      const mid = (z.pTop + z.pBot) / 2;
      if (z.type === 'support' && z.pTop <= lastClose * 1.01) {
        if (!nearestSup || mid > (nearestSup.pTop + nearestSup.pBot) / 2) nearestSup = z;
      }
      if (z.type === 'resistance' && z.pBot >= lastClose * 0.99) {
        if (!nearestRes || mid < (nearestRes.pTop + nearestRes.pBot) / 2) nearestRes = z;
      }
    }

    const nearestSummaryVal = nearestSup
      ? nearestSup.pTop
      : nearestRes
        ? nearestRes.pBot
        : activeOnly.at(-1)?.pTop;
    const summaryParts = [];
    if (nearestSup) summaryParts.push(`S ${formatCompactPrice(nearestSup.pTop)}`);
    if (nearestRes) summaryParts.push(`R ${formatCompactPrice(nearestRes.pBot)}`);
    if (summaryParts.length === 0) {
      summaryParts.push(`${selectedZones.length} Zones`);
    }

    return {
      lines: [],
      markers: [],
      zones,
      legendMap: new Map(),
      latestSummary: Number.isFinite(nearestSummaryVal)
        ? {
            value: nearestSummaryVal,
            direction: nearestSup && !nearestRes ? 1 : nearestRes && !nearestSup ? -1 : 1,
            displayText: summaryParts.join(' · '),
          }
        : {
            displayText: `${selectedZones.length} Zones`,
          },
      renkoInfo: {
        boxMode: renkoOpts.boxMode,
        atrLength: renkoOpts.atrLength,
        pctValue: renkoOpts.pctValue,
        boxSize: renkoResult?.boxSize || 0,
        atrValue: renkoResult?.atrValue || 0,
      },
    };
  },
};
