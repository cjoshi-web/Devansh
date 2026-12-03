/**
 * Smart EMA Indicator
 *
 * Automatically scales EMA length on intraday timeframes (<= 30m) using a 150-minute base:
 *   - 1m  -> 150 EMA
 *   - 2m  -> 75 EMA
 *   - 3m  -> 50 EMA
 *   - 5m  -> 30 EMA
 *   - 10m -> 15 EMA
 *   - 15m -> 10 EMA
 *   - 30m -> 5 EMA
 *
 * Above 30m (e.g. 1h, 4h, 1D, 1W) or when Smart Mode is toggled OFF, it automatically
 * acts as a standard normal EMA using user-configurable `normalLength` (default 20 EMA).
 */

function parseIntervalMinutes(intervalStr) {
  if (!intervalStr || intervalStr === 'chart') return null;
  const match = /^(\d+)(m|h|d|wk|mo)$/i.exec(String(intervalStr).trim());
  if (!match) return null;
  const count = Number(match[1]);
  const unit = match[2].toLowerCase();
  if (unit === 'm') return count;
  if (unit === 'h') return count * 60;
  if (unit === 'd') return count * 1440;
  if (unit === 'wk') return count * 10080;
  if (unit === 'mo') return count * 43200;
  return null;
}

function estimateBarMinutes(displayBars) {
  if (!Array.isArray(displayBars) || displayBars.length < 2) return 5;
  const diffSec = Math.abs(displayBars[displayBars.length - 1].time - displayBars[displayBars.length - 2].time);
  const estMin = Math.round(diffSec / 60);
  return estMin > 0 ? estMin : 5;
}

function computeEMA(arr, length) {
  const k = 2 / (length + 1);
  const res = new Array(arr.length).fill(NaN);
  let sum = 0;
  for (let i = 0; i < arr.length; i++) {
    if (i < length) {
      sum += arr[i];
      if (i === length - 1) {
        res[i] = sum / length;
      }
    } else {
      res[i] = arr[i] * k + res[i - 1] * (1 - k);
    }
  }
  return res;
}

export const smartEmaIndicator = {
  id: 'smart_ema',
  name: 'Smart EMA',
  shortName: 'Smart EMA',
  category: 'Trend & Momentum',
  description: 'Adaptive EMA (1m: 150, 5m: 30, 30m: 5) for <= 30m, automatic normal EMA for > 30m with smart toggle',
  defaultParams: {
    enableSmartMode: true,
    normalLength: 20,
    baseMinutes: 150,
    dynamicColor: true,
    bullColor: '#059669',
    bearColor: '#e11d48',
    defaultColor: '#2962ff',
    lineWidth: 2,
  },
  paramSchema: [
    {
      key: 'enableSmartMode',
      label: 'Enable Smart Mode (<= 30m Scaling)',
      type: 'boolean',
      tab: 'Inputs',
    },
    {
      key: 'normalLength',
      label: 'Normal EMA Length (> 30m or Manual)',
      type: 'number',
      min: 1,
      max: 500,
      step: 1,
      tab: 'Inputs',
    },
    {
      key: 'baseMinutes',
      label: 'Smart Base Minutes (150m = 1m:150, 5m:30, 30m:5)',
      type: 'number',
      min: 15,
      max: 600,
      step: 5,
      tab: 'Inputs',
      showWhen: { key: 'enableSmartMode', equals: true },
    },
    {
      key: 'dynamicColor',
      label: 'Dynamic Color (Bullish Green / Bearish Red)',
      type: 'boolean',
      tab: 'Style',
    },
    {
      key: 'bullColor',
      label: 'Bullish Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'bearColor',
      label: 'Bearish Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'defaultColor',
      label: 'Static Line Color',
      type: 'color',
      tab: 'Style',
    },
    {
      key: 'lineWidth',
      label: 'Line Width',
      type: 'number',
      min: 1,
      max: 5,
      step: 1,
      tab: 'Style',
    },
  ],

  calculate(displayBars, params = {}, context = {}) {
    if (!Array.isArray(displayBars) || displayBars.length === 0) {
      return { lines: [], markers: [], zones: [], priceLines: [], legendMap: new Map(), latestSummary: null };
    }

    const enableSmart = params.enableSmartMode !== false;
    const normalLen = Math.max(1, Math.min(500, Math.floor(Number(params.normalLength ?? 20))));
    const baseMinutes = Math.max(15, Math.min(600, Math.floor(Number(params.baseMinutes ?? 150))));
    const dynamicColor = params.dynamicColor !== false;
    const bullColor = params.bullColor || '#059669';
    const bearColor = params.bearColor || '#e11d48';
    const defaultColor = params.defaultColor || '#2962ff';
    const lineWidth = Math.max(1, Math.min(5, Math.floor(Number(params.lineWidth ?? 2))));

    // Determine timeframe in minutes
    const intervalMins = parseIntervalMinutes(context.interval) ?? estimateBarMinutes(displayBars);

    let effectiveLength = normalLen;
    let isSmartActive = false;

    if (enableSmart && intervalMins != null && intervalMins <= 30) {
      isSmartActive = true;
      // Exact mappings: 1m -> 150, 2m -> 75, 3m -> 50, 5m -> 30, 10m -> 15, 15m -> 10, 30m -> 5
      effectiveLength = Math.max(2, Math.min(500, Math.round(baseMinutes / Math.max(1, intervalMins))));
    } else {
      isSmartActive = false;
      effectiveLength = normalLen;
    }

    const closes = displayBars.map((b) => b.close);
    const emaValues = computeEMA(closes, effectiveLength);

    const lines = [];
    const legendMap = new Map();

    if (dynamicColor) {
      let currentSeg = null;
      let activeDir = null;

      for (let i = 0; i < displayBars.length; i++) {
        const bar = displayBars[i];
        const val = emaValues[i];
        if (!Number.isFinite(val)) continue;

        const isBull = bar.close >= val;
        const dir = isBull ? 1 : -1;
        const col = isBull ? bullColor : bearColor;

        if (activeDir !== dir) {
          if (currentSeg && currentSeg.data.length > 0) {
            currentSeg.data.push({ time: bar.time, value: val });
            lines.push(currentSeg);
          }
          currentSeg = {
            id: `smart-ema-seg-${lines.length}`,
            color: col,
            lineWidth,
            lineType: 0,
            lastValueVisible: false,
            data: [{ time: bar.time, value: val }],
          };
          activeDir = dir;
        }

        if (currentSeg) {
          currentSeg.data.push({ time: bar.time, value: val });
        }

        legendMap.set(bar.time, {
          value: val,
          direction: dir,
          effectiveLength,
          isSmartActive,
        });
      }

      if (currentSeg && currentSeg.data.length > 0) {
        lines.push(currentSeg);
      }
    } else {
      const data = [];
      for (let i = 0; i < displayBars.length; i++) {
        const bar = displayBars[i];
        const val = emaValues[i];
        if (Number.isFinite(val)) {
          data.push({ time: bar.time, value: val });
          legendMap.set(bar.time, {
            value: val,
            direction: bar.close >= val ? 1 : -1,
            effectiveLength,
            isSmartActive,
          });
        }
      }
      if (data.length > 0) {
        lines.push({
          id: 'smart-ema-line',
          color: defaultColor,
          lineWidth,
          lineType: 0,
          lastValueVisible: false,
          data,
        });
      }
    }

    const lastVal = emaValues.at(-1);
    const lastBar = displayBars.at(-1);
    const priceLines = [];

    if (Number.isFinite(lastVal)) {
      const isBull = lastBar ? lastBar.close >= lastVal : true;
      priceLines.push({
        price: lastVal,
        color: dynamicColor ? (isBull ? bullColor : bearColor) : defaultColor,
        lineWidth: 1,
        lineStyle: 1, // Dotted
        axisLabelVisible: true,
        title: `${isSmartActive ? 'Smart EMA' : 'EMA'} (${effectiveLength})`,
      });
    }

    const latestSummary = Number.isFinite(lastVal)
      ? {
          value: lastVal,
          direction: lastBar ? (lastBar.close >= lastVal ? 1 : -1) : 1,
          effectiveLength,
          isSmartActive,
          text: lastBar ? (lastBar.close >= lastVal ? 'BULL' : 'BEAR') : 'BULL',
        }
      : null;

    return {
      lines,
      markers: [],
      zones: [],
      priceLines,
      legendMap,
      latestSummary,
    };
  },
};
