import { describe, expect, it } from 'vitest';
import { lintSelector } from '../src/engine/linter';

describe('Fragility Linter', () => {
  it('marks clean semantic CSS and XPath selectors as safe (100/100)', () => {
    // Arrange & Act
    const cssReport = lintSelector('[data-testid="checkout-submit"]', 'css');
    const xpathReport = lintSelector("//button[normalize-space()='Pagar ahora']", 'xpath');

    // Assert
    expect(cssReport.level).toBe('safe');
    expect(cssReport.score).toBe(100);
    expect(cssReport.issues).toHaveLength(0);

    expect(xpathReport.level).toBe('safe');
    expect(xpathReport.score).toBe(100);
    expect(xpathReport.issues).toHaveLength(0);
  });

  it('flags :nth-child, absolute paths, and dynamic hash classes as danger', () => {
    // Arrange
    const fragileCss = 'html > body > div > div > div > ul > li:nth-child(3) > a._oka4b_37';

    // Act
    const report = lintSelector(fragileCss, 'css');
    const codes = report.issues.map((i) => i.code);

    // Assert
    expect(report.level).toBe('danger');
    expect(codes).toContain('NTH_CHILD');
    expect(codes).toContain('ABSOLUTE_PATH');
    expect(codes).toContain('DYNAMIC_HASH_CLASS');
    expect(codes).toContain('DEEP_SELECTOR');
    expect(report.score).toBeLessThan(40);
  });

  it('flags absolute XPath and positional indices', () => {
    // Arrange
    const fragileXPath = '/html/body/div[1]/div[2]/div[1]/span[3]';

    // Act
    const report = lintSelector(fragileXPath, 'xpath');
    const codes = report.issues.map((i) => i.code);

    // Assert
    expect(report.level).toBe('danger');
    expect(codes).toContain('ABSOLUTE_PATH');
    expect(codes).toContain('POSITIONAL_XPATH');
    expect(codes).toContain('GENERIC_CHAIN');
  });

  it('flags dynamic IDs and chained utility classes', () => {
    // Arrange
    const cssWithDynamicId = '#radix-:r2: .flex.items-center.px-4';

    // Act
    const report = lintSelector(cssWithDynamicId, 'css');
    const codes = report.issues.map((i) => i.code);

    // Assert
    expect(report.level).toBe('danger');
    expect(codes).toContain('DYNAMIC_ID');
    expect(codes).toContain('UTILITY_CLASS');
  });
});
