'use client';

import React from 'react';

import {toast} from 'sonner';

import {useDictionary} from '@/providers/dictionaryProvider';

import {Button} from '@/components/ui/button';

interface CopyEmailsButtonProps {
  emails: string[];
}

/** Copies the emails in the form a mail app takes as a list of recipients. */
export function CopyEmailsButton({emails}: CopyEmailsButtonProps) {
  const texts = useDictionary().admin.slotDetailsPage.lostPlaces;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(emails.join(', '));
      toast.success(texts.copied);
    } catch (err) {
      console.error('Copy emails error', err);
      toast.error(texts.copyFailed);
    }
  };

  return (
    <Button variant="outline" size="sm" onClick={handleCopy}>
      {texts.copyEmails}
    </Button>
  );
}
