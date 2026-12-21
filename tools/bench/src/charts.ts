/** Bar charts for the report, drawn with Vega-Lite and written as SVG. */
import * as vega from 'vega';
import { type TopLevelSpec, compile } from 'vega-lite';
import { type DatasetReading, libraryTitle, ordered } from './report/measures.ts';

/** One bar: a library's reading on a dataset, and the text at its tip. */
export interface Bar extends DatasetReading {
  readonly label: string;
}

/** What a chart shows: a panel per dataset, in the order the bars name them, and in each a bar per library. */
export interface BarChart {
  readonly title: string;
  readonly subtitle: readonly string[];
  readonly bars: readonly Bar[];
  /** A shared top for every panel's scale, such as 100 for percentages; each panel scales to its own data without it. */
  readonly max?: number;
}

// The light chart surface, exemplar's accent and its variants' lighter one, the others' gray, the coverage warnings, and inks checked against it.
const SURFACE = '#f3f3f0';
const ACCENT = '#2a78d6';
const ACCENT_LIGHT = '#86b4ea';
const OTHERS = '#898781';
const MOST = '#e07b39';
const HALF = '#b42318';
const INK = '#0b0b0b';
const SECONDARY = '#52514e';
const GRID = '#dcdbd4';
const TICK = '#c3c2b7';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** The Vega-Lite spec: a panel per dataset with its own scale, a bar per library, exemplar's in the accent, partial coverage in orange or red. */
function spec({ title, subtitle, bars, max }: BarChart): TopLevelSpec {
  const libraries = ordered(bars.map((bar) => bar.library)).map((library) => libraryTitle(library));
  const datasets = [...new Set(bars.map((bar) => bar.dataset))];
  const y = { field: 'library', type: 'nominal', sort: libraries, title: null } as const;
  const x = { field: 'value', type: 'quantitative', title: null } as const;
  return {
    title: { text: title, subtitle: [...subtitle] },
    background: SURFACE,
    padding: 16,
    data: { values: bars.map((bar) => ({ ...bar, library: libraryTitle(bar.library) })) },
    facet: { field: 'dataset', type: 'nominal', sort: datasets, title: null },
    columns: 2,
    resolve: { scale: { x: 'independent', y: 'independent' } },
    spacing: { row: 32, column: 56 },
    spec: {
      width: 300,
      height: { step: 26 },
      encoding: { y },
      layer: [
        {
          mark: { type: 'bar', cornerRadiusEnd: 4, height: 18 },
          encoding: {
            x: {
              ...x,
              axis: { tickCount: 3, format: ',~f' },
              ...(max !== undefined && { scale: { domain: [0, max] } }),
            },
            color: {
              condition: [
                { test: "datum.library === 'exemplar'", value: ACCENT },
                { test: "indexof(datum.library, 'exemplar') === 0", value: ACCENT_LIGHT },
                { test: "datum.coverage === 'half'", value: HALF },
                { test: "datum.coverage === 'most'", value: MOST },
              ],
              value: OTHERS,
            },
          },
        },
        {
          mark: { type: 'text', align: 'left', baseline: 'middle', dx: 5, fontSize: 12, color: SECONDARY },
          encoding: { x, text: { field: 'label' } },
        },
      ],
    },
    config: {
      font: FONT,
      view: { stroke: null },
      title: { anchor: 'start', color: INK, fontSize: 18, subtitleColor: SECONDARY, subtitleFontSize: 13, offset: 14 },
      header: { labelAnchor: 'start', labelColor: INK, labelFontSize: 14, labelFontWeight: 600, labelPadding: 8 },
      axis: { labelColor: SECONDARY, labelFontSize: 12, tickColor: TICK, gridColor: GRID },
      axisY: { ticks: false, domain: false, labelPadding: 8 },
      axisX: { domain: false },
    },
  };
}

/** Renders a chart as an SVG document. */
export function renderChart(chart: BarChart): Promise<string> {
  // Independent scales in faceted layers draw correctly but always warn, so only errors are logged.
  const compiled = compile(spec(chart), { logger: vega.logger(vega.Error) }).spec;
  const view = new vega.View(vega.parse(compiled), { renderer: 'none' });
  return view.toSVG();
}
