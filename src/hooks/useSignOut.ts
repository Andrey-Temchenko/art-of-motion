import {useRouter} from 'next/navigation';

import {toast} from 'sonner';

import {ROUTES, buildRoute} from '@/config/navigation';

import {useDictionary} from '@/providers/dictionaryProvider';

import {signOutAction} from '@/actions/auth';

export const useSignOut = () => {
  const router = useRouter();
  const dict = useDictionary();

  const handleSignOut = async (locale: string) => {
    try {
      const result = await signOutAction({});
      if (result.success) {
        router.push(buildRoute(locale, ROUTES.MARKETING.HOME));
      } else {
        toast.error(dict.actionErrors[result.error]);
      }
    } catch (error) {
      console.error('Sign out error', error);
      toast.error(dict.actionErrors.UNEXPECTED);
    }
    // After a failure too: the session on this device may be gone anyway, and the refresh shows whether it is.
    router.refresh();
  };

  return {handleSignOut};
};
