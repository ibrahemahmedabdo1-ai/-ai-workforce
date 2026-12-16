// Probes candidate URLs for a binary asset and reports the REAL outcome of each (HTTP status, type, size, glTF magic).
// Pure ES module: no DOM and no three.js, so it can be unit-tested under node.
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
      const head = new Uint8Array(await res.arrayBuffer()).subarray(0, 4);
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
