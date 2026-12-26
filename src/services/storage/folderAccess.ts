export class FolderError extends Error {
  constructor(readonly code: 'permission' | 'timeout' | 'exists' | 'invalid' | 'busy', operation?: string) {
    super(`Local folder: ${code}${operation ? ' (' + operation + ')' : ''}`);
  }
}

// Bound each browser call. A timed-out permission or lookup must never resume
// the caller's sequence of writes when the browser eventually responds.
export async function folderCall<T>(operation: Promise<T>, ms = 10_000, step?: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new FolderError('timeout', step)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
