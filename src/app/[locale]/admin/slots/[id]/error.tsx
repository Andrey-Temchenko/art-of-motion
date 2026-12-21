'use client';

import React, {useEffect} from 'react';

import {useDictionary} from '@/providers/dictionaryProvider';

import {Button} from '@/components/ui/button';

interface SlotDetailsErrorProps {
  error: Error & {digest?: string};
  retry: () => void;
}

export default function SlotDetailsError({error, retry}: SlotDetailsErrorProps) {
  const dict = useDictionary();

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="bg-card flex min-h-[400px] flex-col items-center justify-center space-y-4 rounded-xl border p-8 text-center shadow-sm">
      <div className="space-y-2">
        <h2 className="text-2xl font-bold tracking-tight">{dict.ui.errorTitle}</h2>
        <p className="text-muted-foreground">{dict.ui.errorDesc}</p>
      </div>
      <Button onClick={() => retry()}>{dict.ui.errorRetry}</Button>
    </div>
  );
}
