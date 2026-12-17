'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ExternalLink,
  ImageUp,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';

import { NovidadeImage } from '@/components/admin/NovidadeImage';
import { Pagination } from '@/components/admin/Pagination';
import { useAdminSearchQuery } from '@/components/admin/useAdminSearchQuery';
import {
  EmptyState,
  ExportButton,
  Modal,
  Notice,
} from '@/components/admin/Workspace';
import s from '@/components/admin/Workspace.module.css';
import { formatAdminDate } from '@/lib/admin-models';
import { matchesSearchQuery } from '@/lib/admin-search';
import {
  ApiError,
  clearAdminApiCache,
  createNovidade,
  deleteNovidade,
  deleteNovidadeImage,
  getNovidade,
  listAllNovidades,
  replaceNovidadeImage,
  updateNovidade,
  type Novidade,
} from '@/lib/api';
import {
  buildNovidadeRequest,
  formatNovidadeCardDate,
  fromLuandaDateTimeInput,
  getNovidadeTiming,
  NOVIDADE_IMAGE_TYPES,
  NOVIDADE_LIMITS,
  normalizeNovidadeLink,
  sortNovidades,
  toLuandaDateTimeInput,
  validateNovidadeImage,
  type NovidadeForm,
  type NovidadeTiming,
} from '@/lib/novidades';

import styles from './novidades.module.css';

const ITEMS_PER_PAGE = 10;

type Filter = 'all' | Exclude<NovidadeTiming, 'undated'>;

const FILTERS: [Filter, string][] = [
  ['all', 'Todas'],
  ['upcoming', 'Hoje e próximas'],
  ['past', 'Passadas'],
];

export function NovidadesClient() {
  const [novidades, setNovidades] = useState<Novidade[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [page, setPage] = useState(0);
  const [editor, setEditor] = useState<Novidade | 'new' | null>(null);
  const [actionId, setActionId] = useState<number | null>(null);
  const [imageVersion, setImageVersion] = useState(0);
  const { query, deferredQuery, setQuery } = useAdminSearchQuery();

  const load = useCallback(async (bypassCache = false) => {
    setLoading(true);

    try {
      if (bypassCache) clearAdminApiCache();
      setNovidades(sortNovidades(await listAllNovidades()));
      setError('');
    } catch (loadError) {
      setError(getErrorMessage(loadError, 'Não foi possível carregar as novidades.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timeoutId);
  }, [load]);

  const counts = useMemo(() => {
    const now = new Date();
    return novidades.reduce(
      (total, item) => {
        const timing = getNovidadeTiming(item.horario, now);
        if (timing !== 'undated') total[timing] += 1;
        return total;
      },
      { all: novidades.length, past: 0, upcoming: 0 } as Record<Filter, number>,
    );
  }, [novidades]);

  const filtered = useMemo(() => {
    const now = new Date();
    return novidades.filter(
      (item) =>
        (filter === 'all' || getNovidadeTiming(item.horario, now) === filter) &&
        matchesSearchQuery(deferredQuery, [item.id, item.titulo, item.descricao, item.link]),
    );
  }, [deferredQuery, filter, novidades]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const currentPage = Math.min(page, totalPages - 1);
  const visible = filtered.slice(
    currentPage * ITEMS_PER_PAGE,
    (currentPage + 1) * ITEMS_PER_PAGE,
  );

  async function openEditor(novidade: Novidade) {
    if (!novidade.id) return;

    setActionId(novidade.id);
    setSuccess('');

    try {
      setEditor(await getNovidade(novidade.id));
      setError('');
    } catch (openError) {
      setError(getErrorMessage(openError, 'Não foi possível abrir a novidade.'));
    } finally {
      setActionId(null);
    }
  }

  async function handleDelete(novidade: Novidade) {
    if (!novidade.id) return;
    if (!window.confirm(`Eliminar a novidade “${novidade.titulo ?? `#${novidade.id}`}”?`)) {
      return;
    }

    setActionId(novidade.id);
    setSuccess('');

    try {
      await deleteNovidade(novidade.id);
      await load(true);
      setSuccess('Novidade eliminada. Deixa de aparecer na app.');
    } catch (deleteError) {
      setError(getErrorMessage(deleteError, 'Não foi possível eliminar a novidade.'));
    } finally {
      setActionId(null);
    }
  }

  return (
    <div className={s.page}>
      <header className={s.heading}>
        <div>
          <h1>Novidades</h1>
          <p className={s.muted}>
            Actividades e iniciativas do Shopping, mostradas no Início da app. As promoções
            dos lojistas continuam nas Trends.
          </p>
        </div>
        <div className={s.actions}>
          <ExportButton
            name="novidades"
            disabled={loading}
            rows={[
              ['Título', 'Descrição', 'Data e hora', 'Link'],
              ...filtered.map((item) => [
                item.titulo,
                item.descricao,
                formatAdminDate(item.horario, true),
                item.link,
              ]),
            ]}
          />
          <Button
            variant="default"
            onClick={() => {
              setSuccess('');
              setEditor('new');
            }}
          >
            <Plus size={16} />
            Nova novidade
          </Button>
        </div>
      </header>

      {error ? <Notice tone="error">{error}</Notice> : null}
      {success ? <Notice tone="success">{success}</Notice> : null}

      <section className={s.panel} aria-label="Lista de novidades" aria-busy={loading}>
        <div className={s.panelHeader}>
          <div className={s.segments}>
            {FILTERS.map(([value, label]) => (
              <Button
                variant="plain"
                size="plain"
                key={value}
                className={s.segment}
                aria-pressed={filter === value}
                onClick={() => {
                  setFilter(value);
                  setPage(0);
                }}
              >
                {label} {loading ? '' : `(${counts[value]})`}
              </Button>
            ))}
          </div>
          <div className={s.toolbar}>
            <label className={s.search}>
              <Search size={16} />
              <Input
                aria-label="Pesquisar novidades"
                placeholder="Pesquisar novidades"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(0);
                }}
              />
            </label>
            <IconButton
              title="Atualizar novidades"
              aria-label="Atualizar novidades"
              disabled={loading}
              onClick={() => void load(true)}
            >
              <RefreshCw size={16} />
            </IconButton>
          </div>
        </div>

        {loading ? (
          <EmptyState>A carregar novidades...</EmptyState>
        ) : !filtered.length ? (
          <EmptyState>
            {novidades.length
              ? 'Nenhuma novidade encontrada.'
              : 'Ainda não há novidades. Crie a primeira para a mostrar no Início da app.'}
          </EmptyState>
        ) : (
          <div className={s.tableScroll}>
            <table className={s.table}>
              <thead>
                <tr>
                  <th>Novidade</th>
                  <th>Data e hora</th>
                  <th>Estado</th>
                  <th>Link</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((item) => {
                  const timing = getNovidadeTiming(item.horario);

                  return (
                    <tr key={item.id ?? item.titulo}>
                      <td>
                        <Button
                          variant="plain"
                          size="plain"
                          className={`${s.nameButton} ${styles.nameCell}`}
                          disabled={!item.id || actionId === item.id}
                          onClick={() => void openEditor(item)}
                        >
                          <NovidadeImage
                            className={styles.thumb}
                            id={item.id}
                            sizes="72px"
                            title={item.titulo}
                            version={imageVersion}
                          />
                          <span>
                            <strong>{item.titulo || 'Sem título'}</strong>
                            <small className={styles.excerpt}>{item.descricao}</small>
                          </span>
                        </Button>
                      </td>
                      <td className={styles.nowrap}>{formatAdminDate(item.horario, true)}</td>
                      <td>
                        <Badge
                          variant="secondary"
                          data-tone={timing === 'past' ? 'warning' : undefined}
                        >
                          {timing === 'upcoming'
                            ? 'Hoje ou próxima'
                            : timing === 'past'
                              ? 'Passada'
                              : 'Sem data'}
                        </Badge>
                      </td>
                      <td>
                        {item.link ? (
                          <a
                            className={styles.link}
                            href={item.link}
                            rel="noreferrer"
                            target="_blank"
                            title={item.link}
                          >
                            <ExternalLink aria-hidden size={14} />
                            Abrir
                          </a>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td>
                        <div className={s.actions}>
                          <Button
                            variant="outline"
                            disabled={!item.id || actionId === item.id}
                            onClick={() => void openEditor(item)}
                          >
                            <Pencil size={15} />
                            Editar
                          </Button>
                          <IconButton
                            title="Eliminar novidade"
                            aria-label={`Eliminar ${item.titulo ?? 'novidade'}`}
                            disabled={!item.id || actionId === item.id}
                            onClick={() => void handleDelete(item)}
                          >
                            <Trash2 size={15} />
                          </IconButton>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination
          isLoading={loading}
          page={currentPage}
          totalPages={totalPages}
          totalItems={filtered.length}
          onPageChange={setPage}
        />
      </section>

      <p className={s.muted}>
        A app mostra primeiro as novidades de hoje e as próximas, depois as que já passaram. A
        API ainda não tem data de fim: uma novidade passada continua visível até ser
        eliminada.
      </p>

      {editor ? (
        <NovidadeEditor
          imageVersion={imageVersion}
          novidade={editor === 'new' ? undefined : editor}
          onClose={() => setEditor(null)}
          onSaved={async (message, imageChanged) => {
            setEditor(null);
            if (imageChanged) setImageVersion((current) => current + 1);
            await load(true);
            setError('');
            setSuccess(message);
          }}
        />
      ) : null}
    </div>
  );
}

function NovidadeEditor({
  imageVersion,
  novidade,
  onClose,
  onSaved,
}: {
  imageVersion: number;
  novidade?: Novidade;
  onClose: () => void;
  onSaved: (message: string, imageChanged: boolean) => Promise<void>;
}) {
  const [form, setForm] = useState<NovidadeForm>(() => ({
    descricao: novidade?.descricao ?? '',
    horario: toLuandaDateTimeInput(novidade?.horario ?? nextFullHour()),
    link: novidade?.link ?? '',
    titulo: novidade?.titulo ?? '',
  }));
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [hasCurrentImage, setHasCurrentImage] = useState(false);
  const [removeImage, setRemoveImage] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const previewRef = useRef<string | null>(null);

  useEffect(
    () => () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    },
    [],
  );

  function field(key: keyof NovidadeForm, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function chooseFile(nextFile: File | null) {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    const url = nextFile ? URL.createObjectURL(nextFile) : null;
    previewRef.current = url;
    setFile(nextFile);
    setPreviewUrl(url);
    if (nextFile) setRemoveImage(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = buildNovidadeRequest(form);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    setBusy(true);
    setError('');

    let saved: Novidade;
    try {
      saved = novidade?.id
        ? await updateNovidade(novidade.id, result.request)
        : await createNovidade(result.request);
    } catch (saveError) {
      setError(getErrorMessage(saveError, 'Não foi possível guardar a novidade.'));
      setBusy(false);
      return;
    }

    const id = saved?.id ?? novidade?.id;
    const verb = novidade?.id ? 'atualizada' : 'publicada';
    let imageChanged = false;

    try {
      if (id && file) {
        await replaceNovidadeImage(id, file);
        imageChanged = true;
      } else if (id && removeImage && hasCurrentImage) {
        await deleteNovidadeImage(id);
        imageChanged = true;
      }
    } catch (imageError) {
      // O texto ja ficou gravado: fechar e avisar, em vez de deixar o formulario num estado ambiguo.
      await onSaved(
        `Novidade ${verb}, mas a imagem não foi ${file ? 'enviada' : 'removida'}: ${getErrorMessage(imageError, 'erro da API')}. Abra-a para tentar de novo.`,
        false,
      );
      return;
    }

    await onSaved(`Novidade ${verb} com sucesso.`, imageChanged);
  }

  const showsImage = Boolean(previewUrl) || (hasCurrentImage && !removeImage);
  const cardDate = formatNovidadeCardDate(fromLuandaDateTimeInput(form.horario));
  const cardLink = normalizeNovidadeLink(form.link);

  return (
    <Modal
      title={novidade?.id ? 'Editar novidade' : 'Nova novidade'}
      busy={busy}
      onClose={onClose}
      wide
    >
      <div className={styles.editor}>
        <form className={s.form} onSubmit={handleSubmit} noValidate>
          <label>
            Título
            <Input
              maxLength={NOVIDADE_LIMITS.titulo}
              onChange={(event) => field('titulo', event.target.value)}
              placeholder="Ex.: Feira de artesanato"
              required
              value={form.titulo}
            />
          </label>
          <label>
            <span className={styles.labelRow}>
              Descrição
              <small>
                {form.descricao.length}/{NOVIDADE_LIMITS.descricao}
              </small>
            </span>
            <Textarea
              maxLength={NOVIDADE_LIMITS.descricao}
              onChange={(event) => field('descricao', event.target.value)}
              placeholder="O que vai acontecer, onde e para quem."
              required
              rows={4}
              value={form.descricao}
            />
          </label>
          <div className={s.detailGrid}>
            <label>
              Data e hora (Luanda)
              <Input
                onChange={(event) => field('horario', event.target.value)}
                required
                type="datetime-local"
                value={form.horario}
              />
            </label>
            <label>
              Link (opcional)
              <Input
                inputMode="url"
                maxLength={NOVIDADE_LIMITS.link}
                onChange={(event) => field('link', event.target.value)}
                placeholder="https://..."
                value={form.link}
              />
            </label>
          </div>
          <div className={styles.imageField}>
            <span>Imagem de capa</span>
            <label className={styles.filePicker}>
              <ImageUp aria-hidden size={15} />
              <span>{file ? file.name : showsImage ? 'Substituir imagem' : 'Selecionar imagem'}</span>
              <input
                accept={NOVIDADE_IMAGE_TYPES.join(',')}
                className={styles.fileInput}
                disabled={busy}
                onChange={(event) => {
                  const nextFile = event.target.files?.[0] ?? null;
                  const fileError = nextFile ? validateNovidadeImage(nextFile) : null;
                  event.target.value = '';
                  if (fileError) {
                    setError(fileError);
                    return;
                  }
                  setError('');
                  chooseFile(nextFile);
                }}
                type="file"
              />
            </label>
            <div className={styles.imageActions}>
              {file ? (
                <Button type="button" variant="outline" onClick={() => chooseFile(null)}>
                  <X size={15} />
                  Não usar esta imagem
                </Button>
              ) : hasCurrentImage ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setRemoveImage((current) => !current)}
                >
                  {removeImage ? <ImageUp size={15} /> : <Trash2 size={15} />}
                  {removeImage ? 'Manter a imagem atual' : 'Remover a imagem atual'}
                </Button>
              ) : null}
            </div>
            <small className={s.muted}>
              JPG, PNG ou WebP até 5 MB, na horizontal. Sem imagem, a app usa uma imagem do
              Shopping.
            </small>
          </div>

          {error ? <Notice tone="error">{error}</Notice> : null}

          <footer className={s.footer}>
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
              Cancelar
            </Button>
            <Button type="submit" variant="default" disabled={busy}>
              {novidade?.id ? <Save size={16} /> : <Plus size={16} />}
              {busy ? 'A guardar...' : novidade?.id ? 'Guardar alterações' : 'Publicar novidade'}
            </Button>
          </footer>
        </form>

        <figure className={styles.previewPanel}>
          <figcaption>Como aparece na app</figcaption>
          <div className={styles.card} data-has-image={showsImage || undefined}>
            {novidade?.id || previewUrl ? (
              <NovidadeImage
                className={styles.cardImage}
                id={removeImage && !previewUrl ? undefined : novidade?.id}
                onAvailabilityChange={setHasCurrentImage}
                previewUrl={previewUrl}
                sizes="343px"
                title={form.titulo}
                version={imageVersion}
              />
            ) : null}
            <span className={styles.cardShade} />
            <span className={styles.cardCopy}>
              {cardDate ? <small>{cardDate}</small> : null}
              <strong>{form.titulo.trim() || 'Título da novidade'}</strong>
              {form.descricao.trim() ? <span>{form.descricao.trim()}</span> : null}
              {cardLink ? <em>Saber mais</em> : null}
            </span>
          </div>
          <p className={s.muted}>
            Pré-visualização aproximada do cartão do Início. O texto longo é cortado na app.
          </p>
        </figure>
      </div>
    </Modal>
  );
}

function nextFullHour() {
  const date = new Date();
  date.setMinutes(0, 0, 0);
  date.setHours(date.getHours() + 1);
  return date;
}

function getErrorMessage(error: unknown, fallback: string) {
  if (error instanceof ApiError || error instanceof Error) {
    return error.message || fallback;
  }

  return fallback;
}
