// Probes candidate URLs for a binary asset and reports the REAL outcome of each (HTTP status, type, size, glTF magic).
// Pure ES module: no DOM and no three.js, so it can be unit-tested under node.
async function readMagicBytes(response) {
  const reader = response.body?.getReader?.();
  if (!reader) return new Uint8Array(await response.arrayBuffer()).subarray(0, 4);
  const chunks = [];
  let total = 0;
  try {
    while (total < 4) {
      const part = await reader.read();
      if (part.done) break;
      if (part.value?.length) { chunks.push(part.value); total += part.value.length; }
    }
  } finally {
    try { await reader.cancel(); } catch { /* the stream may already be closed */ }
  }
  const out = new Uint8Array(Math.min(4, total));
  let offset = 0;
  for (const chunk of chunks) {
    const take = Math.min(chunk.length, out.length - offset);
    out.set(chunk.subarray(0, take), offset);
    offset += take;
    if (offset >= out.length) break;
  }
  return out;
}

export async function probeAsset(url, fetchImpl = globalThis.fetch) {
  const r = { url, ok: false, status: 0, contentType: "", bytes: null, magic: false, error: "" };
  try {
    const res = await fetchImpl(url, { headers: { Range: "bytes=0-11" }, cache: "no-store" });
    r.status = res.status;
    r.contentType = res.headers.get("content-type") || "";
    const range = res.headers.get("content-range");
    const len = res.headers.get("content-length");
    if (range && /\/(\d+)$/.test(range)) r.bytes = Number(range.match(/\/(\d+)$/)[1]);
    else if (res.status === 200 && len) r.bytes = Number(len);
    if (res.status === 200 || res.status === 206) {
      const head = await readMagicBytes(res);
      r.magic = head.length === 4 && String.fromCharCode(...head) === "glTF";
      if (!r.magic) r.error = /html/i.test(r.contentType) ? "الخادم أعاد صفحة HTML بدل ملف GLB" : "الملف ليس بصيغة glTF Binary";
      r.ok = r.magic;
    } else {
      r.error = "HTTP " + res.status;
    }
  } catch (e) {
    r.error = "فشل الاتصال: " + (e && e.message ? e.message : String(e));
  }
  return r;
}

export async function probeCandidates(urls, fetchImpl) {
  const out = [];
  for (const u of [...new Set(urls)]) out.push(await probeAsset(u, fetchImpl));
  return out;
}

export function describeProbe(results) {
  return results.map(r => r.url + " → " + (r.ok ? "OK " + r.status + (r.bytes ? " " + r.bytes + "B" : "") : (r.status ? "HTTP " + r.status + " " : "") + (r.error || "فشل"))).join(" | ");
}
