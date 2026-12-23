/**
 * Told each time the server answers a call of the page: the sign that it is
 * there, whatever the realtime link says of it.
 */
export class ServerAnswers {
  private readonly listeners = new Set<() => void>();

  tell(): void {
    for (const listener of [...this.listeners]) listener();
  }

  listen(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export const serverAnswers = new ServerAnswers();

/** A fetch that tells of the server's answers. */
export function tellingAnswers(
  send: typeof fetch,
  answers: ServerAnswers = serverAnswers,
): (url: RequestInfo | URL, init?: RequestInit) => Promise<Response> {
  return async (url, init) => {
    const response = await send(url, init);
    // A proxy answers for a server that is away, and never that all is well.
    if (response.ok) answers.tell();
    return response;
  };
}
