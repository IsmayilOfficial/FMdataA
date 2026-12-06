import { ColumnSchema, DataRow, ReportPage } from '../types/bi';
import { detectColumnType } from './dataParser';

export function getSampleDataset(): {
  datasetName: string;
  columns: ColumnSchema[];
  rows: DataRow[];
  pages: ReportPage[];
} {
  const regions = ['North America', 'Europe', 'Asia Pacific', 'Latin America'];
  const countriesByRegion: Record<string, string[]> = {
    'North America': ['United States', 'U.S.', 'Canada'],
    Europe: ['Germany', 'United Kingdom', 'France'],
    'Asia Pacific': ['Japan', 'Australia', 'Singapore'],
    'Latin America': ['Brazil', 'Mexico'],
  };
  const categories = ['Software', 'Hardware', 'Cloud Services', 'Consulting'];
  const segments = ['Enterprise', 'Mid-Market', 'Small Business'];

  const rows: DataRow[] = [];
  let seed = 42;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  // Generate 120 realistic sales transactions across 2024 and 2025
  for (let i = 0; i < 120; i++) {
    const year = i < 64 ? 2024 : 2025;
    const monthIdx = (i * 5 + Math.floor(nextRand() * 3)) % 12;
    const day = 1 + ((i * 7) % 27);
    const orderDate = `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

    const region = regions[i % regions.length];
    const countryList = countriesByRegion[region];
    const country = countryList[Math.floor(nextRand() * countryList.length)];
    const category = categories[(i + Math.floor(nextRand() * 2)) % categories.length];
    const segment = segments[i % segments.length];

    const baseUnitPrice =
      category === 'Software'
        ? 480
        : category === 'Cloud Services'
          ? 620
          : category === 'Hardware'
            ? 940
            : 760;

    const units = 2 + Math.floor(nextRand() * 18);
    const regionMultiplier =
      region === 'North America' ? 1.25 : region === 'Europe' ? 1.1 : region === 'Asia Pacific' ? 1.05 : 0.85;
    const revenue = Math.round(baseUnitPrice * units * regionMultiplier);
    const marginRate =
      category === 'Software' ? 0.68 : category === 'Cloud Services' ? 0.58 : category === 'Consulting' ? 0.44 : 0.31;
    const profit = Math.round(revenue * (marginRate + (nextRand() - 0.5) * 0.08));

    rows.push({
      'Order Date': orderDate,
      Region: region,
      Country: country,
      Category: category,
      Segment: segment,
      Units: units,
      Revenue: revenue,
      Profit: profit,
    });
  }

  const headers = ['Order Date', 'Region', 'Country', 'Category', 'Segment', 'Units', 'Revenue', 'Profit'];
  const sampleDescriptions: Record<string, string> = {
    'Order Date': 'Transaction date when the customer order was booked (YYYY-MM-DD).',
    Region: 'High-level global sales territory used for regional rollups.',
    Country: 'Customer country within the sales territory.',
    Category: 'Primary product or service line purchased.',
    Segment: 'Customer account tier (Enterprise, Mid-Market, or Small Business).',
    Units: 'Total quantity of licenses or hardware units sold per order.',
    Revenue: 'Gross order revenue before operating expenses.',
    Profit: 'Net gross profit earned on the order after direct costs.',
  };
  const columns: ColumnSchema[] = headers.map((name, idx) => ({
    id: `sample_col_${idx}`,
    name,
    type: detectColumnType(rows, name),
    description: sampleDescriptions[name],
  }));

  const pages: ReportPage[] = [
    {
      id: 'page_overview',
      name: 'Executive overview',
      visuals: [
        {
          id: 'vis_kpi_rev',
          type: 'kpi',
          title: 'Total revenue',
          categoryField: 'Category',
          valueField: 'Revenue',
          aggregation: 'sum',
          dateGranularity: 'month',
          colorPalette: 'blue',
          colSpan: 3,
          height: 180,
        },
        {
          id: 'vis_kpi_profit',
          type: 'kpi',
          title: 'Total profit',
          categoryField: 'Category',
          valueField: 'Profit',
          aggregation: 'sum',
          dateGranularity: 'month',
          colorPalette: 'emerald',
          colSpan: 3,
          height: 180,
        },
        {
          id: 'vis_kpi_avg',
          type: 'kpi',
          title: 'Average deal size',
          categoryField: 'Category',
          valueField: 'Revenue',
          aggregation: 'average',
          dateGranularity: 'month',
          colorPalette: 'amber',
          colSpan: 3,
          height: 180,
        },
        {
          id: 'vis_kpi_orders',
          type: 'kpi',
          title: 'Order count',
          categoryField: 'Category',
          valueField: 'Units',
          aggregation: 'count',
          dateGranularity: 'month',
          colorPalette: 'indigo',
          colSpan: 3,
          height: 180,
        },
        {
          id: 'vis_line_trend',
          type: 'line',
          title: 'Revenue by quarter',
          categoryField: 'Order Date',
          valueField: 'Revenue',
          aggregation: 'sum',
          dateGranularity: 'quarter',
          colorPalette: 'blue',
          sortMode: 'label-asc',
          colSpan: 8,
          height: 320,
        },
        {
          id: 'vis_slicer_region',
          type: 'slicer',
          title: 'Filter by region',
          categoryField: 'Region',
          valueField: 'Revenue',
          aggregation: 'count',
          dateGranularity: 'month',
          colorPalette: 'blue',
          sortMode: 'value-desc',
          colSpan: 4,
          height: 320,
        },
        {
          id: 'vis_col_category',
          type: 'column',
          title: 'Revenue by category',
          categoryField: 'Category',
          valueField: 'Revenue',
          aggregation: 'sum',
          dateGranularity: 'month',
          colorPalette: 'blue',
          sortMode: 'value-desc',
          colSpan: 6,
          height: 320,
        },
        {
          id: 'vis_pie_segment',
          type: 'pie',
          title: 'Revenue share by segment',
          categoryField: 'Segment',
          valueField: 'Revenue',
          aggregation: 'sum',
          dateGranularity: 'month',
          colorPalette: 'classic',
          donut: true,
          sortMode: 'value-desc',
          colSpan: 6,
          height: 320,
        },
      ],
    },
    {
      id: 'page_regional',
      name: 'Regional breakdown',
      visuals: [
        {
          id: 'vis_bar_country',
          type: 'bar',
          title: 'Profit by country',
          categoryField: 'Country',
          valueField: 'Profit',
          aggregation: 'sum',
          dateGranularity: 'month',
          colorPalette: 'emerald',
          sortMode: 'value-desc',
          colSpan: 6,
          height: 340,
        },
        {
          id: 'vis_table_country',
          type: 'table',
          title: 'Country revenue summary',
          categoryField: 'Country',
          valueField: 'Revenue',
          aggregation: 'sum',
          dateGranularity: 'month',
          colorPalette: 'blue',
          sortMode: 'value-desc',
          colSpan: 6,
          height: 340,
        },
      ],
    },
  ];

  return {
    datasetName: 'Global Tech Sales',
    columns,
    rows,
    pages,
  };
}
