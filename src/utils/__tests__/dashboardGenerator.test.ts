import { describe, expect, it } from 'vitest';
import { ColumnSchema } from '../../types/bi';
import {
  DASHBOARD_TEMPLATES,
  buildVisualsForTemplate,
  detectSemanticRoles,
  recommendDashboardTemplates,
} from '../dashboardGenerator';

describe('dashboardGenerator', () => {
  const salesCols: ColumnSchema[] = [
    { id: 'c1', name: 'OrderDate', type: 'date' },
    { id: 'c2', name: 'Revenue', type: 'currency' },
    { id: 'c3', name: 'Profit', type: 'currency' },
    { id: 'c4', name: 'Cost', type: 'currency' },
    { id: 'c5', name: 'Quantity', type: 'number' },
    { id: 'c6', name: 'Category', type: 'text' },
    { id: 'c7', name: 'Product', type: 'text' },
    { id: 'c8', name: 'Region', type: 'text' },
    { id: 'c9', name: 'Customer', type: 'text' },
    { id: 'c10', name: 'OrderId', type: 'id' },
  ];

  it('exposes all 7 business templates', () => {
    expect(DASHBOARD_TEMPLATES).toHaveLength(7);
  });

  it('detects semantic roles accurately from column names and types', () => {
    const roles = detectSemanticRoles(salesCols);
    expect(roles.date).toBe('OrderDate');
    expect(roles.revenue).toBe('Revenue');
    expect(roles.profit).toBe('Profit');
    expect(roles.cost).toBe('Cost');
    expect(roles.category).toBe('Category');
    expect(roles.product).toBe('Product');
    expect(roles.region).toBe('Region');
    expect(roles.customer).toBe('Customer');
  });

  it('ranks templates by compatibility and generates only schema-backed visuals', () => {
    const roles = detectSemanticRoles(salesCols);
    const ranked = recommendDashboardTemplates(salesCols, roles);
    expect(ranked).toHaveLength(7);
    expect(ranked[0].score).toBeGreaterThanOrEqual(ranked[ranked.length - 1].score);

    const colNames = new Set(salesCols.map((c) => c.name));
    for (const template of DASHBOARD_TEMPLATES) {
      const visuals = buildVisualsForTemplate(template.id, roles, salesCols);
      expect(visuals.length).toBeGreaterThan(0);
      for (const v of visuals) {
        expect(colNames.has(v.categoryField)).toBe(true);
        expect(colNames.has(v.valueField)).toBe(true);
        if (v.secondaryCategoryField) expect(colNames.has(v.secondaryCategoryField)).toBe(true);
        if (v.secondaryValueField) expect(colNames.has(v.secondaryValueField)).toBe(true);
      }
    }
  });
});
