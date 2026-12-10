(()=> {
  const imageIntent = /(?:(?:اعمل|اعملي|ولد|ولدي|انشئ|أنشئ|صمم|صممي|ارسم|ارسمي|جهز|جهزي|عاوز|عاوزة|عايزة|محتاج|محتاجة|وريني|هاتلي|ابعتلي|generate|create|draw|make)[\s\S]{0,45}(?:صورة|صوره|صور|image|picture|artwork)|(?:صورة|صوره|صور|image|picture)[\s\S]{0,45}(?:لسارة|لداليا|لي|للمشهد|للشخصية|للملابس|للخلفية|عن|بـ|of|with|based on))/i;
  function bubble(text) {
    const node = document.createElement("div");
    node.className = "bubble sara";
    const label = document.createElement("span");
    label.className = "speaker";
    label.textContent = "توليد صورة";
    node.append(label, document.createTextNode(text));
    document.querySelector("#messages")?.append(node);
    return node;
  }
  async function generate(prompt, persona) {
    const messages = [...document.querySelectorAll("#messages .bubble")].slice(-18).map(node => node.innerText || node.textContent || "");
    const context = messages.join("\n").slice(-9000);
    const code = localStorage.getItem("aw_access_code") || "";
    const status = bubble("بجمع تفاصيل طلبك من المحادثة وبجهّز الصورة...");
    const response = await fetch("/api/image", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Workforce-Access-Code": code },
      body: JSON.stringify({ prompt, context: "الشخصية/المساحة الحالية: " + persona + "\n" + context })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok || !data.imageData) {
      status.textContent = data.message || "تعذر توليد الصورة.";
      throw new Error(data.message || "تعذر توليد الصورة.");
    }
    status.textContent = "";
    const img = document.createElement("img");
    img.alt = "الصورة التي تم توليدها بناءً على المحادثة";
    img.loading = "lazy";
    img.style.cssText = "display:block;max-width:100%;height:auto;border-radius:14px;margin-top:8px";
    img.src = "data:" + data.mimeType + ";base64," + data.imageData;
    const save = document.createElement("a");
    save.href = img.src;
    save.download = "ai-workforce-generated-image." + (data.mimeType.includes("png") ? "png" : data.mimeType.includes("webp") ? "webp" : "jpg");
    save.textContent = "حفظ الصورة";
    save.style.cssText = "display:inline-block;margin-top:10px;color:#b9a0df";
    status.append(img, save);
    document.querySelector("#messages")?.scrollTo({ top: document.querySelector("#messages").scrollHeight, behavior: "smooth" });
    return data;
  }
  window.AWImageChat = { isImageRequest: value => imageIntent.test(String(value || "")), generate };
})();