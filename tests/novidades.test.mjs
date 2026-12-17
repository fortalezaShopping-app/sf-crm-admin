import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNovidadeRequest,
  formatNovidadeCardDate,
  fromLuandaDateTimeInput,
  getNovidadeTiming,
  normalizeNovidadeLink,
  sortNovidades,
  toLuandaDateTimeInput,
  validateNovidadeImage,
} from '../src/lib/novidades.ts';

const now = new Date('2026-12-16T12:00:00Z');

test('o campo de data e hora usa sempre a hora de Luanda', () => {
  assert.equal(toLuandaDateTimeInput('2026-12-20T14:00:00Z'), '2026-12-20T15:00');
  assert.equal(fromLuandaDateTimeInput('2026-12-20T15:00'), '2026-12-20T14:00:00.000Z');
  assert.equal(fromLuandaDateTimeInput('2027-01-01T00:30'), '2026-12-31T23:30:00.000Z');
  assert.equal(fromLuandaDateTimeInput(''), undefined);
  assert.equal(toLuandaDateTimeInput('nao e data'), '');
});

test('o link e completado quando vem sem esquema e recusado quando e inseguro', () => {
  assert.equal(normalizeNovidadeLink(''), '');
  assert.equal(normalizeNovidadeLink(' www.mecofarma.co.ao '), 'https://www.mecofarma.co.ao');
  assert.equal(
    normalizeNovidadeLink('https://shoppingfortaleza.co.ao/feira'),
    'https://shoppingfortaleza.co.ao/feira',
  );
  assert.equal(normalizeNovidadeLink('mailto:geral@fortalezashopping.co.ao'), 'mailto:geral@fortalezashopping.co.ao');
  assert.equal(normalizeNovidadeLink('javascript:alert(1)'), null);
  assert.equal(normalizeNovidadeLink('feira de natal'), null);
  assert.equal(normalizeNovidadeLink('localhost'), null);
});

test('o pedido segue o contrato: titulo, descricao e horario obrigatorios, link opcional', () => {
  const ok = buildNovidadeRequest({
    descricao: '  Workshop gratuito  ',
    horario: '2026-12-20T15:00',
    link: '',
    titulo: ' Workshop Mecofarma ',
  });

  assert.deepEqual(ok, {
    ok: true,
    request: {
      descricao: 'Workshop gratuito',
      horario: '2026-12-20T14:00:00.000Z',
      titulo: 'Workshop Mecofarma',
    },
  });

  const withLink = buildNovidadeRequest({
    descricao: 'x',
    horario: '2026-12-20T15:00',
    link: 'shoppingfortaleza.co.ao/feira',
    titulo: 'Feira',
  });
  assert.equal(withLink.ok && withLink.request.link, 'https://shoppingfortaleza.co.ao/feira');

  const base = { descricao: 'x', horario: '2026-12-20T15:00', link: '', titulo: 'x' };
  assert.equal(buildNovidadeRequest({ ...base, titulo: ' ' }).ok, false);
  assert.equal(buildNovidadeRequest({ ...base, descricao: '' }).ok, false);
  assert.equal(buildNovidadeRequest({ ...base, horario: '' }).ok, false);
  assert.equal(buildNovidadeRequest({ ...base, titulo: 'a'.repeat(201) }).ok, false);
  assert.equal(buildNovidadeRequest({ ...base, link: 'javascript:alert(1)' }).ok, false);
});

test('ordena como a app: hoje e proximas, depois passadas, depois sem data', () => {
  const sorted = sortNovidades(
    [
      { horario: '2026-12-10T10:00:00Z', id: 1 },
      { id: 2 },
      { horario: '2026-12-20T15:00:00Z', id: 3 },
      { horario: '2026-12-15T18:00:00Z', id: 4 },
      { horario: '2026-12-16T08:00:00Z', id: 5 },
      { horario: '2026-12-18T09:00:00Z', id: 6 },
    ],
    now,
  );

  assert.deepEqual(sorted.map((item) => item.id), [5, 6, 3, 4, 1, 2]);
  // 23:30 UTC de 15/12 ja e 16/12 em Luanda: conta como de hoje.
  assert.equal(getNovidadeTiming('2026-12-15T23:30:00Z', now), 'upcoming');
  assert.equal(getNovidadeTiming('2026-12-15T22:59:00Z', now), 'past');
  assert.equal(getNovidadeTiming(undefined, now), 'undated');
});

test('cartao e imagem seguem a app e os limites de upload', () => {
  assert.equal(formatNovidadeCardDate('2026-12-20T14:00:00Z'), '20/12 · 15:00');
  assert.equal(formatNovidadeCardDate(undefined), '');
  assert.equal(validateNovidadeImage({ size: 1024, type: 'image/png' }), null);
  assert.match(validateNovidadeImage({ size: 1024, type: 'image/gif' }), /JPG, PNG ou WebP/);
  assert.match(validateNovidadeImage({ size: 6 * 1024 * 1024, type: 'image/jpeg' }), /5 MB/);
});
