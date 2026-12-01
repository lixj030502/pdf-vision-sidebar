const DEFAULT_SETTINGS = {
  provider: "gemini",
  baseUrl: "https://api.openai.com/v1",
  apiKey: "",
  model: "gemini-3.5-flash-lite",
  targetLang: "简体中文",
  fastMode: true,
  useContext: true,
  useWiki: true,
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
  openIndexBtn: document.getElementById("openIndexBtn"),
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
  useWikiCheckbox: document.getElementById("useWikiCheckbox"),
  extraPromptInput: document.getElementById("extraPromptInput"),
  selectionPill: document.getElementById("selectionPill"),
  glossaryCard: document.getElementById("glossaryCard"),
  glossaryResizeHandle: document.getElementById("glossaryResizeHandle"),
  glossaryTerm: document.getElementById("glossaryTerm"),
  glossaryStatus: document.getElementById("glossaryStatus"),
  glossarySaveBtn: document.getElementById("glossarySaveBtn"),
  glossaryRetryBtn: document.getElementById("glossaryRetryBtn"),
  glossaryCopyBtn: document.getElementById("glossaryCopyBtn"),
  glossaryCloseBtn: document.getElementById("glossaryCloseBtn"),
  glossaryWikiBar: document.getElementById("glossaryWikiBar"),
  glossaryBody: document.getElementById("glossaryBody"),
  indexOverlay: document.getElementById("indexOverlay"),
  indexBackdrop: document.getElementById("indexBackdrop"),
  closeIndexBtn: document.getElementById("closeIndexBtn"),
  indexCount: document.getElementById("indexCount"),
  indexSearchInput: document.getElementById("indexSearchInput"),
  indexFeedback: document.getElementById("indexFeedback"),
  indexList: document.getElementById("indexList"),
  exportMdBtn: document.getElementById("exportMdBtn"),
  exportJsonBtn: document.getElementById("exportJsonBtn"),
  importJsonBtn: document.getElementById("importJsonBtn"),
  importJsonInput: document.getElementById("importJsonInput")
};

let settings = { ...DEFAULT_SETTINGS };
let settingsReadyPromise = null;
let entries = [];
let currentIndex = -1;
let showPreview = false;
let activeAbortController = null;
let lookupAbortController = null;
let pendingSelection = null;
let activeGlossaryRequest = null;
let activeGlossaryResult = null;
let conceptIndex = [];
const glossaryCache = new Map();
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
  els.useWikiCheckbox.checked = settings.useWiki !== false;
  els.extraPromptInput.value = settings.extraPrompt;
  els.modelHint.textContent = "";
  els.modelHint.className = "field-hint";
  updateProviderVisibility();
  setModelSuggestions(PROVIDER_DEFAULTS[settings.provider]?.suggestions || []);
}

function openSettings() {
  closeIndexDrawer();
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
    useWiki: els.useWikiCheckbox.checked,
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

function buildTranslationSystemInstruction(strictRetry = false) {
  const lang = settings.targetLang || "简体中文";
  const rules = [
    `你是一位专业学术与文档翻译助手。你的唯一任务是将截屏中的外文文档正文准确翻译为自然流畅的${lang}。`,
    "必须严格遵守以下规则：",
    `1. 严禁只做 OCR 原样抄录原文！必须将截屏中所有非${lang}的正文段落、标题、摘要、目录和脚注全部翻译为${lang}；如果页面内部原本就包含${lang}引文，直接保留原样即可。`,
    "2. 即使截屏中同时出现中英双语对照、引文或涉及政治与社会学研究术语，也必须保持学术中立，将全部外文正文完整翻译，不要跳过或原样照搬外文。",
    "3. 自动忽略浏览器顶部黑色 PDF 工具栏、地址栏、按钮图标和左右灰色空白边，不要描述页面界面。",
    "4. 准确判断文档阅读顺序：双栏横排先完整读完左栏再读右栏；日文或中文传统竖排按从右到左的纵列顺序阅读。",
    "5. 遇到日文汉字上方的小字振假名注音时，不要把注音拆成独立词句或重复翻译。",
    "6. 保留章节标题与自然分段，直接输出译文正文，不要添加“好的”“以下是翻译”等客套开场白。"
  ];

  if (strictRetry) {
    rules.push(
      `7. 重要纠正：上一次尝试错误地原样抄录了外文而未进行翻译。本次请务必从头到尾将截屏里的全部外文正文翻译为${lang}，不要照抄未翻译的外文段落。`
    );
  }

  return rules.join("\n");
}

function buildTranslationUserPrompt(previousTail, strictRetry = false) {
  const lang = settings.targetLang || "简体中文";
  const parts = [
    strictRetry
      ? `请严格将这张截屏中的全部外文文档内容完整翻译为${lang}，禁止只做 OCR 抄录原文。`
      : `请将这张截屏中的全部文档正文完整翻译为${lang}。`
  ];

  if (settings.extraPrompt) {
    parts.push(`额外要求：${settings.extraPrompt}`);
  }

  if (previousTail && !strictRetry) {
    parts.push(
      `以下是上一屏${lang}译文的结尾片段，仅供承接跨屏断句和保持人名术语一致，不要重复翻译这段内容：\n"""\n${previousTail}\n"""`
    );
  }

  return parts.join("\n\n");
}

function matchesTargetLanguage(text, targetLang) {
  const stripped = (text || "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\s+/g, "");
  const hanCount = (stripped.match(/[\u4e00-\u9fff]/g) || []).length;
  const kanaCount = (stripped.match(/[\u3040-\u30ff]/g) || []).length;
  const latinCount = (stripped.match(/[A-Za-z]/g) || []).length;
  const total = hanCount + kanaCount + latinCount;

  if (total < 20) return true;

  const hanRatio = hanCount / total;
  const kanaRatio = kanaCount / total;
  const latinRatio = latinCount / total;

  if (targetLang === "English") {
    if (latinRatio < 0.25 && hanRatio + kanaRatio > 0.65) {
      return false;
    }
    return true;
  }

  // Target is 简体中文 or 繁體中文
  if (hanRatio < 0.2 && latinRatio > 0.65) {
    return false;
  }
  if (kanaRatio > 0.25) {
    return false;
  }
  return true;
}

function getPreviousTranslationTail(excludeId) {
  if (!settings.useContext) return "";
  const targetLang = settings.targetLang || "简体中文";
  for (let i = entries.length - 1; i >= 0; i--) {
    const item = entries[i];
    if (item.id === excludeId) continue;
    if (
      item.status === "done" &&
      !item.finishWarning &&
      item.text.trim() &&
      matchesTargetLanguage(item.text, targetLang)
    ) {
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
    if (entry.finishWarning === "WRONG_LANGUAGE") {
      els.entryStatus.classList.add("error");
      els.entryStatus.textContent = "疑似未翻译（原样抄录）";
    } else if (entry.finishWarning) {
      els.entryStatus.classList.add("error");
      els.entryStatus.textContent = `疑似截断 (${entry.finishWarning})`;
    } else {
      els.entryStatus.classList.add("done");
      els.entryStatus.textContent = entry.elapsedSec
        ? `完成 ${entry.elapsedSec}s`
        : formatTime(entry.capturedAt);
    }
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

async function streamOpenAICompatible({
  dataUrl,
  prompt,
  systemInstruction,
  signal,
  onDelta
}) {
  const base = settings.baseUrl.replace(/\/+$/, "");
  const endpoint = base.endsWith("/chat/completions")
    ? base
    : `${base}/chat/completions`;

  const headers = { "Content-Type": "application/json" };
  if (settings.apiKey) {
    headers["Authorization"] = `Bearer ${settings.apiKey}`;
  }

  const userContent = dataUrl
    ? [
        { type: "text", text: prompt },
        {
          type: "image_url",
          image_url: { url: dataUrl, detail: "high" }
        }
      ]
    : prompt;

  const messages = [];
  if (systemInstruction) {
    messages.push({ role: "system", content: systemInstruction });
  }
  messages.push({ role: "user", content: userContent });

  const res = await fetch(endpoint, {
    method: "POST",
    headers,
    signal,
    body: JSON.stringify({
      model: settings.model,
      stream: true,
      temperature: 0.2,
      messages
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
    const choice = data?.choices?.[0];
    const content = choice?.message?.content || "";
    if (content) onDelta(content);
    return {
      finishReason: (choice?.finish_reason || "stop").toUpperCase(),
      blockReason: null
    };
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let finishReason = null;

  const processEvent = (eventBlock) => {
    const dataLines = [];
    for (const rawLine of eventBlock.split(/\r?\n/)) {
      if (rawLine.startsWith("data:")) {
        dataLines.push(rawLine.slice(5).trimStart());
      }
    }
    if (dataLines.length === 0) return;
    const dataStr = dataLines.join("\n").trim();
    if (!dataStr || dataStr === "[DONE]") return;
    try {
      const parsed = JSON.parse(dataStr);
      const choice = parsed?.choices?.[0];
      if (choice?.finish_reason) {
        finishReason = String(choice.finish_reason).toUpperCase();
      }
      const delta = choice?.delta?.content;
      if (typeof delta === "string" && delta.length > 0) {
        onDelta(delta);
      }
    } catch {
      // Ignore heartbeat or non-JSON SSE events.
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      buffer += decoder.decode();
      break;
    }

    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split(/\r?\n\r?\n/);
    buffer = events.pop() || "";

    for (const ev of events) {
      if (ev.trim()) processEvent(ev);
    }
  }

  if (buffer.trim()) {
    processEvent(buffer);
  }

  return { finishReason, blockReason: null };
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
  // Use "low" instead of "minimal" on Gemini 3/4 (including flash-lite) because
  // "minimal" can occasionally trigger premature EOS / truncated output.
  if (/gemini-[34]/.test(m)) {
    return { thinkingLevel: "low" };
  }
  return null;
}

function buildGeminiRequestBody({
  dataUrl,
  prompt,
  systemInstruction,
  modelName,
  allowThinkingConfig
}) {
  const partsPayload = [{ text: prompt }];
  if (dataUrl) {
    const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) {
      throw new Error("截图编码格式异常，无法解析 base64 数据");
    }
    partsPayload.push({
      inline_data: {
        mime_type: match[1],
        data: match[2]
      }
    });
  }

  const isGemini3Plus = /gemini-[34]/i.test(modelName);
  // Gemini 3+ models must keep default temperature (1.0); passing low temperature
  // like 0.2 can cause reasoning stalls or infinite loops.
  const generationConfig = isGemini3Plus
    ? { maxOutputTokens: 8192 }
    : { temperature: 0.2, maxOutputTokens: 8192 };

  const thinkingConfig = allowThinkingConfig
    ? buildGeminiThinkingConfig(modelName)
    : null;
  if (thinkingConfig) {
    generationConfig.thinkingConfig = thinkingConfig;
  }

  const payload = {
    contents: [
      {
        role: "user",
        parts: partsPayload
      }
    ],
    generationConfig
  };

  if (systemInstruction) {
    payload.systemInstruction = {
      parts: [{ text: systemInstruction }]
    };
  }

  return {
    thinkingConfig,
    payload
  };
}

async function generateGeminiOnce({
  dataUrl,
  prompt,
  systemInstruction,
  signal,
  onDelta,
  onStage,
  allowThinkingConfig = true
}) {
  const modelName = settings.model || "gemini-3.5-flash-lite";
  const model = encodeURIComponent(modelName);
  const key = encodeURIComponent(settings.apiKey);
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;

  const { thinkingConfig, payload } = buildGeminiRequestBody({
    dataUrl,
    prompt,
    systemInstruction,
    modelName,
    allowThinkingConfig
  });

  if (onStage) onStage("完整模式重试中");

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    if (res.status === 400 && thinkingConfig && allowThinkingConfig) {
      return generateGeminiOnce({
        dataUrl,
        prompt,
        systemInstruction,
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

  const parsed = await res.json();
  const blockReason = parsed?.promptFeedback?.blockReason || null;
  const candidate = parsed?.candidates?.[0];
  const finishReason = candidate?.finishReason || null;
  const parts = candidate?.content?.parts || [];
  for (const p of parts) {
    if (p.thought) continue;
    if (typeof p.text === "string" && p.text.length > 0) {
      onDelta(p.text);
    }
  }

  return { finishReason, blockReason };
}

async function streamGeminiNative({
  dataUrl,
  prompt,
  systemInstruction,
  signal,
  onDelta,
  onStage,
  allowThinkingConfig = true
}) {
  const modelName = settings.model || "gemini-3.5-flash-lite";
  const model = encodeURIComponent(modelName);
  const key = encodeURIComponent(settings.apiKey);
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${key}`;

  const { thinkingConfig, payload } = buildGeminiRequestBody({
    dataUrl,
    prompt,
    systemInstruction,
    modelName,
    allowThinkingConfig
  });

  if (onStage) onStage("排队等待响应");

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
        systemInstruction,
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
  let finishReason = null;
  let blockReason = null;

  const processEvent = (eventBlock) => {
    const dataLines = [];
    for (const rawLine of eventBlock.split(/\r?\n/)) {
      if (rawLine.startsWith("data:")) {
        dataLines.push(rawLine.slice(5).trimStart());
      }
    }
    if (dataLines.length === 0) return;
    const dataStr = dataLines.join("\n").trim();
    if (!dataStr || dataStr === "[DONE]") return;
    try {
      const parsed = JSON.parse(dataStr);
      if (parsed?.promptFeedback?.blockReason) {
        blockReason = parsed.promptFeedback.blockReason;
      }
      const candidate = parsed?.candidates?.[0];
      if (candidate?.finishReason) {
        finishReason = candidate.finishReason;
      }
      const parts = candidate?.content?.parts || [];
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
      // Ignore malformed/partial heartbeat events.
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      buffer += decoder.decode();
      break;
    }

    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split(/\r?\n\r?\n/);
    buffer = events.pop() || "";

    for (const ev of events) {
      if (ev.trim()) processEvent(ev);
    }
  }

  if (buffer.trim()) {
    processEvent(buffer);
  }

  return { finishReason, blockReason };
}

function isTruncatedOrIncomplete(result, text, minExpectedLen) {
  const cleanLen = (text || "").trim().length;
  const reason = (result?.finishReason || "").toUpperCase();
  if (result?.blockReason) return { incomplete: true, reason: result.blockReason };
  if (cleanLen === 0) return { incomplete: true, reason: reason || "EMPTY" };
  if (!reason) return { incomplete: true, reason: "STREAM_CUTOFF" };
  if (reason !== "STOP") return { incomplete: true, reason };
  if (cleanLen < minExpectedLen) return { incomplete: true, reason: "TOO_SHORT" };
  return { incomplete: false, reason };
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
  entry.finishWarning = "";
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
  const targetLang = settings.targetLang || "简体中文";
  const systemInstruction = buildTranslationSystemInstruction(false);
  const prompt = buildTranslationUserPrompt(previousTail, false);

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

  const invokeModel = (overridePrompt = prompt, overrideSystem = systemInstruction) =>
    settings.provider === "gemini"
      ? streamGeminiNative({
          dataUrl: uploadDataUrl,
          prompt: overridePrompt,
          systemInstruction: overrideSystem,
          signal: controller.signal,
          onDelta,
          onStage
        })
      : streamOpenAICompatible({
          dataUrl: uploadDataUrl,
          prompt: overridePrompt,
          systemInstruction: overrideSystem,
          signal: controller.signal,
          onDelta
        });

  try {
    let result;
    try {
      result = await invokeModel();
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
        result = await invokeModel();
      } else {
        throw firstErr;
      }
    }

    // Check for premature stream cutoff, abnormal finishReason, or verbatim OCR (wrong language).
    let check = isTruncatedOrIncomplete(result, entry.text, 30);
    let wrongLang = !check.incomplete && !matchesTargetLanguage(entry.text, targetLang);

    if (check.incomplete || wrongLang) {
      const savedPartial = entry.text;
      entry.text = "";
      if (entries[currentIndex]?.id === entry.id) {
        els.resultBody.textContent = "";
      }

      const retrySystem = wrongLang
        ? buildTranslationSystemInstruction(true)
        : systemInstruction;
      const retryPrompt = wrongLang
        ? buildTranslationUserPrompt("", true)
        : prompt;

      onStage(
        wrongLang
          ? "检测到未翻译，清除上下文重试"
          : `输出不完整 (${check.reason})，自动补全`
      );

      const retryResult =
        settings.provider === "gemini"
          ? await generateGeminiOnce({
              dataUrl: uploadDataUrl,
              prompt: retryPrompt,
              systemInstruction: retrySystem,
              signal: controller.signal,
              onDelta,
              onStage
            })
          : await invokeModel(retryPrompt, retrySystem);

      if (!entry.text.trim() && savedPartial.trim()) {
        entry.text = savedPartial;
      } else {
        result = retryResult;
      }
      check = isTruncatedOrIncomplete(result, entry.text, 30);
      wrongLang = !check.incomplete && !matchesTargetLanguage(entry.text, targetLang);
    }

    entry.elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
    if (wrongLang) {
      entry.status = "done";
      entry.statusLabel = "";
      entry.finishWarning = "WRONG_LANGUAGE";
    } else if (check.incomplete) {
      entry.status = "done";
      entry.statusLabel = "";
      entry.finishWarning = check.reason;
    } else {
      entry.status = "done";
      entry.statusLabel = "";
      entry.finishWarning = "";
    }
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
  closeIndexDrawer();
  hideSelectionPill();
  closeGlossaryCard();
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
    hideSelectionPill();
    renderCurrentView(true);
  }
});

els.nextPageBtn.addEventListener("click", () => {
  if (currentIndex < entries.length - 1) {
    currentIndex += 1;
    showPreview = false;
    hideSelectionPill();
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
  hideSelectionPill();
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
  hideSelectionPill();
  closeGlossaryCard();
  glossaryCache.clear();
  entries = [];
  currentIndex = -1;
  showPreview = false;
  showBanner("");
  renderCurrentView(true);
});

// --- Concept Index (概念索引) & Wikipedia Cross-Check (维基百科交叉核对) ---

function normalizeTermKey(term) {
  return (term || "").trim().replace(/\s+/g, " ").toLowerCase();
}

function isSafeHttpUrl(url) {
  return /^https?:\/\//i.test((url || "").trim());
}

function updateIndexBadge() {
  const count = conceptIndex.length;
  els.openIndexBtn.textContent = count > 0 ? `索引(${count})` : "索引";
  els.indexCount.textContent = String(count);
}

async function loadConceptIndex() {
  const stored = await chrome.storage.local.get("conceptIndex");
  conceptIndex = Array.isArray(stored.conceptIndex) ? stored.conceptIndex : [];
  updateIndexBadge();
}

async function persistConceptIndex() {
  await chrome.storage.local.set({ conceptIndex });
  updateIndexBadge();
}

function findConceptByTerm(term) {
  const key = normalizeTermKey(term);
  if (!key) return null;
  return conceptIndex.find((item) => normalizeTermKey(item.term) === key) || null;
}

function hasSourceEntry(concept, pageUrl, contextSnippet) {
  if (!concept || !Array.isArray(concept.sources)) return false;
  const normUrl = (pageUrl || "").trim();
  const normSnippet = (contextSnippet || "").trim().slice(0, 80);
  return concept.sources.some((s) => {
    const sameUrl = (s.pageUrl || "").trim() === normUrl;
    const sameSnippet = (s.contextSnippet || "").trim().slice(0, 80) === normSnippet;
    return sameUrl && (sameSnippet || !normSnippet);
  });
}

function showIndexFeedback(msg, isError = false) {
  if (!msg) {
    els.indexFeedback.classList.add("hidden");
    els.indexFeedback.textContent = "";
    return;
  }
  els.indexFeedback.textContent = msg;
  els.indexFeedback.className = isError ? "index-feedback error" : "index-feedback";
  els.indexFeedback.classList.remove("hidden");
  setTimeout(() => {
    els.indexFeedback.classList.add("hidden");
  }, 2600);
}

async function upsertConceptFromResult(resultData) {
  if (!resultData || !resultData.term || !resultData.definition) return null;

  const now = Date.now();
  const existing = findConceptByTerm(resultData.term);
  const newSource = {
    pageTitle: resultData.pageTitle || "未命名文献",
    pageUrl: resultData.pageUrl || "",
    contextSnippet: resultData.contextSnippet || "",
    savedAt: now
  };

  if (existing) {
    existing.definition = resultData.definition;
    if (resultData.wikiSource) {
      existing.wikiSource = resultData.wikiSource;
    }
    if (!Array.isArray(existing.sources)) existing.sources = [];
    if (!hasSourceEntry(existing, newSource.pageUrl, newSource.contextSnippet)) {
      existing.sources.unshift(newSource);
    }
    existing.updatedAt = now;
    conceptIndex = [existing, ...conceptIndex.filter((c) => c.id !== existing.id)];
    await persistConceptIndex();
    return existing;
  }

  const created = {
    id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
    term: resultData.term.trim(),
    definition: resultData.definition.trim(),
    note: "",
    wikiSource: resultData.wikiSource || null,
    sources: [newSource],
    createdAt: now,
    updatedAt: now
  };
  conceptIndex.unshift(created);
  await persistConceptIndex();
  return created;
}

function formatDateShort(ts) {
  const d = new Date(ts || Date.now());
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function renderConceptIndex() {
  const q = (els.indexSearchInput.value || "").trim().toLowerCase();
  const filtered = conceptIndex.filter((item) => {
    if (!q) return true;
    const hay = [
      item.term,
      item.definition,
      item.note,
      item.wikiSource?.title,
      ...(item.sources || []).flatMap((s) => [s.pageTitle, s.contextSnippet])
    ]
      .filter(Boolean)
      .join("\n")
      .toLowerCase();
    return hay.includes(q);
  });

  els.indexList.innerHTML = "";
  if (filtered.length === 0) {
    const empty = document.createElement("div");
    empty.className = "index-empty";
    empty.textContent =
      conceptIndex.length === 0
        ? "概念索引还是空的。在译文中划词打开“名词解释”后，点击“加入索引”即可收藏到这里。"
        : "没有匹配该关键词的概念词条。";
    els.indexList.appendChild(empty);
    return;
  }

  for (const item of filtered) {
    const card = document.createElement("article");
    card.className = "index-item";

    const head = document.createElement("div");
    head.className = "index-item-head";

    const titleWrap = document.createElement("div");
    titleWrap.className = "index-item-title-wrap";

    const termEl = document.createElement("span");
    termEl.className = "index-item-term";
    termEl.textContent = item.term;
    titleWrap.appendChild(termEl);

    if (item.wikiSource?.url && isSafeHttpUrl(item.wikiSource.url)) {
      const wikiLink = document.createElement("a");
      wikiLink.className = "wiki-badge";
      wikiLink.href = item.wikiSource.url;
      wikiLink.target = "_blank";
      wikiLink.rel = "noopener noreferrer";
      wikiLink.textContent = `维基(${item.wikiSource.lang || "zh"}) ↗`;
      wikiLink.title = `在维基百科查看：${item.wikiSource.title || item.term}`;
      titleWrap.appendChild(wikiLink);
    }

    const actions = document.createElement("div");
    actions.className = "index-item-actions";

    const copyBtn = document.createElement("button");
    copyBtn.className = "text-btn";
    copyBtn.type = "button";
    copyBtn.textContent = "复制";
    copyBtn.addEventListener("click", async () => {
      const lines = [item.term, item.definition];
      if (item.note) lines.push(`备注：${item.note}`);
      await navigator.clipboard.writeText(lines.join("\n\n"));
      copyBtn.textContent = "已复制";
      setTimeout(() => {
        copyBtn.textContent = "复制";
      }, 1200);
    });

    const delBtn = document.createElement("button");
    delBtn.className = "text-btn";
    delBtn.type = "button";
    delBtn.textContent = "删除";
    delBtn.addEventListener("click", async () => {
      conceptIndex = conceptIndex.filter((c) => c.id !== item.id);
      await persistConceptIndex();
      renderConceptIndex();
      updateGlossarySaveButton();
    });

    actions.append(copyBtn, delBtn);
    head.append(titleWrap, actions);

    const defEl = document.createElement("div");
    defEl.className = "index-item-def";
    defEl.textContent = item.definition;

    const noteInput = document.createElement("textarea");
    noteInput.className = "index-note-input";
    noteInput.rows = 1;
    noteInput.placeholder = "添加个人研究备注（失焦自动保存）…";
    noteInput.value = item.note || "";
    noteInput.addEventListener("change", async () => {
      item.note = noteInput.value.trim();
      item.updatedAt = Date.now();
      await persistConceptIndex();
    });

    card.append(head, defEl, noteInput);

    if (Array.isArray(item.sources) && item.sources.length > 0) {
      const sourcesBox = document.createElement("div");
      sourcesBox.className = "index-sources";

      for (const src of item.sources) {
        const row = document.createElement("div");
        row.className = "index-source-row";

        const labelText = `${src.pageTitle || "未命名文献"} · ${formatDateShort(src.savedAt)}`;
        if (src.pageUrl && isSafeHttpUrl(src.pageUrl)) {
          const link = document.createElement("a");
          link.className = "index-source-link";
          link.href = src.pageUrl;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.textContent = `出处 ↗ ${labelText}`;
          link.title = src.pageUrl;
          row.appendChild(link);
        } else {
          const span = document.createElement("span");
          span.textContent = `出处 ${labelText}`;
          row.appendChild(span);
        }

        if (src.contextSnippet) {
          const snip = document.createElement("div");
          snip.className = "index-source-snippet";
          snip.textContent = src.contextSnippet;
          row.appendChild(snip);
        }

        sourcesBox.appendChild(row);
      }

      card.appendChild(sourcesBox);
    }

    els.indexList.appendChild(card);
  }
}

function openIndexDrawer() {
  closeSettings();
  hideSelectionPill();
  renderConceptIndex();
  els.indexOverlay.classList.remove("hidden");
  els.indexSearchInput.focus();
}

function closeIndexDrawer() {
  els.indexOverlay.classList.add("hidden");
}

function triggerFileDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportConceptIndexMarkdown() {
  if (conceptIndex.length === 0) {
    showIndexFeedback("当前没有可导出的词条。", true);
    return;
  }
  const dateTag = formatDateShort(Date.now());
  const blocks = [`# 概念索引 (${dateTag})\n`];
  for (const item of conceptIndex) {
    const lines = [`## ${item.term}\n`, item.definition];
    if (item.note) {
      lines.push(`\n**个人备注**：${item.note}`);
    }
    if (item.wikiSource?.url) {
      lines.push(
        `\n**维基参考**：[${item.wikiSource.title || item.term}](${item.wikiSource.url})`
      );
    }
    if (Array.isArray(item.sources) && item.sources.length > 0) {
      lines.push("\n**文献出处**：");
      for (const s of item.sources) {
        const title = s.pageTitle || "未命名文献";
        const ref =
          s.pageUrl && isSafeHttpUrl(s.pageUrl) ? `[${title}](${s.pageUrl})` : title;
        lines.push(`- ${ref} (${formatDateShort(s.savedAt)})`);
        if (s.contextSnippet) {
          lines.push(`  > ${s.contextSnippet.replace(/\n+/g, " ")}`);
        }
      }
    }
    blocks.push(lines.join("\n"));
  }

  triggerFileDownload(
    `concept-index-${dateTag}.md`,
    blocks.join("\n\n---\n\n"),
    "text/markdown;charset=utf-8"
  );
  showIndexFeedback(`已导出 ${conceptIndex.length} 条概念为 Markdown。`);
}

function exportConceptIndexJson() {
  if (conceptIndex.length === 0) {
    showIndexFeedback("当前没有可备份的词条。", true);
    return;
  }
  const dateTag = formatDateShort(Date.now());
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    items: conceptIndex
  };
  triggerFileDownload(
    `concept-index-backup-${dateTag}.json`,
    JSON.stringify(payload, null, 2),
    "application/json;charset=utf-8"
  );
  showIndexFeedback(`已备份 ${conceptIndex.length} 条概念为 JSON。`);
}

async function importConceptIndexJson(file) {
  if (!file) return;
  try {
    const raw = await file.text();
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : parsed?.items;
    if (!Array.isArray(list)) {
      throw new Error("文件格式不正确");
    }

    let added = 0;
    let merged = 0;
    for (const incoming of list) {
      if (!incoming || !incoming.term || !incoming.definition) continue;
      const existing = findConceptByTerm(incoming.term);
      if (existing) {
        if (!existing.note && incoming.note) existing.note = incoming.note;
        if (!existing.wikiSource && incoming.wikiSource) {
          existing.wikiSource = incoming.wikiSource;
        }
        if (!Array.isArray(existing.sources)) existing.sources = [];
        for (const s of incoming.sources || []) {
          if (!hasSourceEntry(existing, s.pageUrl, s.contextSnippet)) {
            existing.sources.push(s);
          }
        }
        merged += 1;
      } else {
        conceptIndex.push({
          id:
            incoming.id ||
            `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          term: String(incoming.term).trim(),
          definition: String(incoming.definition).trim(),
          note: String(incoming.note || ""),
          wikiSource: incoming.wikiSource || null,
          sources: Array.isArray(incoming.sources) ? incoming.sources : [],
          createdAt: incoming.createdAt || Date.now(),
          updatedAt: incoming.updatedAt || Date.now()
        });
        added += 1;
      }
    }

    conceptIndex.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    await persistConceptIndex();
    renderConceptIndex();
    showIndexFeedback(`导入完成：新增 ${added} 条，合并 ${merged} 条。`);
  } catch (err) {
    showIndexFeedback(`导入失败：${err.message}`, true);
  }
}

// --- Wikipedia Public Action API (zh / en / ja) ---

function chooseWikiLanguages(term) {
  const clean = (term || "").trim();
  const hasKana = /[\u3040-\u30ff]/.test(clean);
  const latinCount = (clean.match(/[A-Za-z]/g) || []).length;
  const hanCount = (clean.match(/[\u4e00-\u9fff]/g) || []).length;

  if (hasKana) return ["ja", "zh"];
  if (latinCount > hanCount * 2) return ["en", "zh"];
  return ["zh", "ja", "en"];
}

function isDisambiguationExtract(extract) {
  const s = (extract || "").trim().slice(0, 140).toLowerCase();
  return (
    s.includes("may refer to:") ||
    s.includes("可以指：") ||
    s.includes("可以指:") ||
    s.includes("曖昧さ回避")
  );
}

function isRelevantWikiPage(term, page) {
  const extract = (page?.extract || "").trim();
  const title = (page?.title || "").trim();
  if (!title || extract.length < 30 || isDisambiguationExtract(extract)) {
    return false;
  }

  const normTerm = term.trim().toLowerCase();
  const normTitle = title.toLowerCase();
  const normIntro = extract.slice(0, 260).toLowerCase();

  if (
    normTitle === normTerm ||
    normTitle.includes(normTerm) ||
    normTerm.includes(normTitle) ||
    normIntro.includes(normTerm)
  ) {
    return true;
  }

  // For multi-word terms (e.g. English phrases), require at least half of significant words in title/intro.
  const tokens = normTerm.split(/[\s\-·・]+/).filter((t) => t.length >= 2);
  if (tokens.length >= 2) {
    const hits = tokens.filter((t) => normTitle.includes(t) || normIntro.includes(t));
    if (hits.length >= Math.ceil(tokens.length * 0.6)) {
      return true;
    }
  }

  return false;
}

async function querySingleWikipedia(lang, term, parentSignal) {
  const timeoutCtrl = new AbortController();
  const timer = setTimeout(() => timeoutCtrl.abort(), 3500);
  const onParentAbort = () => timeoutCtrl.abort();
  if (parentSignal) {
    if (parentSignal.aborted) {
      clearTimeout(timer);
      return null;
    }
    parentSignal.addEventListener("abort", onParentAbort, { once: true });
  }

  try {
    const params = new URLSearchParams({
      action: "query",
      generator: "search",
      gsrsearch: term,
      gsrlimit: "3",
      prop: "extracts|info",
      exintro: "1",
      explaintext: "1",
      exchars: "750",
      inprop: "url",
      redirects: "1",
      format: "json",
      origin: "*"
    });
    if (lang === "zh") {
      params.set(
        "variant",
        settings.targetLang === "繁體中文" ? "zh-hant" : "zh-hans"
      );
    }

    const res = await fetch(
      `https://${lang}.wikipedia.org/w/api.php?${params.toString()}`,
      { signal: timeoutCtrl.signal }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const pagesObj = data?.query?.pages;
    if (!pagesObj) return null;

    const pages = Object.values(pagesObj).sort(
      (a, b) => (a.index || 99) - (b.index || 99)
    );
    for (const page of pages) {
      if (isRelevantWikiPage(term, page)) {
        return {
          title: page.title,
          lang,
          url:
            page.fullurl ||
            `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(page.title)}`,
          extract: page.extract.trim()
        };
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    if (parentSignal) {
      parentSignal.removeEventListener("abort", onParentAbort);
    }
  }
}

async function fetchWikipediaReference(term, parentSignal) {
  if (settings.useWiki === false) return null;
  const cleanTerm = (term || "").trim();
  if (!cleanTerm || cleanTerm.length > 60) return null;

  const langs = chooseWikiLanguages(cleanTerm);
  for (const lang of langs) {
    if (parentSignal?.aborted) return null;
    const hit = await querySingleWikipedia(lang, cleanTerm, parentSignal);
    if (hit) return hit;
  }
  return null;
}

// --- Contextual Term Explanation (划词名词解释) ---

function hideSelectionPill() {
  els.selectionPill.classList.add("hidden");
  pendingSelection = null;
}

function closeGlossaryCard() {
  if (lookupAbortController) {
    lookupAbortController.abort();
    lookupAbortController = null;
  }
  activeGlossaryRequest = null;
  activeGlossaryResult = null;
  els.glossaryCard.classList.add("hidden");
}

function renderGlossaryWikiBar({ wikiSource, indexedConcept }) {
  els.glossaryWikiBar.innerHTML = "";
  const hasWiki = Boolean(wikiSource?.url && isSafeHttpUrl(wikiSource.url));
  const hasIdx = Boolean(indexedConcept);

  if (!hasWiki && !hasIdx) {
    els.glossaryWikiBar.classList.add("hidden");
    return;
  }

  if (hasWiki) {
    const link = document.createElement("a");
    link.href = wikiSource.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = `维基百科(${wikiSource.lang || "zh"}) ↗ ${wikiSource.title || ""}`;
    els.glossaryWikiBar.appendChild(link);
  } else if (hasIdx) {
    const info = document.createElement("span");
    info.textContent = `已收录概念 · 关联 ${(indexedConcept.sources || []).length} 处文献`;
    els.glossaryWikiBar.appendChild(info);
  }

  if (hasWiki && hasIdx) {
    const tag = document.createElement("span");
    tag.textContent = `已索引 (${(indexedConcept.sources || []).length}处)`;
    els.glossaryWikiBar.appendChild(tag);
  }

  els.glossaryWikiBar.classList.remove("hidden");
}

function updateGlossarySaveButton() {
  if (!activeGlossaryResult || !activeGlossaryResult.definition) {
    els.glossarySaveBtn.disabled = true;
    els.glossarySaveBtn.classList.remove("saved");
    els.glossarySaveBtn.textContent = "加入索引";
    return;
  }

  els.glossarySaveBtn.disabled = false;
  const existing = findConceptByTerm(activeGlossaryResult.term);
  if (!existing) {
    els.glossarySaveBtn.classList.remove("saved");
    els.glossarySaveBtn.textContent = "加入索引";
    return;
  }

  const sameSource = hasSourceEntry(
    existing,
    activeGlossaryResult.pageUrl,
    activeGlossaryResult.contextSnippet
  );
  const sameDef = existing.definition.trim() === activeGlossaryResult.definition.trim();

  if (sameSource && sameDef) {
    els.glossarySaveBtn.classList.add("saved");
    els.glossarySaveBtn.textContent = "已索引";
  } else {
    els.glossarySaveBtn.classList.remove("saved");
    els.glossarySaveBtn.textContent = sameSource ? "更新索引" : "+收出处";
  }
}

function extractContextAroundSelection(fullText, term) {
  if (!fullText) return "";
  const idx = fullText.indexOf(term);
  if (idx === -1) return fullText.slice(0, 320);
  const start = Math.max(0, idx - 120);
  const end = Math.min(fullText.length, idx + term.length + 140);
  return fullText.slice(start, end).trim();
}

function buildGlossarySystemInstruction() {
  const lang = settings.targetLang || "简体中文";
  return [
    `你是一位严谨的学术与百科词条助手，负责用自然简练的${lang}为文献阅读者解释选中的概念、术语、人物、机构或历史事件。`,
    "回答原则：",
    "1. 如果提供了维基百科词条摘要，请将你的训练知识与维基百科摘要进行交叉核对，优先采信确凿的年代、人名、机构和事实；若维基词条与当前文献所指并非同一对象，请忽略不相关词条并依据文献语境作答。",
    "2. 先给出清晰准确的基本定义或背景身份，再结合当前文献段落语境说明它在文中的具体所指。",
    "3. 控制在 130 到 280 字左右，直接输出解释正文，不要客套开场白。"
  ].join("\n");
}

function buildGlossaryPrompt(term, contextSnippet, wikiRef) {
  const parts = [`请解释词条：「${term}」。`];
  if (wikiRef?.extract) {
    parts.push(
      `维基百科参考摘要（${wikiRef.lang} · ${wikiRef.title}）：\n"""\n${wikiRef.extract}\n"""`
    );
  }
  if (contextSnippet) {
    parts.push(`当前文献段落上下文：\n"""\n${contextSnippet}\n"""`);
  }
  return parts.join("\n\n");
}

function updateSelectionPill() {
  const entry = entries[currentIndex];
  if (!entry || entry.status === "error" || !entry.text) {
    hideSelectionPill();
    return;
  }

  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
    hideSelectionPill();
    return;
  }

  const range = sel.getRangeAt(0);
  if (
    !els.resultBody.contains(range.startContainer) ||
    !els.resultBody.contains(range.endContainer)
  ) {
    hideSelectionPill();
    return;
  }

  const term = sel.toString().replace(/\s+/g, " ").trim();
  if (!term || term.length > 100) {
    hideSelectionPill();
    return;
  }

  const rect = range.getBoundingClientRect();
  if (!rect || (rect.width === 0 && rect.height === 0)) {
    hideSelectionPill();
    return;
  }

  pendingSelection = {
    entryId: entry.id,
    pageTitle: entry.pageTitle || "未命名文献",
    pageUrl: entry.pageUrl || "",
    term,
    contextSnippet: extractContextAroundSelection(entry.text, term)
  };

  els.selectionPill.classList.remove("hidden");
  const pillW = els.selectionPill.offsetWidth || 72;
  const pillH = els.selectionPill.offsetHeight || 28;

  const rawLeft = rect.left + rect.width / 2 - pillW / 2;
  const left = Math.max(8, Math.min(rawLeft, window.innerWidth - pillW - 8));

  const readerRect = els.reader.getBoundingClientRect();
  const minTop = Math.max(52, readerRect.top + 6);
  const maxTop = Math.max(minTop, readerRect.bottom - pillH - 6);

  let top = rect.top - pillH - 8;
  if (top < minTop) {
    top = rect.bottom + 8;
  }
  top = Math.max(minTop, Math.min(top, maxTop));

  els.selectionPill.style.left = `${Math.round(left)}px`;
  els.selectionPill.style.top = `${Math.round(top)}px`;
}

async function runGlossaryLookup(req, forceRefresh = false) {
  if (!req || !req.term) return;

  if (lookupAbortController) {
    lookupAbortController.abort();
  }

  activeGlossaryRequest = req;
  activeGlossaryResult = null;
  const cacheKey = `${req.entryId || "global"}::${req.term}`;

  els.glossaryCard.classList.remove("hidden");
  els.glossaryTerm.textContent = req.term;
  els.glossaryTerm.title = req.term;
  els.glossaryBody.classList.remove("error-text");
  updateGlossarySaveButton();

  // 1. Check persistent Concept Index first when not forcing refresh.
  const indexed = !forceRefresh ? findConceptByTerm(req.term) : null;
  if (indexed) {
    els.glossaryStatus.className = "glossary-status done";
    els.glossaryStatus.textContent = "来自索引";
    els.glossaryBody.textContent = indexed.definition;
    els.glossaryBody.scrollTop = 0;
    renderGlossaryWikiBar({ wikiSource: indexed.wikiSource, indexedConcept: indexed });
    activeGlossaryResult = {
      term: req.term,
      definition: indexed.definition,
      wikiSource: indexed.wikiSource || null,
      pageTitle: req.pageTitle,
      pageUrl: req.pageUrl,
      contextSnippet: req.contextSnippet
    };
    updateGlossarySaveButton();
    return;
  }

  // 2. Check in-session cache.
  if (!forceRefresh && glossaryCache.has(cacheKey)) {
    const cached = glossaryCache.get(cacheKey);
    els.glossaryStatus.className = "glossary-status done";
    els.glossaryStatus.textContent = "已缓存";
    els.glossaryBody.textContent = cached.definition;
    els.glossaryBody.scrollTop = 0;
    renderGlossaryWikiBar({ wikiSource: cached.wikiSource, indexedConcept: null });
    activeGlossaryResult = {
      term: req.term,
      definition: cached.definition,
      wikiSource: cached.wikiSource || null,
      pageTitle: req.pageTitle,
      pageUrl: req.pageUrl,
      contextSnippet: req.contextSnippet
    };
    updateGlossarySaveButton();
    return;
  }

  if (!hasUsableAuth()) {
    openSettings();
    showBanner("请先在设置中填写 API Key 并保存。");
    return;
  }

  const controller = new AbortController();
  lookupAbortController = controller;
  const startedAt = Date.now();
  let outputText = "";
  let wikiRef = null;
  let stageText = settings.useWiki !== false ? "检索维基" : "查询中";

  els.glossaryRetryBtn.disabled = true;
  els.glossarySaveBtn.disabled = true;
  els.glossaryStatus.className = "glossary-status loading";
  els.glossaryStatus.textContent = `${stageText} 0s…`;
  els.glossaryBody.textContent = "";
  renderGlossaryWikiBar({ wikiSource: null, indexedConcept: null });

  const timer = setInterval(() => {
    if (lookupAbortController !== controller) return;
    const sec = Math.floor((Date.now() - startedAt) / 1000);
    els.glossaryStatus.textContent = outputText
      ? `输出中 ${sec}s…`
      : `${stageText} ${sec}s…`;
  }, 400);

  try {
    // Step A: Fast Wikipedia cross-check (3.5s timeout, graceful fallback).
    if (settings.useWiki !== false) {
      wikiRef = await fetchWikipediaReference(req.term, controller.signal);
      if (controller.signal.aborted) return;
      if (wikiRef) {
        renderGlossaryWikiBar({
          wikiSource: {
            title: wikiRef.title,
            lang: wikiRef.lang,
            url: wikiRef.url
          },
          indexedConcept: findConceptByTerm(req.term)
        });
      }
      stageText = wikiRef ? "交叉核对中" : "查询中";
      const secNow = Math.floor((Date.now() - startedAt) / 1000);
      els.glossaryStatus.textContent = `${stageText} ${secNow}s…`;
    }

    // Step B: Stream cross-checked explanation from configured LLM.
    const sysInstruction = buildGlossarySystemInstruction();
    const prompt = buildGlossaryPrompt(req.term, req.contextSnippet, wikiRef);
    const onDelta = (chunk) => {
      if (lookupAbortController !== controller) return;
      outputText += chunk;
      els.glossaryBody.textContent = outputText;
    };

    const invokeLookup = () =>
      settings.provider === "gemini"
        ? streamGeminiNative({
            dataUrl: null,
            prompt,
            systemInstruction: sysInstruction,
            signal: controller.signal,
            onDelta
          })
        : streamOpenAICompatible({
            dataUrl: null,
            prompt,
            systemInstruction: sysInstruction,
            signal: controller.signal,
            onDelta
          });

    let result;
    try {
      result = await invokeLookup();
    } catch (firstErr) {
      if (
        !outputText &&
        firstErr instanceof HttpStatusError &&
        (firstErr.status === 503 || firstErr.status === 429)
      ) {
        els.glossaryStatus.textContent = "服务繁忙，重试中…";
        await sleep(1600, controller.signal);
        result = await invokeLookup();
      } else {
        throw firstErr;
      }
    }

    let check = isTruncatedOrIncomplete(result, outputText, 25);
    if (check.incomplete && lookupAbortController === controller) {
      const savedPartial = outputText;
      outputText = "";
      els.glossaryBody.textContent = "";
      els.glossaryStatus.textContent = `不完整 (${check.reason})，重试中…`;

      const retryResult =
        settings.provider === "gemini"
          ? await generateGeminiOnce({
              dataUrl: null,
              prompt,
              systemInstruction: sysInstruction,
              signal: controller.signal,
              onDelta
            })
          : await invokeLookup();

      if (!outputText.trim() && savedPartial.trim()) {
        outputText = savedPartial;
        els.glossaryBody.textContent = outputText;
      } else {
        result = retryResult;
      }
      check = isTruncatedOrIncomplete(result, outputText, 25);
    }

    if (lookupAbortController === controller) {
      const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
      const wikiMeta = wikiRef
        ? { title: wikiRef.title, lang: wikiRef.lang, url: wikiRef.url }
        : null;

      if (check.incomplete) {
        els.glossaryStatus.className = "glossary-status error";
        els.glossaryStatus.textContent = `疑似截断 (${check.reason})`;
      } else {
        els.glossaryStatus.className = "glossary-status done";
        els.glossaryStatus.textContent = wikiMeta
          ? `核对完成 ${elapsed}s`
          : `完成 ${elapsed}s`;
        if (outputText.trim()) {
          glossaryCache.set(cacheKey, {
            definition: outputText.trim(),
            wikiSource: wikiMeta
          });
          activeGlossaryResult = {
            term: req.term,
            definition: outputText.trim(),
            wikiSource: wikiMeta,
            pageTitle: req.pageTitle,
            pageUrl: req.pageUrl,
            contextSnippet: req.contextSnippet
          };
          updateGlossarySaveButton();
        }
      }
    }
  } catch (err) {
    if (err.name === "AbortError") return;
    if (lookupAbortController === controller) {
      els.glossaryStatus.className = "glossary-status error";
      els.glossaryStatus.textContent = "失败";
      els.glossaryBody.classList.add("error-text");
      els.glossaryBody.textContent = `名词解释请求失败：${err.message}`;
    }
  } finally {
    clearInterval(timer);
    if (lookupAbortController === controller) {
      lookupAbortController = null;
      els.glossaryRetryBtn.disabled = false;
      updateGlossarySaveButton();
    }
  }
}

els.resultBody.addEventListener("mouseup", () => {
  setTimeout(updateSelectionPill, 0);
});

els.resultBody.addEventListener("keyup", () => {
  setTimeout(updateSelectionPill, 0);
});

els.reader.addEventListener("scroll", hideSelectionPill, { passive: true });

// Prevent mousedown on the pill from clearing the highlighted selection before click fires.
els.selectionPill.addEventListener("mousedown", (e) => {
  e.preventDefault();
});

els.selectionPill.addEventListener("click", () => {
  if (!pendingSelection) return;
  const req = { ...pendingSelection };
  hideSelectionPill();
  runGlossaryLookup(req, false);
});

els.glossaryCloseBtn.addEventListener("click", closeGlossaryCard);

// Drag handle to adjust docked glossary panel height smoothly
els.glossaryResizeHandle.addEventListener("mousedown", (e) => {
  e.preventDefault();
  const startY = e.clientY;
  const startHeight = els.glossaryCard.getBoundingClientRect().height;
  const minH = 130;
  const maxH = Math.max(minH, Math.floor(window.innerHeight * 0.68));

  const onMove = (moveEvent) => {
    const deltaY = startY - moveEvent.clientY;
    const nextH = Math.max(minH, Math.min(maxH, startHeight + deltaY));
    els.glossaryCard.style.height = `${Math.round(nextH)}px`;
  };

  const onUp = () => {
    document.removeEventListener("mousemove", onMove);
    document.removeEventListener("mouseup", onUp);
    document.body.style.userSelect = "";
  };

  document.body.style.userSelect = "none";
  document.addEventListener("mousemove", onMove);
  document.addEventListener("mouseup", onUp);
});

els.glossarySaveBtn.addEventListener("click", async () => {
  if (!activeGlossaryResult || !activeGlossaryResult.definition) return;
  const saved = await upsertConceptFromResult(activeGlossaryResult);
  if (saved) {
    renderGlossaryWikiBar({
      wikiSource: saved.wikiSource,
      indexedConcept: saved
    });
    updateGlossarySaveButton();
  }
});

els.openIndexBtn.addEventListener("click", openIndexDrawer);
els.closeIndexBtn.addEventListener("click", closeIndexDrawer);
els.indexBackdrop.addEventListener("click", closeIndexDrawer);
els.indexSearchInput.addEventListener("input", renderConceptIndex);
els.exportMdBtn.addEventListener("click", exportConceptIndexMarkdown);
els.exportJsonBtn.addEventListener("click", exportConceptIndexJson);
els.importJsonBtn.addEventListener("click", () => {
  els.importJsonInput.value = "";
  els.importJsonInput.click();
});
els.importJsonInput.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (file) importConceptIndexJson(file);
});

els.glossaryRetryBtn.addEventListener("click", () => {
  if (!activeGlossaryRequest) return;
  runGlossaryLookup(activeGlossaryRequest, true);
});

els.glossaryCopyBtn.addEventListener("click", async () => {
  const text = els.glossaryBody.textContent.trim();
  if (!text || els.glossaryBody.classList.contains("error-text")) return;
  await navigator.clipboard.writeText(
    activeGlossaryRequest ? `${activeGlossaryRequest.term}\n${text}` : text
  );
  const prev = els.glossaryCopyBtn.textContent;
  els.glossaryCopyBtn.textContent = "已复制";
  setTimeout(() => {
    els.glossaryCopyBtn.textContent = prev;
  }, 1200);
});

document.addEventListener("mousedown", (e) => {
  if (
    !els.selectionPill.classList.contains("hidden") &&
    !els.selectionPill.contains(e.target) &&
    !els.resultBody.contains(e.target)
  ) {
    hideSelectionPill();
  }
});

// Close overlays on Escape key
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (!els.settingsOverlay.classList.contains("hidden")) {
    closeSettings();
  } else if (!els.indexOverlay.classList.contains("hidden")) {
    closeIndexDrawer();
  } else if (!els.glossaryCard.classList.contains("hidden")) {
    closeGlossaryCard();
  } else if (!els.selectionPill.classList.contains("hidden")) {
    hideSelectionPill();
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
settingsReadyPromise = Promise.all([loadSettings(), loadConceptIndex()]);
(async function init() {
  await settingsReadyPromise;
  renderCurrentView(true);
  await consumePendingCapture();
})();
