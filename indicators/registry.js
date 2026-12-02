/**
 * Indicator Registry & Chart Overlay Manager
 *
 * To add a new indicator:
 *   1. Create a new file in /indicators/ (e.g. ema.js)
 *   2. Import it below and add it to AVAILABLE_INDICATORS
 */

import { supertrendIndicator } from './supertrend.js';
import { renkoZonesIndicator } from './renkoZones.js';
import { renkoReversalLineIndicator } from './renkoReversalLine.js';
import { keepItSimpleIndicator } from './keepItSimple.js';

export const AVAILABLE_INDICATORS = [
  supertrendIndicator,
  renkoZonesIndicator,
  renkoReversalLineIndicator,
  keepItSimpleIndicator,
];

export function getIndicatorDefinition(id) {
  return AVAILABLE_INDICATORS.find((ind) => ind.id === id) || null;
}

/**
 * Lightweight Charts v4 Series Primitive for rendering translucent Zones
 * (Renko Brick Zones, Active Brick Band, Open, Institution, Deflect, Reversal, CPR)
 * and Band Fills (Supertrend & EMA Cloud).
 */
class OverlayZonePrimitive {
  constructor() {
    this._chart = null;
    this._series = null;
    this._zones = [];
    this._fills = [];
  }

  attached({ chart, series }) {
    this._chart = chart;
    this._series = series;
  }

  detached() {
    this._chart = null;
    this._series = null;
  }

  setOverlays(zones = [], fills = []) {
    this._zones = Array.isArray(zones) ? zones : [];
    this._fills = Array.isArray(fills) ? fills : [];
  }

  paneViews() {
    if (!this._chart || !this._series) return [];
    if (this._zones.length === 0 && this._fills.length === 0) return [];

    const chart = this._chart;
    const series = this._series;
    const zones = this._zones;
    const fills = this._fills;

    return [
      {
        zOrder: () => 'bottom',
        renderer: () => ({
          draw: (target) => {
            target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
              const timeScale = chart.timeScale();
              const maxW = mediaSize?.width || 4000;

              // 1. Draw Band Fills (Step ST / ST1 / ST2 / EMA Cloud)
              for (const fill of fills) {
                const pts = fill.points;
                if (!Array.isArray(pts) || pts.length < 2) continue;

                let run = [];
                let runColor = null;

                const flushRun = () => {
                  if (run.length < 2 || !runColor) {
                    run = [];
                    return;
                  }
                  ctx.save();
                  ctx.fillStyle = runColor;
                  ctx.beginPath();
                  ctx.moveTo(run[0].x, run[0].y1);
                  for (let k = 1; k < run.length; k++) {
                    ctx.lineTo(run[k].x, run[k].y1);
                  }
                  for (let k = run.length - 1; k >= 0; k--) {
                    ctx.lineTo(run[k].x, run[k].y2);
                  }
                  ctx.closePath();
                  ctx.fill();
                  ctx.restore();
                  run = [];
                };

                for (let i = 0; i < pts.length; i++) {
                  const pt = pts[i];
                  if (!pt.color || !Number.isFinite(pt.y1) || !Number.isFinite(pt.y2)) {
                    flushRun();
                    runColor = null;
                    continue;
                  }
                  const x = timeScale.timeToCoordinate(pt.time);
                  const y1 = series.priceToCoordinate(pt.y1);
                  const y2 = series.priceToCoordinate(pt.y2);
                  if (x == null || y1 == null || y2 == null) {
                    flushRun();
                    runColor = null;
                    continue;
                  }

                  if (pt.color !== runColor) {
                    if (run.length > 0 && runColor) {
                      run.push({ x, y1, y2 });
                      flushRun();
                    }
                    runColor = pt.color;
                  }
                  run.push({ x, y1, y2 });
                }
                flushRun();
              }

              // 2. Draw Zones & CPR Boxes/Lines
              for (const z of zones) {
                const x1 = timeScale.timeToCoordinate(z.x1);
                const x2Raw = timeScale.timeToCoordinate(z.x2);
                if (x1 == null) continue;
                if (x2Raw == null && !z.extendToRightEdge) continue;

                const targetRight = z.extendToRightEdge
                  ? Math.max(x2Raw ?? x1, maxW)
                  : Math.max(x1, x2Raw, x1 + 2);
                const left = Math.min(x1, targetRight);
                const right = Math.max(x1, targetRight, left + 2);
                if (right < -40 || left > maxW + 40) continue;

                const yTop = series.priceToCoordinate(z.pTop);
                const yBot = series.priceToCoordinate(z.pBot);
                const yMid = series.priceToCoordinate(z.pMid);
                if (yTop == null || yBot == null) continue;

                const topPx = Math.min(yTop, yBot);
                const heightPx = Math.max(1, Math.abs(yBot - yTop));

                if (z.fillColor) {
                  ctx.save();
                  ctx.fillStyle = z.fillColor;
                  ctx.fillRect(left, topPx, right - left, heightPx);
                  ctx.restore();
                }

                if (z.lineColor && z.lineColor !== 'transparent') {
                  ctx.save();
                  ctx.strokeStyle = z.lineColor;
                  ctx.lineWidth = z.lineWidth || 2;
                  if (z.showTop) {
                    ctx.beginPath();
                    ctx.moveTo(left, yTop);
                    ctx.lineTo(right, yTop);
                    ctx.stroke();
                  }
                  if (z.showBot) {
                    ctx.beginPath();
                    ctx.moveTo(left, yBot);
                    ctx.lineTo(right, yBot);
                    ctx.stroke();
                  }
                  if (z.showMid && yMid != null) {
                    ctx.beginPath();
                    ctx.moveTo(left, yMid);
                    ctx.lineTo(right, yMid);
                    ctx.stroke();
                  }
                  ctx.restore();
                }

                if (z.label && right - left >= 42 && heightPx >= 13) {
                  ctx.save();
                  ctx.font = '600 10.5px -apple-system, BlinkMacSystemFont, "Trebuchet MS", sans-serif';
                  ctx.fillStyle = z.labelColor || z.lineColor || '#131722';
                  ctx.textBaseline = 'middle';
                  ctx.textAlign = 'right';
                  const textX = Math.min(right - 8, maxW - 8);
                  const textY = topPx + heightPx / 2;
                  if (textX > left + 12) {
                    ctx.fillText(z.label, textX, textY);
                  }
                  ctx.restore();
                }
              }
            });
          },
        }),
      },
    ];
  }
}

export class IndicatorManager {
  constructor() {
    this.seriesRefs = [];
    this.priceLines = [];
    this.computedResults = new Map();
    this.primitive = null;
    this.primitiveSeries = null;
  }

  clearSeries(chart) {
    if (this.primitive && this.primitiveSeries) {
      try {
        this.primitiveSeries.detachPrimitive(this.primitive);
      } catch {
        // Ignore if series was already removed
      }
      this.primitive = null;
      this.primitiveSeries = null;
    }

    for (const entry of this.priceLines) {
      try {
        entry.series.removePriceLine(entry.line);
      } catch {
        // Ignore if series was already removed
      }
    }
    this.priceLines = [];

    if (!chart) return;
    for (const series of this.seriesRefs) {
      try {
        chart.removeSeries(series);
      } catch {
        // Ignore if chart already destroyed
      }
    }
    this.seriesRefs = [];
    this.computedResults.clear();
  }

  applyIndicators({
    chart,
    mainSeries,
    chartType,
    interval,
    gmtOffsetSeconds,
    rawCandles,
    bars,
    renkoBars,
    buildRenkoForIndicator,
    getCandlesForTimeframe,
    activeIndicators,
  }) {
    this.clearSeries(chart);
    if (!chart || !mainSeries || !Array.isArray(bars) || bars.length === 0) {
      if (mainSeries) mainSeries.setMarkers([]);
      return { barColors: null, dashboardData: null };
    }

    const allMarkers = [];
    const allZones = [];
    const allFills = [];
    let mergedBarColors = null;
    let dashboardData = null;

    for (const instance of activeIndicators) {
      if (!instance.visible) continue;
      const def = getIndicatorDefinition(instance.id);
      if (!def) continue;

      const output = def.calculate(bars, instance.params, {
        chartType,
        interval,
        gmtOffsetSeconds,
        rawCandles,
        renkoBars,
        buildRenkoForIndicator,
        getCandlesForTimeframe,
      });
      this.computedResults.set(instance.id, output);

      for (const line of output.lines || []) {
        const lineSeries = chart.addLineSeries({
          color: line.color,
          lineWidth: line.lineWidth || 2,
          lineType: line.lineType ?? 0,
          priceLineVisible: false,
          lastValueVisible: Boolean(line.lastValueVisible),
          crosshairMarkerVisible: false,
        });
        lineSeries.setData(line.data);
        this.seriesRefs.push(lineSeries);
      }

      for (const pl of output.priceLines || []) {
        if (typeof mainSeries.createPriceLine === 'function' && Number.isFinite(pl.price)) {
          const created = mainSeries.createPriceLine(pl);
          this.priceLines.push({ series: mainSeries, line: created });
        }
      }

      if (Array.isArray(output.markers)) {
        allMarkers.push(...output.markers);
      }
      if (Array.isArray(output.zones)) {
        allZones.push(...output.zones);
      }
      if (Array.isArray(output.fills)) {
        allFills.push(...output.fills);
      }
      if (output.barColors instanceof Map && output.barColors.size > 0) {
        mergedBarColors = output.barColors;
      }
      if (output.dashboardData) {
        dashboardData = output.dashboardData;
      }
    }

    if (allZones.length > 0 || allFills.length > 0) {
      this.primitive = new OverlayZonePrimitive();
      this.primitive.setOverlays(allZones, allFills);
      this.primitiveSeries = mainSeries;
      if (typeof mainSeries.attachPrimitive === 'function') {
        mainSeries.attachPrimitive(this.primitive);
      }
    }

    // Lightweight Charts requires markers sorted ascending by time
    allMarkers.sort((a, b) => a.time - b.time);
    mainSeries.setMarkers(allMarkers);

    return { barColors: mergedBarColors, dashboardData };
  }

  getLegendValue(id, time) {
    const result = this.computedResults.get(id);
    if (!result) return null;
    if (time != null && result.legendMap?.has(time)) {
      return result.legendMap.get(time);
    }
    return result.latestSummary || null;
  }

  getIndicatorResult(id) {
    return this.computedResults.get(id) || null;
  }
}
