import {getRepositories} from '@/repositories';

/**
 * Signs the person out on this device only. Having no session is not an error (the proxy has already
 * removed an expired one). Any failure throws, and the session on this device may still be gone.
 */
export async function signOut(repos = getRepositories()): Promise<void> {
  await repos.auth.signOut();
}
