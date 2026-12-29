import type { User } from "firebase/auth";

type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

/** Retry one rejected Firebase token after explicitly refreshing it. */
export async function authenticatedFetch(
  user: User,
  input: RequestInfo | URL,
  init: RequestInit = {},
  fetcher: Fetcher = fetch,
): Promise<Response> {
  const send = async (forceRefresh: boolean) => {
    const token = await user.getIdToken(forceRefresh);
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token}`);
    return fetcher(input, { ...init, headers });
  };

  const response = await send(false);
  return response.status === 401 ? send(true) : response;
}
