import {getRepositories} from '@/repositories';

/**
 * Signs the person out on this device only. An already expired session is not an error; any other
 * failure throws, and the session on this device may still be gone.
 */
export async function signOut(repos = getRepositories()): Promise<void> {
  await repos.auth.signOut();
}
