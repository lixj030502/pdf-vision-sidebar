// Ensure clicking the toolbar icon opens the side panel directly.
chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((err) => console.error("Failed to set sidePanel behavior:", err));
});

// Helper: capture the currently visible viewport of the target window.
function captureVisibleViewport(windowId, tab) {
  chrome.tabs.captureVisibleTab(
    windowId,
    { format: "jpeg", quality: 82 },
    (dataUrl) => {
      if (chrome.runtime.lastError || !dataUrl) {
        const errorMsg =
          chrome.runtime.lastError?.message || "无法截取当前标签页画面";
        chrome.runtime
          .sendMessage({ type: "CAPTURE_ERROR", error: errorMsg })
          .catch(() => {});
        return;
      }

      const payload = {
        captureId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        dataUrl,
        pageTitle: tab?.title || "未命名页面",
        pageUrl: tab?.url || "",
        capturedAt: Date.now()
      };

      // Save to session storage so a freshly-opened side panel can pick it up
      // even if it missed the runtime message during initialization.
      chrome.storage.session.set({ pendingCapture: payload }, () => {
        chrome.runtime
          .sendMessage({ type: "NEW_CAPTURE", payload })
          .catch(() => {
            // Side panel may still be mounting; it will read pendingCapture on load.
          });
      });
    }
  );
}

// Handle keyboard shortcut trigger.
// IMPORTANT: Call chrome.sidePanel.open() synchronously inside the callback chain
// without prior await, so the user gesture token stays valid.
chrome.commands.onCommand.addListener((command, tab) => {
  if (command !== "capture-and-translate") return;

  if (tab && typeof tab.windowId === "number") {
    chrome.sidePanel.open({ windowId: tab.windowId }, () => {
      if (chrome.runtime.lastError) {
        console.warn("sidePanel.open warning:", chrome.runtime.lastError.message);
      }
    });
    captureVisibleViewport(tab.windowId, tab);
    return;
  }

  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const activeTab = tabs?.[0];
    if (!activeTab) return;
    chrome.sidePanel.open({ windowId: activeTab.windowId }, () => {
      if (chrome.runtime.lastError) {
        console.warn("sidePanel.open warning:", chrome.runtime.lastError.message);
      }
    });
    captureVisibleViewport(activeTab.windowId, activeTab);
  });
});

// Handle manual capture request initiated from inside the side panel button.
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "REQUEST_CAPTURE") return false;

  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const activeTab = tabs?.[0];
    if (!activeTab) {
      sendResponse({ ok: false, error: "未找到当前活动标签页" });
      return;
    }

    chrome.tabs.captureVisibleTab(
      activeTab.windowId,
      { format: "jpeg", quality: 82 },
      (dataUrl) => {
        if (chrome.runtime.lastError || !dataUrl) {
          sendResponse({
            ok: false,
            error:
              chrome.runtime.lastError?.message ||
              "无法截取当前标签页（受保护的浏览器内置页面不可截取）"
          });
          return;
        }

        sendResponse({
          ok: true,
          payload: {
            captureId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            dataUrl,
            pageTitle: activeTab.title || "未命名页面",
            pageUrl: activeTab.url || "",
            capturedAt: Date.now()
          }
        });
      }
    );
  });

  // Keep message channel open for async sendResponse.
  return true;
});
