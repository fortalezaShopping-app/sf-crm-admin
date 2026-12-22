import { redirect } from 'next/navigation';

import { FATURAS_ATIVAS } from '@/lib/features';

import { ComprovativosClient } from './comprovativos-client';

export default function ComprovativosPage() {
  if (!FATURAS_ATIVAS) {
    redirect('/dashboard');
  }

  return <ComprovativosClient />;
}
