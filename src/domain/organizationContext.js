'use strict';

const text = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';

function normalizeOrganizationContext(input = {}) {
  const list = (value, maxItems = 8) => Array.isArray(value)
    ? [...new Set(value.map((item) => text(item, 60)).filter(Boolean))].slice(0, maxItems)
    : [];
  return {
    sector: text(input.sector, 100),
    mainActivity: text(input.mainActivity, 2000),
    employeeRange: text(input.employeeRange, 30),
    workModel: text(input.workModel, 100),
    shifts: list(input.shifts, 6),
    seasonality: text(input.seasonality, 2000),
    recentChanges: text(input.recentChanges, 2000),
    preventionPractices: list(input.preventionPractices, 8),
  };
}

const EMPLOYEE_RANGES = new Set(['1-19', '20-99', '100-499', '500-999', '1000+', 'unknown']);

module.exports = { normalizeOrganizationContext, EMPLOYEE_RANGES };
