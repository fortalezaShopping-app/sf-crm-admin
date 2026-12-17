/**
 * Regras das Novidades do painel (sem dependencias de React, para os testes).
 * Datas sempre na hora de Luanda (UTC+1, sem hora de verao), como no resto do painel.
 */

export const NOVIDADE_LIMITS = {
  descricao: 2000,
  link: 2000,
  titulo: 200,
} as const;

export const NOVIDADE_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const NOVIDADE_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

const LUANDA_OFFSET_MS = 60 * 60 * 1000;

export type NovidadeForm = {
  descricao: string;
  horario: string;
  link: string;
  titulo: string;
};

export type NovidadeTiming = 'upcoming' | 'past' | 'undated';

/** Valor de um <input type="datetime-local"> (AAAA-MM-DDTHH:MM) na hora de Luanda. */
export function toLuandaDateTimeInput(value?: string | Date) {
  const time =
    value instanceof Date ? value.getTime() : value ? Date.parse(value) : NaN;

  if (!Number.isFinite(time)) {
    return '';
  }

  return new Date(time + LUANDA_OFFSET_MS).toISOString().slice(0, 16);
}

/** Converte o valor do campo (hora de Luanda) em ISO 8601 UTC, ou undefined se invalido. */
export function fromLuandaDateTimeInput(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    return undefined;
  }

  const time = Date.parse(`${value}:00+01:00`);
  return Number.isFinite(time) ? new Date(time).toISOString() : undefined;
}

/**
 * Link pronto a gravar: aceita http(s), mailto e tel; um endereco sem esquema
 * ("www.exemplo.ao") passa a https. Devolve null se o link nao for aceitavel.
 */
export function normalizeNovidadeLink(value: string) {
  const link = value.trim();

  if (!link) {
    return '';
  }

  if (/\s/.test(link)) {
    return null;
  }

  if (/^(mailto|tel):.+/i.test(link)) {
    return link;
  }

  const candidate = /^https?:\/\//i.test(link)
    ? link
    : /^[a-z][a-z0-9+.-]*:/i.test(link)
      ? null
      : `https://${link.replace(/^\/+/, '')}`;

  if (!candidate) {
    return null;
  }

  try {
    const url = new URL(candidate);
    return url.hostname.includes('.') ? candidate : null;
  } catch {
    return null;
  }
}

/** Valida o formulario e devolve o pedido para a API, ou a primeira mensagem de erro. */
export function buildNovidadeRequest(form: NovidadeForm):
  | { ok: true; request: { descricao: string; horario: string; link?: string; titulo: string } }
  | { ok: false; error: string } {
  const titulo = form.titulo.trim();
  const descricao = form.descricao.trim();

  if (!titulo) return { ok: false, error: 'Indique o título da novidade.' };
  if (titulo.length > NOVIDADE_LIMITS.titulo) {
    return { ok: false, error: `O título pode ter até ${NOVIDADE_LIMITS.titulo} caracteres.` };
  }
  if (!descricao) return { ok: false, error: 'Escreva a descrição da novidade.' };
  if (descricao.length > NOVIDADE_LIMITS.descricao) {
    return {
      ok: false,
      error: `A descrição pode ter até ${NOVIDADE_LIMITS.descricao} caracteres.`,
    };
  }

  const horario = fromLuandaDateTimeInput(form.horario);
  if (!horario) return { ok: false, error: 'Indique a data e a hora da novidade.' };

  const link = normalizeNovidadeLink(form.link);
  if (link === null) {
    return {
      ok: false,
      error: 'O link não é válido. Use um endereço como https://shoppingfortaleza.co.ao.',
    };
  }
  if (link.length > NOVIDADE_LIMITS.link) {
    return { ok: false, error: `O link pode ter até ${NOVIDADE_LIMITS.link} caracteres.` };
  }

  return {
    ok: true,
    request: { descricao, horario, titulo, ...(link ? { link } : {}) },
  };
}

/** Hoje ou futura conta como "proxima"; o dia e o de Luanda. */
export function getNovidadeTiming(horario: string | undefined, now = new Date()): NovidadeTiming {
  const time = horario ? Date.parse(horario) : NaN;

  if (!Number.isFinite(time)) {
    return 'undated';
  }

  const wallClock = new Date(now.getTime() + LUANDA_OFFSET_MS);
  wallClock.setUTCHours(0, 0, 0, 0);
  const startOfToday = wallClock.getTime() - LUANDA_OFFSET_MS;

  return time >= startOfToday ? 'upcoming' : 'past';
}

/** Mesma ordem que a app: proximas (a mais proxima primeiro), passadas (a mais recente primeiro), sem data. */
export function sortNovidades<T extends { horario?: string }>(items: T[], now = new Date()) {
  const groups: Record<NovidadeTiming, number> = { past: 1, undated: 2, upcoming: 0 };

  return [...items].sort((left, right) => {
    const leftTiming = getNovidadeTiming(left.horario, now);
    const rightTiming = getNovidadeTiming(right.horario, now);

    if (leftTiming !== rightTiming) {
      return groups[leftTiming] - groups[rightTiming];
    }

    if (leftTiming === 'undated') return 0;

    const difference = Date.parse(left.horario ?? '') - Date.parse(right.horario ?? '');
    return leftTiming === 'upcoming' ? difference : -difference;
  });
}

/** "20/12 · 15:00", como aparece no cartao da app. */
export function formatNovidadeCardDate(horario?: string) {
  const value = toLuandaDateTimeInput(horario);

  if (!value) return '';

  const [, month, day] = value.slice(0, 10).split('-');
  return `${day}/${month} · ${value.slice(11, 16)}`;
}

export function validateNovidadeImage(file: File | { size: number; type: string }) {
  if (!NOVIDADE_IMAGE_TYPES.includes(file.type)) {
    return 'Escolha uma imagem JPG, PNG ou WebP.';
  }

  if (file.size > NOVIDADE_IMAGE_MAX_BYTES) {
    return 'A imagem pode ter até 5 MB.';
  }

  return null;
}
