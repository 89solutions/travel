export class UpstreamError extends Error {
  constructor(source, message, status) {
    super(`${source}: ${message}`);
    this.source = source;
    this.status = status;
  }
}

/** fetch() a JSON document with a timeout and readable errors. */
export async function fetchJson(source, url, { headers = {}, timeoutMs = 10000, method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(url, {
      method,
      body,
      headers: { accept: 'application/json', 'user-agent': 'travel-nearby-departures/0.1', ...headers },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const reason = err?.name === 'TimeoutError' ? 'timed out' : err?.message || 'network error';
    throw new UpstreamError(source, reason);
  }
  if (!res.ok) {
    let detail = '';
    try {
      detail = (await res.text()).slice(0, 200);
    } catch {}
    throw new UpstreamError(source, `HTTP ${res.status}${detail ? ` ${detail}` : ''}`, res.status);
  }
  try {
    return await res.json();
  } catch {
    throw new UpstreamError(source, 'response was not JSON');
  }
}
