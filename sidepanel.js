const DEFAULT_SETTINGS = {
  provider: "gemini",
  baseUrl: "https://api.openai.com/v1",
  apiKey: "",
  model: "gemini-3.5-flash-lite",
  targetLang: "简体中文",
  fastMode: true,
  useContext: true,
  extraPrompt: ""
};

const PROVIDER_DEFAULTS = {
  gemini: {
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    model: "gemini-3.5-flash-lite",
    suggestions: [
      "gemini-3.5-flash-lite",
      "gemini-3.1-flash-lite",
      "gemini-3.6-flash",
      "gemini-3.8-flash"
    ]
  },
  openai: {
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    suggestions: [
      "gpt-4o-mini",
      "glm-4v-flash",
      "glm-4.6v-flash",
      "qwen-vl-plus",
      "Qwen/Qwen2.5-VL-72B-Instruct"
    ]
  }
};

const els = {
  captureBtn: document.getElementById("captureBtn"),
  captureBtnText: document.getElementById("captureBtnText"),
  stopBtn: document.getElementById("stopBtn"),
  openSettingsBtn: document.getElementById("openSettingsBtn"),
  statusBanner: document.getElementById("statusBanner"),
  reader: document.getElementById("reader"),
  emptyState: document.getElementById("emptyState"),
  emptySettingsBtn: document.getElementById("emptySettingsBtn"),
  resultView: document.getElementById("resultView"),
  previewBox: document.getElementById("previewBox"),
  previewImg: document.getElementById("previewImg"),
  resultBody: document.getElementById("resultBody"),
  bottombar: document.getElementById("bottombar"),
  prevPageBtn: document.getElementById("prevPageBtn"),
  nextPageBtn: document.getElementById("nextPageBtn"),
  pageIndicator: document.getElementById("pageIndicator"),
  entryStatus: document.getElementById("entryStatus"),
  togglePreviewBtn: document.getElementById("togglePreviewBtn"),
  retryBtn: document.getElementById("retryBtn"),
  copyBtn: document.getElementById("copyBtn"),
  copyAllBtn: document.getElementById("copyAllBtn"),
  clearBtn: document.getElementById("clearBtn"),
  settingsOverlay: document.getElementById("settingsOverlay"),
  settingsBackdrop: document.getElementById("settingsBackdrop"),
  closeSettingsBtn: document.getElementById("closeSettingsBtn"),
  cancelSettingsBtn: document.getElementById("cancelSettingsBtn"),
  saveSettingsBtn: document.getElementById("saveSettingsBtn"),
  providerSelect: document.getElementById("providerSelect"),
  baseUrlField: document.getElementById("baseUrlField"),
  baseUrlInput: document.getElementById("baseUrlInput"),
  apiKeyInput: document.getElementById("apiKeyInput"),
  modelInput: document.getElementById("modelInput"),
  modelSuggestions: document.getElementById("modelSuggestions"),
  fetchModelsBtn: document.getElementById("fetchModelsBtn"),
  modelHint: document.getElementById("modelHint"),
  targetLangSelect: document.getElementById("targetLangSelect"),
  fastModeCheckbox: document.getElementById("fastModeCheckbox"),
  useContextCheckbox: document.getElementById("useContextCheckbox"),
  extraPromptInput: document.getElementById("extraPromptInput")
};

let settings = { ...DEFAULT_SETTINGS };
let settingsReadyPromise = null;
let entries = [];
let currentIndex = -1;
let showPreview = false;
let activeAbortController = null;
const handledCaptureIds = new Set();

function isLocalEndpoint(url) {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test((url || "").trim());
}

function hasUsableAuth() {
  return Boolean(
    settings.apiKey ||
      (settings.provider === "openai" && isLocalEndpoint(settings.baseUrl))
  );
}

function showBanner(message) {
  if (!message) {
    els.statusBanner.classList.add("hidden");
    els.statusBanner.textContent = "";
    return;
  }
  els.statusBanner.textContent = message;
  els.statusBanner.classList.remove("hidden");
}

function setRunningState(isRunning) {
  els.captureBtn.disabled = isRunning;
  els.captureBtnText.textContent = isRunning
    ? "正在识别并翻译…"
    : "截取并翻译当前屏";
  els.stopBtn.classList.toggle("hidden", !isRunning);
  els.retryBtn.disabled = isRunning;
}

function setModelSuggestions(models) {
  els.modelSuggestions.innerHTML = "";
  for (const m of models) {
    const opt = document.createElement("option");
    opt.value = m;
    els.modelSuggestions.appendChild(opt);
  }
}

function updateProviderVisibility() {
  const isGemini = els.providerSelect.value === "gemini";
  els.baseUrlField.classList.toggle("hidden", isGemini);
}

function populateSettingsForm() {
  els.providerSelect.value = settings.provider;
  els.baseUrlInput.value = settings.baseUrl;
  els.apiKeyInput.value = settings.apiKey;
  els.modelInput.value = settings.model;
  els.targetLangSelect.value = settings.targetLang;
  els.fastModeCheckbox.checked = settings.fastMode !== false;
  els.useContextCheckbox.checked = Boolean(settings.useContext);
  els.extraPromptInput.value = settings.extraPrompt;
  els.modelHint.textContent = "";
  els.modelHint.className = "field-hint";
  updateProviderVisibility();
  setModelSuggestions(PROVIDER_DEFAULTS[settings.provider]?.suggestions || []);
}

function openSettings() {
  populateSettingsForm();
  els.settingsOverlay.classList.remove("hidden");
}

function closeSettings() {
  els.settingsOverlay.classList.add("hidden");
}

async function loadSettings() {
  const stored = await chrome.storage.local.get("visionSidebarSettings");
  settings = { ...DEFAULT_SETTINGS, ...(stored.visionSidebarSettings || {}) };
  populateSettingsForm();
  // Never force the settings overlay open permanently; only show a quick link in empty state.
  els.emptySettingsBtn.classList.toggle("hidden", hasUsableAuth());
}

async function saveSettings() {
  const provider = els.providerSelect.value;
  settings = {
    provider,
    baseUrl: els.baseUrlInput.value.trim() || PROVIDER_DEFAULTS[provider].baseUrl,
    apiKey: els.apiKeyInput.value.trim(),
    model: els.modelInput.value.trim() || PROVIDER_DEFAULTS[provider].model,
    targetLang: els.targetLangSelect.value,
    fastMode: els.fastModeCheckbox.checked,
    useContext: els.useContextCheckbox.checked,
    extraPrompt: els.extraPromptInput.value.trim()
  };

  await chrome.storage.local.set({ visionSidebarSettings: settings });
  els.emptySettingsBtn.classList.toggle("hidden", hasUsableAuth());
  showBanner("");
  closeSettings();
}

async function fetchAvailableModels() {
  const provider = els.providerSelect.value;
  const apiKey = els.apiKeyInput.value.trim();
  const baseUrl = els.baseUrlInput.value.trim() || PROVIDER_DEFAULTS[provider].baseUrl;

  if (!apiKey && !(provider === "openai" && isLocalEndpoint(baseUrl))) {
    els.modelHint.className = "field-hint error";
    els.modelHint.textContent = "请先填写 API Key 再获取模型列表。";
    return;
  }

  els.fetchModelsBtn.disabled = true;
  els.modelHint.className = "field-hint";
  els.modelHint.textContent = "正在查询可用模型…";

  try {
    let modelIds = [];
    if (provider === "gemini") {
      const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      modelIds = (data.models || [])
        .filter((m) =>
          (m.supportedGenerationMethods || []).includes("generateContent")
        )
        .map((m) => (m.name || "").replace(/^models\//, ""))
        .filter((id) => id.includes("gemini"));
    } else {
      const base = baseUrl.replace(/\/+$/, "").replace(/\/chat\/completions$/, "");
      const headers = {};
      if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;
      const res = await fetch(`${base}/models`, { headers });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      modelIds = (data.data || []).map((m) => m.id).filter(Boolean);
    }

    if (modelIds.length === 0) {
      els.modelHint.className = "field-hint error";
      els.modelHint.textContent = "未查询到模型，请手动输入模型名称。";
    } else {
      setModelSuggestions(modelIds);
      const preferred =
        modelIds.find((id) => id === "gemini-3.5-flash-lite") ||
        modelIds.find((id) => /flash-lite/i.test(id) && !/image|audio|tts/i.test(id)) ||
        modelIds.find((id) => /flash/i.test(id) && !/image|audio|tts/i.test(id)) ||
        modelIds[0];
      if (preferred && !modelIds.includes(els.modelInput.value.trim())) {
        els.modelInput.value = preferred;
      }
      els.modelHint.className = "field-hint ok";
      els.modelHint.textContent = `已加载 ${modelIds.length} 个模型，点击输入框下拉可切换。`;
    }
  } catch (err) {
    els.modelHint.className = "field-hint error";
    els.modelHint.textContent = `查询失败（${err.message}），可直接手动填写。`;
  } finally {
    els.fetchModelsBtn.disabled = false;
  }
}

function buildPrompt(previousTail) {
  const lang = settings.targetLang || "简体中文";
  const parts = [
    `你是一位专业学术与文档翻译助手。请阅读这张浏览器页面或 PDF 截屏中的正文内容，直接将其翻译为自然流畅、忠实原意的${lang}。`,
    "请严格遵守以下排版与内容要求：",
    "1. 自动忽略浏览器顶部黑色 PDF 工具栏、地址栏、按钮图标和左右灰色空白边，只翻译文档正文、标题、摘要、目录和脚注。",
    "2. 准确判断文档阅读顺序：如果是双栏横排，先完整读完左栏再读右栏；如果是日文或中文传统竖排，按从右到左的纵列顺序阅读。",
    "3. 遇到日文汉字上方的小字振假名注音时，不要把注音拆成独立词句或重复翻译。",
    "4. 保留章节标题与自然分段，直接输出译文，不要添加“好的”“以下是翻译”等客套开场白。"
  ];

  if (settings.extraPrompt) {
    parts.push(`5. 额外要求：${settings.extraPrompt}`);
  }

  if (previousTail) {
    parts.push(
      `以下是上一屏译文的结尾片段，仅供承接跨屏断句和保持人名术语一致，不要重复翻译这段内容：\n"""\n${previousTail}\n"""`
    );
  }

  return parts.join("\n");
}

function getPreviousTranslationTail(excludeId) {
  if (!settings.useContext) return "";
  for (let i = entries.length - 1; i >= 0; i--) {
    const item = entries[i];
    if (item.id === excludeId) continue;
    if (item.status === "done" && item.text.trim()) {
      return item.text.trim().slice(-320);
    }
  }
  return "";
}

function formatTime(ts) {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

function renderCurrentView(resetScroll = false) {
  const entry = entries[currentIndex];
  if (!entry) {
    els.emptyState.classList.remove("hidden");
    els.resultView.classList.add("hidden");
    els.bottombar.classList.add("hidden");
    els.emptySettingsBtn.classList.toggle("hidden", hasUsableAuth());
    return;
  }

  els.emptyState.classList.add("hidden");
  els.resultView.classList.remove("hidden");
  els.bottombar.classList.remove("hidden");

  els.previewImg.src = entry.dataUrl;
  els.previewBox.classList.toggle("hidden", !showPreview);
  els.togglePreviewBtn.classList.toggle("active", showPreview);

  els.resultBody.classList.toggle("error-text", entry.status === "error");
  els.resultBody.textContent = entry.text;

  els.pageIndicator.textContent = `${currentIndex + 1} / ${entries.length}`;
  els.prevPageBtn.disabled = currentIndex <= 0;
  els.nextPageBtn.disabled = currentIndex >= entries.length - 1;

  els.entryStatus.className = "entry-status";
  if (entry.status === "loading") {
    els.entryStatus.classList.add("loading");
    els.entryStatus.textContent = entry.statusLabel || "识别中…";
  } else if (entry.status === "done") {
    els.entryStatus.classList.add("done");
    els.entryStatus.textContent = entry.elapsedSec
      ? `完成 ${entry.elapsedSec}s`
      : formatTime(entry.capturedAt);
  } else if (entry.status === "error") {
    els.entryStatus.classList.add("error");
    els.entryStatus.textContent = "失败";
  } else if (entry.status === "aborted") {
    els.entryStatus.textContent = "已停止";
  }

  if (resetScroll) {
    els.reader.scrollTop = 0;
  }
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    if (signal) {
      signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          reject(new DOMException("Aborted", "AbortError"));
        },
        { once: true }
      );
    }
  });
}

class HttpStatusError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function streamOpenAICompatible({ dataUrl, prompt, signal, onDelta }) {
  const base = settings.baseUrl.replace(/\/+$/, "");
  const endpoint = base.endsWith("/chat/completions")
    ? base
    : `${base}/chat/completions`;

  const headers = { "Content-Type": "application/json" };
  if (settings.apiKey) {
    headers["Authorization"] = `Bearer ${settings.apiKey}`;
  }

  const res = await fetch(endpoint, {
    method: "POST",
    headers,
    signal,
    body: JSON.stringify({
      model: settings.model,
      stream: true,
      temperature: 0.2,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: prompt },
            {
              type: "image_url",
              image_url: { url: dataUrl, detail: "high" }
            }
          ]
        }
      ]
    })
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    throw new HttpStatusError(
      res.status,
      `接口返回 HTTP ${res.status}\n${errBody.slice(0, 400)}`
    );
  }

  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content || "";
    if (content) onDelta(content);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) continue;
      const dataStr = line.slice(5).trim();
      if (!dataStr || dataStr === "[DONE]") continue;
      try {
        const parsed = JSON.parse(dataStr);
        const delta = parsed?.choices?.[0]?.delta?.content;
        if (typeof delta === "string" && delta.length > 0) {
          onDelta(delta);
        }
      } catch {
        // Ignore partial or heartbeat SSE chunks.
      }
    }
  }
}

function downscaleImageDataUrl(dataUrl, maxWidth = 1440, quality = 0.78) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      if (!img.naturalWidth || img.naturalWidth <= maxWidth) {
        resolve(dataUrl);
        return;
      }
      const scale = maxWidth / img.naturalWidth;
      const w = Math.round(img.naturalWidth * scale);
      const h = Math.round(img.naturalHeight * scale);
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function buildGeminiThinkingConfig(modelName) {
  if (settings.fastMode === false) return null;
  const m = (modelName || "").toLowerCase();
  if (/flash-lite/.test(m) && /gemini-[34]/.test(m)) {
    return { thinkingLevel: "minimal" };
  }
  if (/gemini-[34]/.test(m)) {
    return { thinkingLevel: "low" };
  }
  return null;
}

async function streamGeminiNative({
  dataUrl,
  prompt,
  signal,
  onDelta,
  onStage,
  allowThinkingConfig = true
}) {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    throw new Error("截图编码格式异常，无法解析 base64 数据");
  }
  const mimeType = match[1];
  const base64Data = match[2];

  const modelName = settings.model || "gemini-3.5-flash-lite";
  const model = encodeURIComponent(modelName);
  const key = encodeURIComponent(settings.apiKey);
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${key}`;

  const isGemini3Plus = /gemini-[34]/i.test(modelName);
  // Gemini 3+ models must keep default temperature (1.0); passing low temperature
  // like 0.2 can cause reasoning stalls or infinite loops.
  const generationConfig = isGemini3Plus ? {} : { temperature: 0.2 };
  const thinkingConfig = allowThinkingConfig
    ? buildGeminiThinkingConfig(modelName)
    : null;
  if (thinkingConfig) {
    generationConfig.thinkingConfig = thinkingConfig;
  }

  if (onStage) onStage("排队等待响应");

  const payload = {
    contents: [
      {
        role: "user",
        parts: [
          { text: prompt },
          {
            inline_data: {
              mime_type: mimeType,
              data: base64Data
            }
          }
        ]
      }
    ]
  };
  if (Object.keys(generationConfig).length > 0) {
    payload.generationConfig = generationConfig;
  }

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    // Fallback cleanly if a specific model rejects thinkingConfig with HTTP 400.
    if (res.status === 400 && thinkingConfig && allowThinkingConfig) {
      return streamGeminiNative({
        dataUrl,
        prompt,
        signal,
        onDelta,
        onStage,
        allowThinkingConfig: false
      });
    }
    throw new HttpStatusError(
      res.status,
      `Gemini 返回 HTTP ${res.status}\n${errBody.slice(0, 400)}`
    );
  }

  if (onStage) onStage("已连通，等待首字");

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  const processLine = (rawLine) => {
    const line = rawLine.trim();
    if (!line.startsWith("data:")) return;
    const dataStr = line.slice(5).trim();
    if (!dataStr || dataStr === "[DONE]") return;
    try {
      const parsed = JSON.parse(dataStr);
      const parts = parsed?.candidates?.[0]?.content?.parts || [];
      for (const p of parts) {
        if (p.thought) {
          if (onStage) onStage("模型思考中");
          continue;
        }
        if (typeof p.text === "string" && p.text.length > 0) {
          onDelta(p.text);
        }
      }
    } catch {
      // Ignore partial chunks.
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || "";

    for (const rawLine of lines) {
      processLine(rawLine);
    }
  }

  if (buffer.trim()) {
    processLine(buffer);
  }
}

async function runTranslationForEntry(entry) {
  if (!hasUsableAuth()) {
    openSettings();
    showBanner("请先在设置中填写 API Key 并点击“保存并关闭”。");
    entry.status = "error";
    entry.text = "尚未配置 API Key。";
    renderCurrentView(true);
    return;
  }

  showBanner("");
  const controller = new AbortController();
  activeAbortController = controller;
  setRunningState(true);

  const startedAt = Date.now();
  let currentStage = "发送请求中";
  entry.text = "";
  entry.elapsedSec = "";
  entry.status = "loading";
  entry.statusLabel = `${currentStage} 0s…`;
  renderCurrentView(true);

  const elapsedTimer = setInterval(() => {
    if (entry.status !== "loading") return;
    const sec = Math.floor((Date.now() - startedAt) / 1000);
    entry.statusLabel = entry.text ? `输出中 ${sec}s…` : `${currentStage} ${sec}s…`;
    if (entries[currentIndex]?.id === entry.id) {
      els.entryStatus.textContent = entry.statusLabel;
    }
  }, 500);

  const previousTail = getPreviousTranslationTail(entry.id);
  const prompt = buildPrompt(previousTail);

  const uploadDataUrl =
    settings.fastMode !== false
      ? await downscaleImageDataUrl(entry.dataUrl, 1440, 0.78)
      : entry.dataUrl;

  const onStage = (stage) => {
    currentStage = stage;
    const sec = Math.floor((Date.now() - startedAt) / 1000);
    entry.statusLabel = `${stage} ${sec}s…`;
    if (entries[currentIndex]?.id === entry.id) {
      els.entryStatus.textContent = entry.statusLabel;
    }
  };

  const onDelta = (chunk) => {
    entry.text += chunk;
    if (entries[currentIndex]?.id === entry.id) {
      const nearBottom =
        els.reader.scrollHeight - els.reader.scrollTop - els.reader.clientHeight < 100;
      els.resultBody.textContent = entry.text;
      if (nearBottom) {
        els.reader.scrollTop = els.reader.scrollHeight;
      }
    }
  };

  const invokeModel = () =>
    settings.provider === "gemini"
      ? streamGeminiNative({
          dataUrl: uploadDataUrl,
          prompt,
          signal: controller.signal,
          onDelta,
          onStage
        })
      : streamOpenAICompatible({
          dataUrl: uploadDataUrl,
          prompt,
          signal: controller.signal,
          onDelta
        });

  try {
    try {
      await invokeModel();
    } catch (firstErr) {
      // Auto-retry once on transient 503/429 before outputting partial text.
      if (
        !entry.text &&
        firstErr instanceof HttpStatusError &&
        (firstErr.status === 503 || firstErr.status === 429)
      ) {
        entry.statusLabel = `服务繁忙 (${firstErr.status})，重试中…`;
        renderCurrentView(false);
        await sleep(1800, controller.signal);
        entry.statusLabel = "重新识别中…";
        renderCurrentView(false);
        await invokeModel();
      } else {
        throw firstErr;
      }
    }

    entry.status = "done";
    entry.statusLabel = "";
    entry.elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
  } catch (err) {
    if (err.name === "AbortError") {
      entry.status = "aborted";
      entry.statusLabel = "";
      if (!entry.text) {
        entry.text = "已手动停止本次翻译。";
      }
    } else {
      entry.status = "error";
      entry.statusLabel = "";
      let extraTip = "";
      if (err instanceof HttpStatusError && err.status === 404) {
        extraTip =
          "\n\n排查建议：模型名称不存在或已下线。可点右上角“设置”里的“获取可用模型”选择当前账号可用的模型（如 gemini-3.5-flash-lite）。";
      } else if (err instanceof HttpStatusError && err.status === 503) {
        extraTip =
          "\n\n排查建议：服务端暂时过载，可稍等几秒点底部“重译”，或在设置里换成更轻量的模型（如 gemini-3.5-flash-lite）。";
      }
      entry.text = `翻译请求失败：${err.message}${extraTip}`;
    }
  } finally {
    clearInterval(elapsedTimer);
    if (activeAbortController === controller) {
      activeAbortController = null;
      setRunningState(false);
    }
    renderCurrentView(false);
  }
}

async function handleNewCapture(payload) {
  if (!payload || !payload.captureId || handledCaptureIds.has(payload.captureId)) {
    return;
  }
  handledCaptureIds.add(payload.captureId);

  if (settingsReadyPromise) {
    await settingsReadyPromise;
  }

  closeSettings();
  showPreview = false;

  if (activeAbortController) {
    activeAbortController.abort();
  }

  // Drop failed or empty aborted attempts so they never pile up in the pager.
  entries = entries.filter(
    (item) => item.status === "done" || (item.status === "aborted" && item.text.trim())
  );

  const entry = {
    id: payload.captureId,
    dataUrl: payload.dataUrl,
    pageTitle: payload.pageTitle,
    pageUrl: payload.pageUrl,
    capturedAt: payload.capturedAt || Date.now(),
    text: "",
    status: "loading",
    statusLabel: "识别并翻译中…"
  };

  entries.push(entry);
  currentIndex = entries.length - 1;
  renderCurrentView(true);
  runTranslationForEntry(entry);
}

async function consumePendingCapture() {
  const { pendingCapture } = await chrome.storage.session.get("pendingCapture");
  if (!pendingCapture) return;
  if (Date.now() - pendingCapture.capturedAt < 15000) {
    await chrome.storage.session.remove("pendingCapture");
    handleNewCapture(pendingCapture);
  }
}

// Topbar & Empty State listeners
els.captureBtn.addEventListener("click", () => {
  showBanner("");
  chrome.runtime.sendMessage({ type: "REQUEST_CAPTURE" }, (response) => {
    if (chrome.runtime.lastError || !response?.ok) {
      showBanner(
        response?.error ||
          chrome.runtime.lastError?.message ||
          "截屏失败，请确认当前标签页不是浏览器内置受保护页面。"
      );
      return;
    }
    handleNewCapture(response.payload);
  });
});

els.stopBtn.addEventListener("click", () => {
  if (activeAbortController) {
    activeAbortController.abort();
  }
});

els.openSettingsBtn.addEventListener("click", openSettings);
els.emptySettingsBtn.addEventListener("click", openSettings);
els.closeSettingsBtn.addEventListener("click", closeSettings);
els.cancelSettingsBtn.addEventListener("click", closeSettings);
els.settingsBackdrop.addEventListener("click", closeSettings);
els.saveSettingsBtn.addEventListener("click", saveSettings);
els.fetchModelsBtn.addEventListener("click", fetchAvailableModels);

els.providerSelect.addEventListener("change", () => {
  const p = els.providerSelect.value;
  updateProviderVisibility();
  const preset = PROVIDER_DEFAULTS[p];
  if (preset) {
    els.baseUrlInput.value = preset.baseUrl;
    els.modelInput.value = preset.model;
    setModelSuggestions(preset.suggestions);
  }
  els.modelHint.textContent = "";
  els.modelHint.className = "field-hint";
});

// Bottom pager & actions
els.prevPageBtn.addEventListener("click", () => {
  if (currentIndex > 0) {
    currentIndex -= 1;
    showPreview = false;
    renderCurrentView(true);
  }
});

els.nextPageBtn.addEventListener("click", () => {
  if (currentIndex < entries.length - 1) {
    currentIndex += 1;
    showPreview = false;
    renderCurrentView(true);
  }
});

els.togglePreviewBtn.addEventListener("click", () => {
  showPreview = !showPreview;
  renderCurrentView(false);
});

els.retryBtn.addEventListener("click", () => {
  const entry = entries[currentIndex];
  if (!entry || activeAbortController) return;
  runTranslationForEntry(entry);
});

els.copyBtn.addEventListener("click", async () => {
  const entry = entries[currentIndex];
  if (!entry || !entry.text || entry.status === "error") return;
  await navigator.clipboard.writeText(entry.text);
  const prev = els.copyBtn.textContent;
  els.copyBtn.textContent = "已复制";
  setTimeout(() => {
    els.copyBtn.textContent = prev;
  }, 1200);
});

els.copyAllBtn.addEventListener("click", async () => {
  const validTexts = entries
    .filter((e) => e.status === "done" && e.text.trim())
    .map((e, idx) => `## 第 ${idx + 1} 屏 (${formatTime(e.capturedAt)})\n\n${e.text.trim()}`);

  if (validTexts.length === 0) {
    showBanner("当前还没有可复制的成功译文。");
    return;
  }
  await navigator.clipboard.writeText(validTexts.join("\n\n---\n\n"));
  const prev = els.copyAllBtn.textContent;
  els.copyAllBtn.textContent = "已复制";
  setTimeout(() => {
    els.copyAllBtn.textContent = prev;
  }, 1200);
});

els.clearBtn.addEventListener("click", () => {
  if (activeAbortController) {
    activeAbortController.abort();
  }
  entries = [];
  currentIndex = -1;
  showPreview = false;
  showBanner("");
  renderCurrentView(true);
});

// Close settings drawer on Escape key
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !els.settingsOverlay.classList.contains("hidden")) {
    closeSettings();
  }
});

// Listen for hotkey captures sent from background.js
chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "NEW_CAPTURE" && message.payload) {
    chrome.storage.session.remove("pendingCapture").catch(() => {});
    handleNewCapture(message.payload);
  } else if (message?.type === "CAPTURE_ERROR" && message.error) {
    showBanner(`截屏失败：${message.error}`);
  }
});

// Initialize on load
settingsReadyPromise = loadSettings();
(async function init() {
  await settingsReadyPromise;
  renderCurrentView(true);
  await consumePendingCapture();
})();
