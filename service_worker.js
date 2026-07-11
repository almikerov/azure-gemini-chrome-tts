const MENU_READ = "gemini-tts-read-selection";
const AI_STUDIO_URL = "https://aistudio.google.com/u/1/generate-speech?model=gemini-3.1-flash-tts-preview";

const DEFAULT_SETTINGS = {
  engine: "gemini",
  azureVoice: "zh-CN-XiaoxiaoNeural",
  azureRate: 0,
  azurePitch: 0,
  aiStudioUrl: AI_STUDIO_URL,
  languageCode: "auto",
  languageName: "Auto-detect",
  ignoreOtherLanguages: false,
  maxCharacters: 3500
};

let currentRunId = 0;

chrome.runtime.onInstalled.addListener(async () => {
  await ensureDefaults();
  setupContextMenus();
  setupAzureSpoofing();
});

chrome.runtime.onStartup.addListener(async () => {
  await ensureDefaults();
  setupContextMenus();
  setupAzureSpoofing();
});

function setupAzureSpoofing() {
  chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [1],
    addRules: [
      {
        id: 1,
        priority: 1,
        action: {
          type: "modifyHeaders",
          requestHeaders: [
            { header: "Origin", operation: "remove" },
            { header: "User-Agent", operation: "set", value: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0" }
          ]
        },
        condition: {
          urlFilter: "wss://speech.platform.bing.com/*",
          resourceTypes: ["websocket"]
        }
      }
    ]
  });
}

function setupContextMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_READ,
      title: "Read Selected Text",
      contexts: ["selection"]
    });
  });
}

chrome.contextMenus.onClicked.addListener((info) => {
  if (info.menuItemId === MENU_READ) {
    readSelection(info.selectionText || "");
  }
});

chrome.commands.onCommand.addListener((command) => {
  if (command === "read-selection") {
    readActiveTabSelection();
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== "object") {
    return false;
  }

  if (message.type === "GET_STATUS") {
    getSettings().then(async (settings) => {
      const aiStudioTab = await getStoredAiStudioTab();
      sendResponse({
        ok: true,
        configured: true,
        engine: settings.engine,
        aiStudioUrl: settings.aiStudioUrl,
        aiStudioTabOpen: Boolean(aiStudioTab?.id),
        languageName: settings.languageName
      });
    });
    return true;
  }

  if (message.type === "OPEN_OPTIONS") {
    chrome.runtime.openOptionsPage();
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === "OPEN_AI_STUDIO") {
    openAiStudio({ active: true })
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: getErrorMessage(error) }));
    return true;
  }

  if (message.type === "STOP_PLAYBACK") {
    stopPlayback()
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: getErrorMessage(error) }));
    return true;
  }

  if (message.type === "TEST_TTS") {
    synthesizeWithEngine(message.text || "Hello from text to speech. This is a short voice test.")
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: getErrorMessage(error) }));
    return true;
  }

  return false;
});

async function ensureDefaults() {
  const stored = await chrome.storage.sync.get(Object.keys(DEFAULT_SETTINGS));
  const updates = {};

  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    if (stored[key] === undefined || stored[key] === null) {
      updates[key] = value;
    }
  }

  const normalizedAiStudioUrl = sanitizeAiStudioUrl(stored.aiStudioUrl);
  if (stored.aiStudioUrl && stored.aiStudioUrl !== normalizedAiStudioUrl) {
    updates.aiStudioUrl = normalizedAiStudioUrl;
  }

  if (Object.keys(updates).length > 0) {
    await chrome.storage.sync.set(updates);
  }
}

async function getSettings() {
  const stored = await chrome.storage.sync.get(Object.keys(DEFAULT_SETTINGS));
  return { ...DEFAULT_SETTINGS, ...stored };
}

async function readSelection(selectionText) {
  const text = normalizeSelection(selectionText);

  if (!text) {
    await setBadge("!");
    return;
  }

  try {
    await synthesizeWithEngine(text);
  } catch (error) {
    console.error(error);
    await setBadge("!");

    if (shouldOpenAiStudioForSetup(error)) {
      await openAiStudio({ active: true });
    }
  }
}

async function synthesizeWithEngine(text) {
  const settings = await getSettings();
  let filteredText = filterTextBySelectedLanguage(text, settings);
  if (!filteredText) {
    await setBadge("!");
    await new Promise((resolve) => setTimeout(resolve, 900));
    filteredText = text;
  }

  const limitedText = filteredText.slice(0, clampMaxCharacters(settings.maxCharacters));
  const runId = Date.now();
  currentRunId = runId;
  await setBadge("...");

  if (settings.engine === "azure") {
    await runAzureTts(limitedText, settings.azureVoice || "zh-CN-XiaoxiaoNeural", runId, settings.azureRate || 0, settings.azurePitch || 0);
    await setBadge("ON");
    clearBadgeSoon(2500);
  } else {
    await synthesizeWithAiStudio(limitedText, runId);
  }
}

async function runAzureTts(text, voice, runId, rate = 0, pitch = 0) {
  const secMsGec = await generateSecMsGec();
  const wsUrl = `wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=6A5AA1D4EAFF4E9FB37E23D68491D6F4&Sec-MS-GEC=${secMsGec}&Sec-MS-GEC-Version=1-143.0.3650.75`;

  const uuid = crypto.randomUUID().replace(/-/g, '');
  const timestamp = new Date().toISOString();

  const msg1 = `X-Timestamp:${timestamp}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"true"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}`;
  
  const escapedText = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  const rateStr = rate >= 0 ? `+${rate}%` : `${rate}%`;
  const pitchStr = pitch >= 0 ? `+${pitch}%` : `${pitch}%`;
  const ssml = `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'><voice name='${voice}'><prosody pitch='${pitchStr}' rate='${rateStr}' volume='+0%'>${escapedText}</prosody></voice></speak>`;
  const msg2 = `X-RequestId:${uuid}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${timestamp}\r\nPath:ssml\r\n\r\n${ssml}`;

  if (!(await chrome.offscreen.hasDocument())) {
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['AUDIO_PLAYBACK'],
      justification: 'Playing Azure TTS audio in background'
    });
  }

  const timeoutMs = getAzureTtsTimeoutMs(text);
  const response = await chrome.runtime.sendMessage({ type: "TTS_REQUEST", wsUrl, msg1, msg2, runId, timeoutMs });
  if (!response?.ok) {
    throw new Error(response?.error || "Failed to synthesize in sandbox");
  }
}

function getAzureTtsTimeoutMs(text) {
  const baseMs = 30000;
  const perCharacterMs = 60;
  const maxMs = 180000;
  return Math.min(maxMs, Math.max(baseMs, baseMs + String(text || "").length * perCharacterMs));
}

async function playOffscreenAudio(url) {
  if (!(await chrome.offscreen.hasDocument())) {
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['AUDIO_PLAYBACK'],
      justification: 'Playing Azure TTS audio in background'
    });
  }
  await chrome.runtime.sendMessage({ type: "PLAY_AUDIO", url });
}

async function stopOffscreenAudio() {
  if (await chrome.offscreen.hasDocument()) {
    await chrome.runtime.sendMessage({ type: "STOP_AUDIO" }).catch(() => {});
  }
}

async function generateSecMsGec() {
  let ticks = Date.now() / 1000;
  ticks += 11644473600; // WIN_EPOCH
  ticks = Math.floor(ticks / 300) * 300;
  ticks *= 10000000; // S_TO_NS / 100

  const strToHash = ticks.toString() + "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
  
  const encoder = new TextEncoder();
  const data = encoder.encode(strToHash);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

async function readActiveTabSelection() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) {
      await setBadge("!");
      return;
    }

    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: getPageSelection
    });

    await readSelection(result?.result || "");
  } catch (error) {
    console.error(error);
    await setBadge("!");
  }
}

function getPageSelection() {
  const active = document.activeElement;
  if (
    active
    && typeof active.selectionStart === "number"
    && typeof active.selectionEnd === "number"
    && active.selectionStart !== active.selectionEnd
  ) {
    return active.value.slice(active.selectionStart, active.selectionEnd);
  }

  return window.getSelection()?.toString() || "";
}

async function synthesizeWithAiStudio(limitedText, runId) {
  const tab = await openAiStudio({ active: false });
  await waitForTabReady(tab.id);

  const readyTab = await chrome.tabs.get(tab.id);
  if (!readyTab.url?.startsWith("https://aistudio.google.com/")) {
    throw new Error("Google AI Studio needs sign-in. Open the AI Studio tab once and log in.");
  }

  if (currentRunId !== runId) {
    return;
  }

  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    world: "MAIN",
    func: runAiStudioTts,
    args: [limitedText, { runId }]
  });

  if (!result?.ok) {
    throw new Error(result?.error || "Google AI Studio did not start reading.");
  }

  await setBadge("ON");
  clearBadgeSoon(2500);
}

async function openAiStudio({ active }) {
  const settings = await getSettings();
  const url = sanitizeAiStudioUrl(settings.aiStudioUrl);
  const existing = await getStoredAiStudioTab();

  if (existing?.id) {
    const updateProperties = { active };
    if (!isAiStudioSpeechUrl(existing.url)) {
      updateProperties.url = url;
    }
    return chrome.tabs.update(existing.id, updateProperties);
  }

  const [matchingTab] = await chrome.tabs.query({ url: "https://aistudio.google.com/*" });
  if (matchingTab?.id) {
    await chrome.storage.local.set({ aiStudioTabId: matchingTab.id });
    const updateProperties = { active };
    if (!isAiStudioSpeechUrl(matchingTab.url)) {
      updateProperties.url = url;
    }
    return chrome.tabs.update(matchingTab.id, updateProperties);
  }

  const created = await chrome.tabs.create({ url, active });
  await chrome.storage.local.set({ aiStudioTabId: created.id });
  return created;
}

async function getStoredAiStudioTab() {
  const { aiStudioTabId } = await chrome.storage.local.get("aiStudioTabId");
  if (!aiStudioTabId) {
    return null;
  }

  try {
    const tab = await chrome.tabs.get(aiStudioTabId);
    if (!tab?.id || tab.discarded) {
      return null;
    }
    return tab;
  } catch {
    await chrome.storage.local.remove("aiStudioTabId");
    return null;
  }
}

function sanitizeAiStudioUrl(value) {
  const url = String(value || AI_STUDIO_URL).trim();
  if (isAiStudioSpeechUrl(url)) {
    return url;
  }
  return AI_STUDIO_URL;
}

function isAiStudioSpeechUrl(value) {
  try {
    const url = new URL(value || "");
    return url.origin === "https://aistudio.google.com" && url.pathname === "/u/1/generate-speech";
  } catch {
    return false;
  }
}

async function waitForTabReady(tabId) {
  const started = Date.now();
  while (Date.now() - started < 30000) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.status === "complete") {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
}

async function stopPlayback() {
  currentRunId = 0;
  
  await stopOffscreenAudio();
  
  const tab = await getStoredAiStudioTab();

  if (tab?.id) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: "MAIN",
        func: stopAiStudioAudio
      });
    } catch (error) {
      console.debug("AI Studio stop command was not delivered.", error);
    }
  }

  await clearBadgeSoon(0);
}

function runAiStudioTts(text, options) {
  window.__geminiTtsRunId = options?.runId || Date.now();

  return new Promise((resolve) => {
    const timeoutMs = 65000;
    const runStarted = Date.now();

    run().then(resolve).catch((error) => {
      resolve({ ok: false, error: error?.message || String(error), runId: options?.runId });
    });

    function checkAborted() {
      if (window.__geminiTtsRunId !== options?.runId) {
        throw new Error("Aborted by newer request or stop command.");
      }
    }

    async function run() {
      checkAborted();
      if (isSignInPage()) {
        throw new Error("Google AI Studio needs sign-in. Open the AI Studio tab once and log in.");
      }

      const stopButtons = [...document.querySelectorAll("button, [role='button']")]
        .filter((button) => isVisible(button) && !isDisabled(button) && /stop|pause|cancel/i.test(getAccessibleText(button)));
      for (const btn of stopButtons) {
          btn.click();
      }
      if (stopButtons.length > 0) {
          await sleep(500);
      }
      checkAborted();

      const editor = await waitFor(findTextEditor, 25000);
      const currentText = getEditorText(editor);
      
      if (currentText.trim() === text.trim() && text.trim().length > 0) {
          const playButtons = [...document.querySelectorAll("button, [role='button']")]
            .filter((button) => isVisible(button) && !isDisabled(button))
            .filter((button) => /play|listen|resume/i.test(getAccessibleText(button)));
          
          if (playButtons.length > 0) {
              const lastPlayButton = playButtons[playButtons.length - 1];
              lastPlayButton.click();
              return { ok: true, runId: options?.runId };
          }
      }

      await setEditorText(editor, text);
      checkAborted();
      await sleep(1200);
      checkAborted();
      if (!getEditorText(editor).includes(text.slice(0, 120))) {
        throw new Error("Google AI Studio text field did not accept the selected text.");
      }

      const generateButton = await waitFor(findGenerateButton, 25000);
      const oldState = captureAudioAndButtons();
      
      editor.focus();
      editor.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Enter", code: "Enter", ctrlKey: true }));
      editor.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, cancelable: true, key: "Enter", code: "Enter", ctrlKey: true }));
      
      if (generateButton) {
          generateButton.scrollIntoView({ block: "center", inline: "center" });
          await sleep(250);
          checkAborted();
          generateButton.click();
      }

      await waitForPlaybackStart(oldState);
      return { ok: true, runId: options?.runId };
    }

    function captureAudioAndButtons() {
       const audios = new Map();
       for (const a of document.querySelectorAll("audio")) {
           audios.set(a, a.src || a.currentSrc || "");
       }
       const buttons = new Map();
       for (const b of document.querySelectorAll("button, [role='button']")) {
           buttons.set(b, getAccessibleText(b));
       }
       return { audios, buttons };
    }

    function isSignInPage() {
      return location.hostname.includes("accounts.google.com")
        || document.body?.innerText?.toLowerCase().includes("sign in with google");
    }

    function findTextEditor() {
      const editors = [
        ...document.querySelectorAll("textarea, input[type='text'], [contenteditable='true'], [role='textbox']")
      ].filter(isVisible);

      return editors
        .map((element) => ({ element, score: scoreTextEditor(element) }))
        .filter((item) => item.score > -100)
        .sort((a, b) => b.score - a.score)[0]?.element || null;
    }

    async function setEditorText(editor, value) {
      editor.scrollIntoView({ block: "center", inline: "center" });
      editor.focus();

      if (editor instanceof HTMLTextAreaElement || editor instanceof HTMLInputElement) {
        const prototype = editor instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
        editor.select?.();
        dispatchKeyboardShortcut(editor, "a", true);
        dispatchKeyboard(editor, "Backspace");
        setter?.call(editor, "");
        editor.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward", data: null }));
        setter?.call(editor, value);
        editor.dispatchEvent(new InputEvent("beforeinput", { bubbles: true, cancelable: true, inputType: "insertText", data: value }));
        editor.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: value }));
        editor.dispatchEvent(new Event("change", { bubbles: true }));
        if (editor.value !== value) {
          editor.value = value;
          editor.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertReplacementText", data: value }));
        }
        await commitEditor(editor);
        return;
      }

      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(editor);
      selection.removeAllRanges();
      selection.addRange(range);
      dispatchKeyboardShortcut(editor, "a", true);
      dispatchKeyboard(editor, "Backspace");
      editor.dispatchEvent(new InputEvent("beforeinput", { bubbles: true, cancelable: true, inputType: "deleteContentBackward", data: null }));
      document.execCommand("delete", false);
      editor.dispatchEvent(new InputEvent("beforeinput", { bubbles: true, cancelable: true, inputType: "insertText", data: value }));
      document.execCommand("insertText", false, value);
      editor.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: value }));
      editor.dispatchEvent(new Event("change", { bubbles: true }));
      if (!getEditorText(editor).includes(value.slice(0, 120))) {
        editor.textContent = value;
        editor.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertReplacementText", data: value }));
        editor.dispatchEvent(new Event("change", { bubbles: true }));
      }
      await commitEditor(editor);
    }

    async function commitEditor(editor) {
      editor.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: "Process" }));
      editor.dispatchEvent(new Event("change", { bubbles: true }));
      editor.dispatchEvent(new FocusEvent("blur", { bubbles: true }));
      await sleep(200);
      checkAborted();
      editor.focus();
      editor.dispatchEvent(new FocusEvent("focus", { bubbles: true }));
      await sleep(200);
      checkAborted();
      editor.dispatchEvent(new Event("change", { bubbles: true }));
    }

    function dispatchKeyboardShortcut(element, key, ctrlKey) {
      element.dispatchEvent(new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key,
        code: `Key${key.toUpperCase()}`,
        ctrlKey
      }));
      element.dispatchEvent(new KeyboardEvent("keyup", {
        bubbles: true,
        cancelable: true,
        key,
        code: `Key${key.toUpperCase()}`,
        ctrlKey
      }));
    }

    function dispatchKeyboard(element, key) {
      element.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key }));
      element.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, cancelable: true, key }));
    }

    function scoreTextEditor(element) {
      const label = getAccessibleText(element).toLowerCase();
      const rect = element.getBoundingClientRect();
      const text = getEditorText(element);
      let score = Math.min(rect.width * rect.height / 1000, 120);

      if (/search|filter|voice|speaker|model|style|temperature|token|api|key/.test(label)) {
        score -= 180;
      }
      if (/speech block text/i.test(label)) {
        score += 200;
      } else if (/text|prompt|script|speech|content|input|enter|type/.test(label)) {
        score += 80;
      }
      if (/textarea/i.test(element.tagName) || element.getAttribute("role") === "textbox") {
        score += 30;
      }
      if (element.isContentEditable) {
        score += 20;
      }
      if (text.length > 20) {
        score += 25;
      }
      if (rect.height < 40 || rect.width < 180) {
        score -= 80;
      }

      return score;
    }

    function getEditorText(element) {
      if (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) {
        return element.value || "";
      }
      return element.textContent || "";
    }

    function findGenerateButton() {
      const buttons = [
        ...document.querySelectorAll("button, [role='button']")
      ].filter((button) => isVisible(button) && !isDisabled(button));

      return buttons
        .map((button) => ({ button, score: scoreGenerateButton(button) }))
        .filter((item) => item.score > 0)
        .sort((a, b) => b.score - a.score)[0]?.button || null;
    }

    function scoreGenerateButton(button) {
      const label = getAccessibleText(button).toLowerCase();
      let score = 0;

      if (/run|generate|submit/.test(label)) {
        score += 200;
      }
      if (/ctrl\+enter|command\+enter/.test(label)) {
        score += 200;
      }
      if (/play|listen|resume|pause|stop|replay|download|voice|speaker|test/.test(label)) {
        score -= 200;
      }

      const rect = button.getBoundingClientRect();
      if (rect.width < 24 || rect.height < 24) {
        score -= 20;
      }

      return score;
    }

    async function waitForPlaybackStart(oldState) {
      const generated = await waitFor(() => {
        // 1. Check if audio is already actively playing (autoplay succeeded)
        for (const audio of document.querySelectorAll("audio")) {
           if (!audio.paused && audio.currentTime > 0) {
               return true;
           }
        }

        // 2. Check for a new or newly-enabled Play button and click it
        for (const button of document.querySelectorAll("button, [role='button']")) {
           if (!isVisible(button) || isDisabled(button)) continue;
           const currentText = getAccessibleText(button);
           if (/play|listen|resume|volume|headphones/i.test(currentText)) {
               const oldText = oldState.buttons.get(button);
               if (oldText === undefined || oldText !== currentText) {
                   button.click();
                   return true;
               }
           }
        }

        return false;
      }, 60000);

      if (!generated) {
        throw new Error("Google AI Studio did not expose generated audio. The page layout may have changed.");
      }
    }

    function waitFor(getValue, maxMs) {
      return new Promise((waitResolve, waitReject) => {
        const stepStarted = Date.now();
        const tick = () => {
          if (window.__geminiTtsRunId !== options?.runId) {
            waitReject(new Error("Aborted by newer request or stop command."));
            return;
          }

          if (Date.now() - runStarted > timeoutMs) {
            waitReject(new Error("Google AI Studio took too long to respond."));
            return;
          }

          const value = getValue();
          if (value) {
            waitResolve(value);
            return;
          }

          if (Date.now() - stepStarted > maxMs) {
            waitReject(new Error("Google AI Studio controls were not found."));
            return;
          }

          setTimeout(tick, 350);
        };
        tick();
      });
    }

    function sleep(ms) {
      return new Promise((sleepResolve, sleepReject) => {
          setTimeout(() => {
              if (window.__geminiTtsRunId !== options?.runId) {
                  sleepReject(new Error("Aborted by newer request or stop command."));
              } else {
                  sleepResolve();
              }
          }, ms);
      });
    }

    function getAccessibleText(element) {
      return [
        element.getAttribute("aria-label"),
        element.getAttribute("title"),
        element.getAttribute("placeholder"),
        element.getAttribute("data-test-id"),
        element.getAttribute("data-testid"),
        element.textContent
      ].filter(Boolean).join(" ");
    }

    function isVisible(element) {
      const rect = element.getBoundingClientRect();
      const style = window.getComputedStyle(element);
      return rect.width > 0
        && rect.height > 0
        && style.visibility !== "hidden"
        && style.display !== "none";
    }

    function isDisabled(element) {
      return element.disabled
        || element.getAttribute("aria-disabled") === "true"
        || element.closest("[disabled], [aria-disabled='true']");
    }
  });
}

function stopAiStudioAudio() {
  window.__geminiTtsRunId = 0;

  for (const audio of document.querySelectorAll("audio")) {
    audio.pause();
    audio.currentTime = 0;
  }

  for (const button of document.querySelectorAll("button, [role='button']")) {
    const label = [
      button.getAttribute("aria-label"),
      button.getAttribute("title"),
      button.textContent
    ].filter(Boolean).join(" ");

    if (/stop|pause|cancel/i.test(label) && !button.disabled && button.getAttribute("aria-disabled") !== "true") {
      button.click();
    }
  }
}

function normalizeSelection(selectionText) {
  return String(selectionText || "")
    .replace(/\s+/g, " ")
    .trim();
}

function clampMaxCharacters(value) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) {
    return DEFAULT_SETTINGS.maxCharacters;
  }
  return Math.min(Math.max(parsed, 200), 12000);
}

function filterTextBySelectedLanguage(text, settings) {
  if (!settings.ignoreOtherLanguages || settings.languageCode === "auto") {
    return text;
  }

  const matcher = createLanguageMatcher(settings.languageCode);
  if (!matcher) {
    return text;
  }

  const tokens = String(text || "").match(/[\p{L}\p{M}\p{N}]+/gu) || [];
  const kept = tokens.filter((token) => matcher(token));
  return joinLanguageTokens(kept, settings.languageCode).trim();
}

function createLanguageMatcher(languageCode) {
  const scripts = getLanguageScripts(languageCode);
  if (!scripts.length) {
    return null;
  }

  const scriptPatterns = scripts.map((script) => new RegExp(`\\p{Script=${script}}`, "u"));
  const letterPattern = /\p{L}/u;

  return (token) => {
    const chars = Array.from(token);
    const letters = chars.filter((char) => letterPattern.test(char));
    if (!letters.length) {
      return true;
    }

    const matchingLetters = letters.filter((char) => scriptPatterns.some((pattern) => pattern.test(char))).length;
    return matchingLetters / letters.length >= 0.6;
  };
}

function getLanguageScripts(languageCode) {
  const scriptGroups = {
    Arabic: ["ar", "fa", "ur", "ps", "sd"],
    Armenian: ["hy"],
    Bengali: ["bn"],
    Cyrillic: ["ru", "uk", "be", "bg", "mk"],
    Devanagari: ["hi", "mr", "ne", "mai", "kok"],
    Ethiopic: ["am"],
    Georgian: ["ka"],
    Greek: ["el"],
    Gujarati: ["gu"],
    Gurmukhi: ["pa"],
    Han: ["cmn"],
    Hangul: ["ko"],
    Hebrew: ["he"],
    Hiragana: ["ja"],
    Kannada: ["kn"],
    Katakana: ["ja"],
    Lao: ["lo"],
    Latin: ["nl", "en", "fr", "de", "id", "it", "pl", "pt", "ro", "es", "tr", "vi", "af", "sq", "az", "eu", "ca", "ceb", "hr", "cs", "da", "et", "fil", "fi", "gl", "ht", "hu", "is", "jv", "la", "lv", "lt", "lb", "mg", "ms", "nb", "nn", "sk", "sl", "sw", "sv"],
    Malayalam: ["ml"],
    Mongolian: ["mn"],
    Myanmar: ["my"],
    Oriya: ["or"],
    Sinhala: ["si"],
    Tamil: ["ta"],
    Telugu: ["te"],
    Thai: ["th"]
  };

  if (languageCode === "ja") {
    return ["Han", "Hiragana", "Katakana"];
  }

  if (languageCode === "ko") {
    return ["Hangul", "Han"];
  }

  if (languageCode === "sr") {
    return ["Cyrillic", "Latin"];
  }

  if (languageCode === "mn") {
    return ["Cyrillic", "Mongolian"];
  }

  return Object.entries(scriptGroups)
    .filter(([, languages]) => languages.includes(languageCode))
    .map(([script]) => script);
}

function joinLanguageTokens(tokens, languageCode) {
  if (["ja", "ko", "cmn", "th", "lo", "my"].includes(languageCode)) {
    return tokens.join("");
  }

  return tokens.join(" ");
}

function shouldOpenAiStudioForSetup(error) {
  const message = getErrorMessage(error).toLowerCase();
  return message.includes("sign-in")
    || message.includes("sign in")
    || message.includes("controls were not found")
    || message.includes("layout may have changed");
}

async function setBadge(text) {
  await chrome.action.setBadgeBackgroundColor({ color: "#2658d9" });
  await chrome.action.setBadgeText({ text });
}

async function clearBadgeSoon(delayMs = 2500) {
  if (delayMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  await chrome.action.setBadgeText({ text: "" });
}

function getErrorMessage(error) {
  return error?.message || String(error);
}
