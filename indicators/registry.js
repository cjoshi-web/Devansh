/**
 * Indicator Registry & Chart Overlay Manager
 *
 * To add a new indicator:
 *   1. Create a new file in /indicators/ (e.g. ema.js)
 *   2. Import it below and add it to AVAILABLE_INDICATORS
 */

import { supertrendIndicator } from './supertrend.js';
import { adaptiveSupertrendChannelIndicator } from './adaptiveSupertrendChannel.js';
import { rsiStepLineIndicator } from './rsiStepLine.js';
import { renkoZonesIndicator } from './renkoZones.js';
import { renkoReversalLineIndicator } from './renkoReversalLine.js';
import { renkoShadowBrickIndicator } from './renkoShadowBrick.js';
import { renkoSyntheticWicksIndicator } from './renkoSyntheticWicks.js';
import { renkoBrickVelocityIndicator } from './renkoBrickVelocity.js';
import { renkoSweepExhaustionIndicator } from './renkoSweepExhaustion.js';
import { renkoStructureIndicator } from './renkoStructure.js';
import { renkoMtfPlannerIndicator } from './renkoMtfPlanner.js';
import { keepItSimpleIndicator } from './keepItSimple.js';

export const AVAILABLE_INDICATORS = [
  supertrendIndicator,
  adaptiveSupertrendChannelIndicator,
  rsiStepLineIndicator,
  renkoZonesIndicator,
  renkoReversalLineIndicator,
  renkoShadowBrickIndicator,
  renkoSyntheticWicksIndicator,
  renkoBrickVelocityIndicator,
  renkoSweepExhaustionIndicator,
  renkoStructureIndicator,
  renkoMtfPlannerIndicator,
  keepItSimpleIndicator,
];

export function getIndicatorDefinition(id) {
  return AVAILABLE_INDICATORS.find((ind) => ind.id === id) || null;
}

/**
 * Lightweight Charts v4 Series Primitive for rendering translucent Zones
 * (Renko Brick Zones, Active Brick Band, Sweep/Surge/Structure/M-W Zones,
 * Open, Institution, Deflect, Reversal, CPR) and Band Fills.
 */
class OverlayZonePrimitive {
  constructor() {
    this._chart = null;
    this._series = null;
    this._zones = [];
    this._fills = [];
    this._wicks = [];
    this._velocityBars = [];
  }

  attached({ chart, series }) {
    this._chart = chart;
    this._series = series;
  }

  detached() {
    this._chart = null;
    this._series = null;
  }

  setOverlays(zones = [], fills = [], wicks = [], velocityBars = []) {
    this._zones = Array.isArray(zones) ? zones : [];
    this._fills = Array.isArray(fills) ? fills : [];
    this._wicks = Array.isArray(wicks) ? wicks : [];
    this._velocityBars = Array.isArray(velocityBars) ? velocityBars : [];
  }

  paneViews() {
    if (!this._chart || !this._series) return [];
    if (
      this._zones.length === 0 &&
      this._fills.length === 0 &&
      this._wicks.length === 0 &&
      this._velocityBars.length === 0
    ) {
      return [];
    }

    const chart = this._chart;
    const series = this._series;
    const zones = this._zones;
    const fills = this._fills;
    const wicks = this._wicks;
    const velocityBars = this._velocityBars;

    return [
      {
        zOrder: () => 'bottom',
        renderer: () => ({
          draw: (target) => {
            target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
              const timeScale = chart.timeScale();
              const maxW = mediaSize?.width || 4000;
              const maxH = mediaSize?.height || 600;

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

              // 2. Draw Bottom-Pane Brick Velocity Histogram Strip (overlays cleanly without squashing prices)
              if (velocityBars.length > 0) {
                const stripMaxH = Math.min(54, Math.max(26, maxH * 0.11));
                const baseY = maxH - 2;
                const coords = [];
                for (let i = 0; i < velocityBars.length; i++) {
                  const vb = velocityBars[i];
                  const x = timeScale.timeToCoordinate(vb.time);
                  if (x == null || x < -20 || x > maxW + 20) continue;
                  coords.push({ x, vb });
                }
                if (coords.length > 0) {
                  let estSpacing = 6;
                  if (coords.length >= 2) {
                    let sumDiff = 0;
                    let cnt = 0;
                    for (let i = 1; i < Math.min(coords.length, 30); i++) {
                      const d = Math.abs(coords[i].x - coords[i - 1].x);
                      if (d > 0.5 && d < 60) {
                        sumDiff += d;
                        cnt++;
                      }
                    }
                    if (cnt > 0) estSpacing = sumDiff / cnt;
                  }
                  const barW = Math.max(2, Math.min(10, estSpacing * 0.65));

                  ctx.save();
                  for (const { x, vb } of coords) {
                    const h = Math.max(3, Math.min(stripMaxH, (vb.ratio ?? 0.25) * stripMaxH));
                    ctx.fillStyle = vb.color;
                    ctx.fillRect(x - barW / 2, baseY - h, barW, h);
                  }
                  ctx.restore();
                }
              }

              // 3. Draw Synthetic Intra-Brick Wicks (behind/on Renko Bricks or Candlestick extremes)
              if (wicks.length > 0) {
                ctx.save();
                for (const w of wicks) {
                  const x = timeScale.timeToCoordinate(w.time);
                  if (x == null || x < -20 || x > maxW + 20) continue;
                  const yTop = series.priceToCoordinate(w.brickTop);
                  const yBot = series.priceToCoordinate(w.brickBot);
                  const yHigh = series.priceToCoordinate(w.wickHigh);
                  const yLow = series.priceToCoordinate(w.wickLow);
                  if (yTop == null || yBot == null) continue;

                  const lw = w.lineWidth || (w.isHighlight ? 2 : 1.5);
                  ctx.lineWidth = lw;

                  if (yHigh != null && yHigh < yTop - 0.5) {
                    ctx.strokeStyle = w.highColor || w.color || '#f23645';
                    ctx.beginPath();
                    ctx.moveTo(x, yTop);
                    ctx.lineTo(x, yHigh);
                    if (w.isHighPin) {
                      ctx.moveTo(x - 3, yHigh);
                      ctx.lineTo(x + 3, yHigh);
                    }
                    ctx.stroke();
                  }

                  if (yLow != null && yLow > yBot + 0.5) {
                    ctx.strokeStyle = w.lowColor || w.color || '#089981';
                    ctx.beginPath();
                    ctx.moveTo(x, yBot);
                    ctx.lineTo(x, yLow);
                    if (w.isLowPin) {
                      ctx.moveTo(x - 3, yLow);
                      ctx.lineTo(x + 3, yLow);
                    }
                    ctx.stroke();
                  }
                }
                ctx.restore();
              }

              // 4. Draw Zones, Shadow Bricks, Structure Break Lines & CPR Boxes
              for (const z of zones) {
                const x1 = timeScale.timeToCoordinate(z.x1);
                if (x1 == null) continue;

                let left;
                let right;
                if (z.isShadowBox) {
                  const boxW = Math.max(24, Number(z.widthPx) || 54);
                  const gap = Number(z.gapPx ?? 10);
                  const desiredLeft = x1 + gap;
                  left = Math.min(desiredLeft, Math.max(4, maxW - boxW - 6));
                  right = Math.min(maxW - 4, left + boxW);
                } else {
                  const x2Raw = timeScale.timeToCoordinate(z.x2);
                  if (x2Raw == null && !z.extendToRightEdge) continue;

                  const targetRight = z.extendToRightEdge
                    ? Math.max(x2Raw ?? x1, maxW)
                    : Math.max(x1, x2Raw, x1 + 2);
                  left = Math.min(x1, targetRight);
                  right = Math.max(x1, targetRight, left + 2);
                }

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
                  if (z.dashed) {
                    ctx.setLineDash(z.isShadowBox ? [4, 3] : [5, 4]);
                  }
                  if (z.showBorder) {
                    ctx.strokeRect(left, topPx, right - left, heightPx);
                  } else {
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
                  }
                  if (z.showMid && yMid != null) {
                    ctx.beginPath();
                    ctx.moveTo(left, yMid);
                    ctx.lineTo(right, yMid);
                    ctx.stroke();
                  }
                  ctx.restore();
                }

                const isEdgeLabel = z.labelPos === 'above' || z.labelPos === 'below';
                const isCenterLabel = z.labelPos === 'center';
                if (z.label && right - left >= 24 && (isEdgeLabel || heightPx >= 13)) {
                  ctx.save();
                  ctx.font = '600 10.5px -apple-system, BlinkMacSystemFont, "Trebuchet MS", sans-serif';
                  ctx.fillStyle = z.labelColor || z.lineColor || '#131722';

                  if (isCenterLabel) {
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(z.label, (left + right) / 2, topPx + heightPx / 2);
                  } else {
                    const textX = Math.min(right - 6, maxW - 6);
                    ctx.textAlign = 'right';
                    if (z.labelPos === 'above') {
                      ctx.textBaseline = 'bottom';
                      ctx.fillText(z.label, textX, topPx - 3);
                    } else if (z.labelPos === 'below') {
                      ctx.textBaseline = 'top';
                      ctx.fillText(z.label, textX, topPx + heightPx + 3);
                    } else if (textX > left + 12) {
                      ctx.textBaseline = 'middle';
                      ctx.fillText(z.label, textX, topPx + heightPx / 2);
                    }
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
      return { barColors: null, dashboardData: null, matrixData: null };
    }

    const allMarkers = [];
    const allZones = [];
    const allFills = [];
    const allWicks = [];
    const allVelocityBars = [];
    let mergedBarColors = null;
    let dashboardData = null;
    let matrixData = null;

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
          lineStyle: line.lineStyle ?? 0,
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
      if (Array.isArray(output.wicks)) {
        allWicks.push(...output.wicks);
      }
      if (Array.isArray(output.velocityBars)) {
        allVelocityBars.push(...output.velocityBars);
      }
      if (output.barColors instanceof Map && output.barColors.size > 0) {
        if (!mergedBarColors) mergedBarColors = new Map();
        for (const [t, c] of output.barColors.entries()) {
          mergedBarColors.set(t, c);
        }
      }
      if (output.dashboardData) {
        dashboardData = output.dashboardData;
      }
      if (output.matrixData) {
        matrixData = output.matrixData;
      }
    }

    if (
      allZones.length > 0 ||
      allFills.length > 0 ||
      allWicks.length > 0 ||
      allVelocityBars.length > 0
    ) {
      this.primitive = new OverlayZonePrimitive();
      this.primitive.setOverlays(allZones, allFills, allWicks, allVelocityBars);
      this.primitiveSeries = mainSeries;
      if (typeof mainSeries.attachPrimitive === 'function') {
        mainSeries.attachPrimitive(this.primitive);
      }
    }

    // Lightweight Charts requires markers sorted ascending by time
    allMarkers.sort((a, b) => a.time - b.time);
    mainSeries.setMarkers(allMarkers);

    return { barColors: mergedBarColors, dashboardData, matrixData };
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
