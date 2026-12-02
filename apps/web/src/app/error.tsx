'use client';
import { Failure } from '@unira/ui';
import { useEffect } from 'react';

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return <main id="contenu" className="flex-1"><Failure error={new Error('Un problème est survenu dans cette page. Vos données ne sont pas touchées.')} retry={reset} /></main>;
}
