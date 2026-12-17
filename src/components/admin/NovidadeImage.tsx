'use client';

import { useState } from 'react';
import { ImageIcon } from 'lucide-react';
import Image from 'next/image';

import { getNovidadeImagePath } from '@/lib/api';

type NovidadeImageProps = {
  className?: string;
  id?: number;
  /** Chamado quando se sabe se a novidade tem imagem na API. */
  onAvailabilityChange?: (available: boolean) => void;
  previewUrl?: string | null;
  sizes: string;
  title?: string;
  version?: number;
};

/**
 * Imagem de uma novidade. A API do admin nao indica se existe imagem, por isso o
 * componente tenta carrega-la e mostra um icone quando ela nao existe.
 */
export function NovidadeImage({
  className,
  id,
  onAvailabilityChange,
  previewUrl,
  sizes,
  title,
  version = 0,
}: NovidadeImageProps) {
  const apiSrc = id ? getNovidadeImagePath(id, version) : null;
  const src = previewUrl ?? apiSrc;
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const hasImage = Boolean(src) && failedSrc !== src;

  return (
    <span className={className} data-empty={!hasImage || undefined}>
      {hasImage && src ? (
        <Image
          alt={`Imagem da novidade ${title ?? id ?? ''}`.trim()}
          fill
          onError={() => {
            setFailedSrc(src);
            if (src === apiSrc) onAvailabilityChange?.(false);
          }}
          onLoad={() => {
            if (src === apiSrc) onAvailabilityChange?.(true);
          }}
          sizes={sizes}
          src={src}
          unoptimized
        />
      ) : (
        <ImageIcon aria-hidden size={22} strokeWidth={1.5} />
      )}
    </span>
  );
}
