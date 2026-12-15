import { createAuthClient } from 'better-auth/svelte';

/** Same-origin client: requests go through the web app's `/api` proxy. */
export const authClient = createAuthClient();
