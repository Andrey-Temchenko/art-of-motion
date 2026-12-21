'use client';

import React, {useEffect} from 'react';

import {useDictionary} from '@/providers/dictionaryProvider';

import {Button} from '@/components/ui/button';

interface AdminErrorProps {
  error: Error & {digest?: string};
  retry: () => void;
}

export default function AdminError({error, retry}: AdminErrorProps) {
  const dict = useDictionary();

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex h-[50vh] flex-col items-center justify-center space-y-4 text-center">
      <h2 className="text-h2 text-foreground">{dict.ui.errorTitle}</h2>
      <p className="text-muted-foreground">{error.message || dict.ui.errorDesc}</p>
      <Button onClick={() => retry()} variant="default">
        {dict.ui.errorRetry}
      </Button>
    </div>
  );
}
