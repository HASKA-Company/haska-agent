export interface SseEvent {
  event?: string;
  data: string;
  id?: string;
}

/**
 * Incremental Server-Sent Events (SSE) parser supporting LF and CRLF,
 * multi-line data fields, comments, and chunk boundaries split mid-line.
 */
export async function* parseSseStream(
  stream: ReadableStream<Uint8Array>,
  signal?: AbortSignal,
): AsyncGenerator<SseEvent> {
  const reader = stream.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let currentEvent: string | undefined;
  let currentId: string | undefined;
  let dataLines: string[] = [];

  const flushEvent = (): SseEvent | null => {
    if (dataLines.length === 0 && !currentEvent) {
      return null;
    }
    const ev: SseEvent = {
      event: currentEvent,
      id: currentId,
      data: dataLines.join('\n'),
    };
    currentEvent = undefined;
    currentId = undefined;
    dataLines = [];
    return ev;
  };

  try {
    while (true) {
      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let newlineIdx: number;
      while ((newlineIdx = buffer.indexOf('\n')) !== -1) {
        let line = buffer.slice(0, newlineIdx);
        buffer = buffer.slice(newlineIdx + 1);
        if (line.endsWith('\r')) {
          line = line.slice(0, -1);
        }

        if (line === '') {
          const ev = flushEvent();
          if (ev) yield ev;
          continue;
        }

        if (line.startsWith(':')) {
          // SSE comment / keep-alive heartbeat.
          continue;
        }

        const colonIdx = line.indexOf(':');
        const field = colonIdx === -1 ? line : line.slice(0, colonIdx);
        let fieldVal = colonIdx === -1 ? '' : line.slice(colonIdx + 1);
        if (fieldVal.startsWith(' ')) {
          fieldVal = fieldVal.slice(1);
        }

        if (field === 'event') {
          currentEvent = fieldVal;
        } else if (field === 'data') {
          dataLines.push(fieldVal);
        } else if (field === 'id') {
          currentId = fieldVal;
        }
      }
    }

    buffer += decoder.decode();
    if (buffer.trim().length > 0) {
      const remaining = buffer.trim();
      if (remaining.startsWith('data:')) {
        dataLines.push(remaining.slice(5).trimStart());
      }
    }
    const trailing = flushEvent();
    if (trailing) yield trailing;
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore already-released reader.
    }
  }
}
