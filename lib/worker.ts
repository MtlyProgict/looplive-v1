export async function workerRequest(path: string, body?: unknown, method = 'POST') {
  const base = process.env.STREAM_WORKER_URL;
  const token = process.env.STREAM_WORKER_TOKEN;
  if (!base || !token) throw new Error('Streaming worker is not configured');
  const response = await fetch(`${base.replace(/\/$/, '')}${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-worker-token': token },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
    signal: AbortSignal.timeout(25_000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail || data.error || `Worker returned ${response.status}`);
  return data;
}
