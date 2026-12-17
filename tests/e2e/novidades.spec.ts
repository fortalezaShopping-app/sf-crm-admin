import { expect, test as base, type APIRequestContext } from '@playwright/test';

const test = base.extend<{ backend: APIRequestContext }>({
  backend: async ({ playwright }, runFixture) => {
    const api = await playwright.request.newContext({
      baseURL: 'https://127.0.0.1:4443',
      ignoreHTTPSErrors: true,
    });
    await runFixture(api);
    await api.dispose();
  },
});

type RecordedRequest = { body?: Record<string, unknown>; method: string; path: string };

const png = {
  name: 'capa.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL1sAAAAASUVORK5CYII=',
    'base64',
  ),
};

function tokenFor(role: string) {
  return `local.${Buffer.from(
    JSON.stringify({ sub: '999', role, exp: Math.floor(Date.now() / 1000) + 3600 }),
  ).toString('base64url')}.test`;
}

async function recorded(backend: APIRequestContext) {
  return (await (await backend.get('/__requests')).json()) as RecordedRequest[];
}

test.beforeEach(async ({ backend, context }) => {
  await backend.get('/__reset');
  await context.addCookies([
    { name: 'sf-admin-token', value: tokenFor('ADMIN'), domain: 'localhost', path: '/' },
  ]);
});

for (const width of [1440, 390]) {
  test(`lista as novidades pela ordem da app a ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await page.goto('/dashboard/novidades');
    await expect(page.getByRole('heading', { name: 'Novidades', exact: true })).toBeVisible();
    await expect(page.getByText(/^A carregar/)).toHaveCount(0);

    const rows = page.locator('tbody tr');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText('Workshop Mecofarma');
    await expect(rows.nth(0)).toContainText('Hoje ou próxima');
    await expect(rows.nth(1)).toContainText('Feira de artesanato');
    await expect(rows.nth(1)).toContainText('Passada');
    await expect(page.getByRole('link', { name: /Novidades/ })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await page.getByRole('button', { name: /^Passadas/ }).click();
    await expect(rows).toHaveCount(1);
    await expect(rows.nth(0)).toContainText('Feira de artesanato');

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBe(true);
    await page.screenshot({ path: `test-results/novidades-${width}.png`, fullPage: true });
    expect(errors).toEqual([]);
  });
}

test('cria uma novidade com imagem e envia o pedido no formato da API', async ({
  backend,
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/dashboard/novidades');
  await page.getByRole('button', { name: 'Nova novidade' }).click();

  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Título').fill('Feira de Natal');
  await dialog.getByLabel(/^Descrição/).fill('Bancas de artesanato e música ao vivo.');
  await dialog.getByLabel('Data e hora (Luanda)').fill('2027-01-10T15:30');
  await dialog.getByLabel('Link (opcional)').fill('shoppingfortaleza.co.ao/natal');
  await dialog.locator('input[type=file]').setInputFiles(png);

  // A pre-visualizacao replica o cartao da app.
  await expect(dialog.getByText('10/01 · 15:30')).toBeVisible();
  await expect(dialog.getByText('Saber mais')).toBeVisible();
  await page.screenshot({ path: 'test-results/novidades-editor-1440.png' });

  await dialog.getByRole('button', { name: 'Publicar novidade' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'publicada com sucesso' })).toBeVisible();
  await expect(page.locator('tbody tr')).toHaveCount(3);

  const requests = await recorded(backend);
  const created = requests.find((r) => r.method === 'POST' && r.path === '/api/admin/novidades');
  expect(created?.body).toEqual({
    descricao: 'Bancas de artesanato e música ao vivo.',
    horario: '2027-01-10T14:30:00.000Z',
    link: 'https://shoppingfortaleza.co.ao/natal',
    titulo: 'Feira de Natal',
  });
  expect(
    requests.some((r) => r.method === 'PUT' && r.path === '/api/admin/novidades/3/imagem'),
  ).toBe(true);
});

test('edita, remove a imagem e elimina uma novidade', async ({ backend, page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/dashboard/novidades');

  const firstRow = page.locator('tbody tr').first();
  await firstRow.getByRole('button', { name: 'Editar' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Título')).toHaveValue('Workshop Mecofarma');

  // A imagem atual foi carregada pela rota publica, por isso pode ser removida.
  await dialog.getByRole('button', { name: 'Remover a imagem atual' }).click();
  await dialog.getByLabel('Título').fill('Workshop Mecofarma (2.ª edição)');
  await dialog.getByRole('button', { name: 'Guardar alterações' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'atualizada com sucesso' })).toBeVisible();

  let requests = await recorded(backend);
  expect(
    requests.find((r) => r.method === 'PUT' && r.path === '/api/admin/novidades/1')?.body,
  ).toMatchObject({ titulo: 'Workshop Mecofarma (2.ª edição)' });
  expect(
    requests.some((r) => r.method === 'DELETE' && r.path === '/api/admin/novidades/1/imagem'),
  ).toBe(true);

  page.once('dialog', (confirm) => void confirm.accept());
  await page
    .locator('tbody tr', { hasText: 'Feira de artesanato' })
    .getByRole('button', { name: /^Eliminar/ })
    .click();
  await expect(page.getByRole('status').filter({ hasText: 'Novidade eliminada' })).toBeVisible();
  await expect(page.locator('tbody tr')).toHaveCount(1);

  requests = await recorded(backend);
  expect(
    requests.some((r) => r.method === 'DELETE' && r.path === '/api/admin/novidades/2'),
  ).toBe(true);
});

test('recusa links inseguros antes de chamar a API', async ({ backend, page }) => {
  await page.goto('/dashboard/novidades');
  await page.getByRole('button', { name: 'Nova novidade' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Título').fill('Teste');
  await dialog.getByLabel(/^Descrição/).fill('Teste');
  await dialog.getByLabel('Link (opcional)').fill('javascript:alert(1)');
  await dialog.getByRole('button', { name: 'Publicar novidade' }).click();

  await expect(dialog.getByRole('alert')).toContainText('O link não é válido');
  const requests = await recorded(backend);
  expect(requests.some((r) => r.method === 'POST' && r.path === '/api/admin/novidades')).toBe(
    false,
  );
});
