/** Small fetch helper with retries and concurrency limiting. */

import { execFile } from "node:child_process";

/**
 * Some sandboxes route HTTPS through a proxy that Node's built-in fetch does
 * not use. `TERRACLIMA_HTTP=curl` sends requests through curl instead, which
 * honours HTTPS_PROXY and the system CA bundle.
 */
const USE_CURL = process.env.TERRACLIMA_HTTP === "curl";

function curlGet(url: string, timeoutMs: number, headers: Record<string, string>): Promise<{ status: number; body: string }> {
  const args = ["-sS", "-L", "--compressed", "-m", String(Math.ceil(timeoutMs / 1000)), "-w", "\n%{http_code}"];
  for (const [name, value] of Object.entries(headers)) args.push("-H", `${name}: ${value}`);
  args.push(url);
  return new Promise((resolve, reject) => {
    execFile("curl", args, { maxBuffer: 256 * 1024 * 1024, encoding: "utf8" }, (err, stdout, stderr) => {
      if (err) return reject(new Error(stderr.trim() || err.message));
      const cut = stdout.lastIndexOf("\n");
      resolve({ status: Number(stdout.slice(cut + 1)), body: stdout.slice(0, cut) });
    });
  });
}

export interface FetchRetryOptions {
  retries?: number;
  baseDelayMs?: number;
  timeoutMs?: number;
  headers?: Record<string, string>;
}

export async function fetchWithRetry(
  url: string,
  options: FetchRetryOptions = {},
): Promise<{ ok: boolean; status: number; body: string }> {
  const retries = options.retries ?? 4;
  const baseDelayMs = options.baseDelayMs ?? 750;
  const timeoutMs = options.timeoutMs ?? 120_000;
  let lastStatus = 0;
  let lastBody = "";

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const headers = {
        Accept: "text/csv,text/plain,*/*",
        "User-Agent": "terraclima-climate-data-v2/1.0",
        ...options.headers,
      };
      if (USE_CURL) {
        const res = await curlGet(url, timeoutMs, headers);
        lastStatus = res.status;
        lastBody = res.body;
      } else {
        const res = await fetch(url, { signal: controller.signal, headers });
        lastStatus = res.status;
        lastBody = await res.text();
      }
      const ok = lastStatus >= 200 && lastStatus < 300;
      if (ok) return { ok: true, status: lastStatus, body: lastBody };
      // Retry on 429 / 5xx
      if (lastStatus !== 429 && lastStatus < 500) {
        return { ok: false, status: lastStatus, body: lastBody };
      }
    } catch (err) {
      lastBody = err instanceof Error ? err.message : String(err);
      lastStatus = 0;
    } finally {
      clearTimeout(timer);
    }
    if (attempt < retries) {
      const delay = baseDelayMs * 2 ** attempt + Math.floor(Math.random() * 200);
      await sleep(delay);
    }
  }
  return { ok: false, status: lastStatus, body: lastBody };
}

/** One binary GET (no retries): status and body. Uses curl when TERRACLIMA_HTTP=curl. */
export async function fetchBytes(url: string, timeoutMs = 120_000): Promise<{ status: number; bytes: Buffer }> {
  const userAgent = "terraclima-climate-data-v2/1.0";
  if (!USE_CURL) {
    const res = await fetch(url, { headers: { "User-Agent": userAgent }, signal: AbortSignal.timeout(timeoutMs) });
    return { status: res.status, bytes: Buffer.from(await res.arrayBuffer()) };
  }
  return new Promise((resolve, reject) => {
    const args = ["-sS", "-L", "-m", String(Math.ceil(timeoutMs / 1000)), "-A", userAgent, "-o", "-", "-w", "%{stderr}%{http_code}", url];
    execFile("curl", args, { maxBuffer: 512 * 1024 * 1024, encoding: "buffer" }, (err, stdout, stderr) => {
      if (err) return reject(new Error(stderr.toString("utf8").trim() || err.message));
      resolve({ status: Number(stderr.toString("utf8").trim().slice(-3)), bytes: stdout });
    });
  });
}

export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  async function run(): Promise<void> {
    while (next < items.length) {
      const i = next++;
      results[i] = await worker(items[i]!, i);
    }
  }
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, () => run());
  await Promise.all(runners);
  return results;
}
