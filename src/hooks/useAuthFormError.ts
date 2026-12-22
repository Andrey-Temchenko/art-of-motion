import {useDictionary} from '@/providers/dictionaryProvider';

export function useAuthFormError() {
  const dict = useDictionary();

  const getErrorMessage = (message?: string): string | null => {
    if (!message) return null;
    const errors = dict.auth.errors as Record<string, string>;
    return errors[message] || message;
  };

  return {getErrorMessage};
}
