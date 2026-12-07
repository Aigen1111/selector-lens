import { describe, expect, it } from 'vitest';
import {
  extractElementData,
  extractMoneyMatches,
  extractPlainText,
  parseLocalizedMoneyNumber,
} from '../src/engine/dataExtractor';
import { scrapePage, scrapeSimilarFromElement } from '../src/engine/pageScraper';

describe('Plain-text & Money extraction', () => {
  it('extracts clean plain text without raw HTML, scripts, SVGs, or aria-hidden icons', () => {
    // Arrange
    document.body.innerHTML = `
      <article class="job-card">
        <svg><path d="M0 0h10v10z" /></svg>
        <span aria-hidden="true">★</span>
        <h2>Senior TypeScript Developer</h2>
        <div class="company">Acme Latam</div>
        <div class="salary">$3,500 - $4,500 USD / mes</div>
        <div class="meta">Remoto · Hace 2 días</div>
        <a href="/jobs/ts-senior">Ver vacante</a>
        <script>window.__ignored = true;</script>
      </article>
    `;
    const card = document.querySelector('article')!;

    // Act
    const plain = extractPlainText(card);
    const data = extractElementData(card);

    // Assert
    expect(plain).not.toContain('<');
    expect(plain).not.toContain('__ignored');
    expect(plain).not.toContain('★');
    expect(data.title).toBe('Senior TypeScript Developer');
    expect(data.money).toHaveLength(1);
    expect(data.money[0].currency).toBe('USD');
    expect(data.money[0].amountMin).toBe(3500);
    expect(data.money[0].amountMax).toBe(4500);
    expect(data.link).toContain('/jobs/ts-senior');
    expect(data.fields.some((f) => f.label === 'Empresa / Subtítulo' && f.value === 'Acme Latam')).toBe(true);
  });

  it('parses localized currency numbers and ranges across currencies', () => {
    // Arrange & Act & Assert
    expect(parseLocalizedMoneyNumber('1,250.50')).toBe(1250.5);
    expect(parseLocalizedMoneyNumber('1.250,50')).toBe(1250.5);
    expect(parseLocalizedMoneyNumber('8.000.000')).toBe(8000000);
    expect(parseLocalizedMoneyNumber('80', 'k')).toBe(80000);

    const eur = extractMoneyMatches('Precio mensual: €29,99/mes');
    expect(eur[0]).toMatchObject({ currency: 'EUR', amountMin: 29.99, period: 'mes' });

    const cop = extractMoneyMatches('Salario: COP 8.500.000 - 10.000.000');
    expect(cop[0]).toMatchObject({ currency: 'COP', amountMin: 8500000, amountMax: 10000000 });

    const pen = extractMoneyMatches('Sueldo: S/ 4,500');
    expect(pen[0]).toMatchObject({ currency: 'PEN', amountMin: 4500 });

    const rangeK = extractMoneyMatches('$80k - $120k USD / year');
    expect(rangeK[0]).toMatchObject({ currency: 'USD', amountMin: 80000, amountMax: 120000 });
  });
});

describe('Full-page Smart Scraper', () => {
  it('scrapes job listings from repeating cards while ignoring nav/footer chrome', () => {
    // Arrange
    document.body.innerHTML = `
      <nav>
        <a href="/home">Inicio</a>
        <a href="/jobs">Empleos</a>
        <a href="/login">Entrar</a>
      </nav>
      <main>
        <div class="jobs-feed">
          <article class="job-card">
            <h3>Frontend React Engineer</h3>
            <p>NubeTech</p>
            <span>USD 3,200 - 4,000 / mes</span>
            <span>Remoto</span>
            <span>Hace 1 día</span>
            <a href="/vacante/101">Postular</a>
          </article>
          <article class="job-card">
            <h3>Backend Node.js Lead</h3>
            <p>FinanzasPro</p>
            <span>USD 4,500 / mes</span>
            <span>Híbrido · CDMX</span>
            <span>Hoy</span>
            <a href="/vacante/102">Postular</a>
          </article>
          <article class="job-card">
            <h3>Data Scraper Specialist</h3>
            <p>DataLab</p>
            <span>$2,800 USD</span>
            <span>Remoto · Latam</span>
            <span>Ayer</span>
            <a href="/vacante/103">Postular</a>
          </article>
        </div>
      </main>
      <footer><span>© 2026 Portal</span></footer>
    `;

    // Act
    const { result, elementMap } = scrapePage('jobs', document);

    // Assert
    expect(result.groups.length).toBeGreaterThanOrEqual(1);
    const topGroup = result.groups[0];
    expect(topGroup.rows).toHaveLength(3);
    expect(elementMap.get(topGroup.id)).toHaveLength(3);
    expect(topGroup.rows[0].values).toMatchObject({
      titulo: 'Frontend React Engineer',
      empresa: 'NubeTech',
      moneda: 'USD',
      monto_min: 3200,
      monto_max: 4000,
      ubicacion: 'Remoto',
      fecha: 'Hace 1 día',
    });
    expect(String(topGroup.rows[1].values.enlace)).toContain('/vacante/102');
  });

  it('scrapes money amounts across the page with context and deduplicates nested elements', () => {
    // Arrange
    document.body.innerHTML = `
      <section class="pricing">
        <article class="plan">
          <h2>Plan Starter</h2>
          <div class="price-box"><span>$19 USD / mes</span></div>
          <a href="/buy/starter">Elegir</a>
        </article>
        <article class="plan">
          <h2>Plan Pro</h2>
          <div class="price-box"><span>$49 USD / mes</span></div>
          <a href="/buy/pro">Elegir</a>
        </article>
      </section>
    `;

    // Act
    const { result } = scrapePage('money', document);

    // Assert
    expect(result.groups).toHaveLength(1);
    expect(result.groups[0].rows).toHaveLength(2);
    expect(result.groups[0].rows[0].values).toMatchObject({
      concepto: 'Plan Starter',
      moneda: 'USD',
      monto_min: 19,
      periodo: 'mes',
    });
    expect(result.groups[0].rows[1].values.monto_min).toBe(49);
  });

  it('scrapes HTML tables preserving real column headers and row links', () => {
    // Arrange
    document.body.innerHTML = `
      <table>
        <thead>
          <tr><th>Puesto</th><th>Empresa</th><th>Salario</th></tr>
        </thead>
        <tbody>
          <tr><td><a href="/j/1">QA Automation</a></td><td>Alpha</td><td>$2,500</td></tr>
          <tr><td><a href="/j/2">DevOps</a></td><td>Beta</td><td>$4,200</td></tr>
        </tbody>
      </table>
    `;

    // Act
    const { result } = scrapePage('tables', document);

    // Assert
    expect(result.groups).toHaveLength(1);
    const group = result.groups[0];
    expect(group.columns.map((c) => c.label)).toEqual(['Puesto', 'Empresa', 'Salario', 'Enlace']);
    expect(group.rows).toHaveLength(2);
    expect(group.rows[0].values.col_0).toBe('QA Automation');
    expect(group.rows[1].values.col_2).toBe('$4,200');
  });

  it('scrapes contacts (emails, phones, and social profiles) deduplicated', () => {
    // Arrange
    document.body.innerHTML = `
      <section>
        <p>Contacto: jobs@empresa.com o +52 55 1234 5678</p>
        <a href="mailto:jobs@empresa.com">Enviar CV</a>
        <a href="https://www.linkedin.com/company/acme">LinkedIn Acme</a>
      </section>
    `;

    // Act
    const { result } = scrapePage('contacts', document);

    // Assert
    expect(result.groups).toHaveLength(1);
    const values = result.groups[0].rows.map((r) => r.values.valor);
    expect(values).toContain('jobs@empresa.com');
    expect(values).toContain('+52 55 1234 5678');
    expect(values).toContain('LinkedIn Acme');
    expect(values.filter((v) => v === 'jobs@empresa.com')).toHaveLength(1);
  });

  it('detects all similar items from a single clicked example card', () => {
    // Arrange
    document.body.innerHTML = `
      <div class="catalog">
        <div class="item-card"><h4>Laptop Pro</h4><span>$1,400</span></div>
        <div class="item-card"><h4>Monitor 4K</h4><span>$450</span></div>
        <div class="item-card"><h4>Teclado Mecánico</h4><span>$120</span></div>
      </div>
    `;
    const firstCard = document.querySelector('.item-card')!;

    // Act
    const { result } = scrapeSimilarFromElement(firstCard, document);

    // Assert
    expect(result.groups).toHaveLength(1);
    expect(result.groups[0].rows).toHaveLength(3);
    expect(result.groups[0].rows.map((r) => r.title)).toEqual([
      'Laptop Pro',
      'Monitor 4K',
      'Teclado Mecánico',
    ]);
  });
});
