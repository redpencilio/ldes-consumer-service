type NextResult<T> =
  | { timedOut: true }
  | { timedOut: false; result: IteratorResult<T> };

/**
 * Groups the values of an async iterable into batches.
 *
 * - A batch is emitted as soon as it contains `batchSize` values.
 * - A partial batch is emitted when no new value arrived for `idleTimeoutMs`.
 * - A partial batch is emitted when the source is exhausted.
 *
 * When `idleTimeoutMs` is 0 or lower, partial batches are only emitted when
 * the source ends, which means a polling feed could hold a partial batch until
 * another member arrives.
 */
export async function* batchAsync<T>(
  source: AsyncIterable<T>,
  batchSize: number,
  idleTimeoutMs = 0,
): AsyncGenerator<T[]> {
  if (!Number.isInteger(batchSize) || batchSize < 1) {
    throw new Error(`batchSize should be a positive integer, got ${batchSize}`);
  }

  const iterator = source[Symbol.asyncIterator]();
  let pending = iterator.next();
  let batch: T[] = [];

  while (true) {
    // Do not drop `pending` when the timeout fires: the same promise is
    // awaited again on the next iteration, so no value is lost.
    const next = await nextWithTimeout(pending, idleTimeoutMs);

    if (next.timedOut) {
      if (batch.length > 0) {
        yield batch;
        batch = [];
      }
      continue;
    }

    if (next.result.done) {
      if (batch.length > 0) {
        yield batch;
      }
      return;
    }

    batch.push(next.result.value);
    pending = iterator.next();

    if (batch.length >= batchSize) {
      yield batch;
      batch = [];
    }
  }
}

async function nextWithTimeout<T>(
  pending: Promise<IteratorResult<T>>,
  timeoutMs: number,
): Promise<NextResult<T>> {
  if (timeoutMs <= 0) {
    return { timedOut: false, result: await pending };
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<NextResult<T>>((resolve) => {
    timer = setTimeout(() => resolve({ timedOut: true }), timeoutMs);
  });

  try {
    return await Promise.race([
      pending.then((result) => ({ timedOut: false as const, result })),
      timeout,
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}
