import {useSearchParams} from 'next/navigation';

import {REQUESTED_ADDRESS_PARAM} from '@/config/navigation';

/**
 * The address the person was going to when they were sent to sign in, or null. It comes from a link anyone
 * can write: pass it to `getSignedInPath` before going there.
 */
export const useRequestedAddress = (): string | null => useSearchParams().get(REQUESTED_ADDRESS_PARAM);
