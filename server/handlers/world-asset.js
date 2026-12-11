const ASSETS = {
  base: "https://grab3d.com/dl/woman-base-character-rigged/woman-base-character-rigged.glb",
  business: "https://grab3d.com/dl/business-woman-rigged/business-woman-rigged.glb",
  casual: "https://grab3d.com/dl/woman-in-sweater-rigged/woman-in-sweater-rigged.glb"
};

export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(405).json({ ok: false, error: "METHOD_NOT_ALLOWED" });
  }
  const character = String(req.query?.character || "");
  const source = ASSETS[character];
  if (!source) return res.status(400).json({ ok: false, error: "UNKNOWN_CHARACTER" });
  try {
    const upstream = await fetch(source, {
      headers: { "Accept": "model/gltf-binary, application/octet-stream, */*" },
      signal: AbortSignal.timeout(25000),
      redirect: "follow"
    });
    if (!upstream.ok) {
      console.error("world_asset_upstream", character, upstream.status);
      return res.status(502).json({ ok: false, error: "ASSET_SOURCE_UNAVAILABLE", status: upstream.status });
    }
    const contentType = upstream.headers.get("content-type") || "model/gltf-binary";
    const bytes = Buffer.from(await upstream.arrayBuffer());
    if (bytes.length < 12 || bytes.subarray(0, 4).toString("ascii") !== "glTF") {
      console.error("world_asset_invalid_glb", character, contentType, bytes.length);
      return res.status(502).json({ ok: false, error: "INVALID_GLTF_ASSET" });
    }
    res.setHeader("Content-Type", contentType.includes("json") ? "model/gltf-binary" : contentType);
    res.setHeader("Content-Length", String(bytes.length));
    res.setHeader("Cache-Control", "public, s-maxage=86400, stale-while-revalidate=604800");
    res.setHeader("Access-Control-Allow-Origin", "*");
    if (req.method === "HEAD") return res.status(200).end();
    return res.status(200).send(bytes);
  } catch (error) {
    console.error("world_asset_proxy", character, String(error?.message || error).slice(0, 180));
    return res.status(502).json({ ok: false, error: "ASSET_PROXY_FAILED" });
  }
}
