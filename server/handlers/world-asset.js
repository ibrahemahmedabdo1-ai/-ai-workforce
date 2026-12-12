const MODELS = {
  // Grab3D's public model API is the source of truth. Resolve the current
  // rigged GLB URL from its manifest instead of guessing /dl/ filenames.
  base: "woman-base-character",
  business: "business-woman",
  casual: "woman-in-sweater"
};

const API = "https://grab3d.com/api/v1/models/";
const allowedDownloadHost = "grab3d.com";

async function resolveRiggedGlb(slug) {
  const response = await fetch(API + encodeURIComponent(slug) + ".json", {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(12000),
    redirect: "error"
  });
  if (!response.ok) throw new Error("MODEL_MANIFEST_HTTP_" + response.status);
  const model = await response.json();
  const files = Array.isArray(model?.rigged?.files) ? model.rigged.files : [];
  const file = files.find((item) =>
    String(item?.format || "").toLowerCase() === "glb" &&
    typeof item?.url === "string"
  );
  if (!file) throw new Error("RIGGED_GLB_NOT_LISTED");
  const url = new URL(file.url);
  if (url.protocol !== "https:" || url.hostname !== allowedDownloadHost) {
    throw new Error("UNTRUSTED_ASSET_URL");
  }
  return { url: url.toString(), bytes: Number(file.bytes) || null, file: String(file.file || "") };
}

export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(405).json({ ok: false, error: "METHOD_NOT_ALLOWED" });
  }
  const character = String(req.query?.character || "");
  const slug = MODELS[character];
  if (!slug) return res.status(400).json({ ok: false, error: "UNKNOWN_CHARACTER" });

  try {
    const source = await resolveRiggedGlb(slug);
    const upstream = await fetch(source, {
      headers: { Accept: "model/gltf-binary, application/octet-stream, */*" },
      signal: AbortSignal.timeout(30000),
      redirect: "follow"
    });
    if (!upstream.ok) {
      console.error("world_asset_upstream", character, upstream.status);
      return res.status(502).json({ ok: false, error: "ASSET_SOURCE_UNAVAILABLE", status: upstream.status });
    }
    if (req.method === "HEAD") {\n      const length = upstream.headers.get("content-length");\n      if (length) res.setHeader("Content-Length", length);\n      res.setHeader("Content-Type", "model/gltf-binary");\n      res.setHeader("Cache-Control", "public, s-maxage=86400, stale-while-revalidate=604800");\n      return res.status(200).end();\n    }\n    const bytes = Buffer.from(await upstream.arrayBuffer());
    if (bytes.length < 12 || bytes.subarray(0, 4).toString("ascii") !== "glTF") {
      console.error("world_asset_invalid_glb", character, bytes.length);
      return res.status(502).json({ ok: false, error: "INVALID_GLTF_ASSET" });
    }
    res.setHeader("Content-Type", "model/gltf-binary");
    res.setHeader("Content-Length", String(bytes.length));
    res.setHeader("Cache-Control", "public, s-maxage=86400, stale-while-revalidate=604800");
    res.setHeader("Access-Control-Allow-Origin", "*");
    if (req.method === "HEAD") return res.status(200).end();
    return res.status(200).send(bytes);
  } catch (error) {
    console.error("world_asset_resolve_or_proxy", character, String(error?.message || error).slice(0, 180));
    return res.status(502).json({
      ok: false,
      error: "ASSET_PROXY_FAILED",
      reason: String(error?.message || error).slice(0, 120)
    });
  }
}
