/**
 * Talks to our own `/api` routes from the browser. Answers come back as
 * JSON; a problem comes back as `{ error }` and is thrown as an ApiProblem
 * whose message can be shown to the person as it is.
 */

export class ApiProblem extends Error {
  constructor(
    public status: number,
    message: string,
    public data: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

/** GET when there is no body, POST when there is. */
export async function api<T>(path: string, body?: unknown, headers?: Record<string, string>, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? headers : { ...headers, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal,
    });
  } catch {
    throw new ApiProblem(0, "No connection. Check the internet and try again.");
  }
  // A cut-off response or an HTML error page is never an acknowledgment.
  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!data || typeof data !== "object") {
    throw new ApiProblem(0, "We couldn’t read the response. Check your connection and try again.");
  }
  if (!response.ok) {
    throw new ApiProblem(response.status, typeof data.error === "string" ? data.error : "Something went wrong. Please try again.", data);
  }
  return data as T;
}

export function problemMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}
