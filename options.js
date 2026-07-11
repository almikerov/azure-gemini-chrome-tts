const DEFAULT_SETTINGS = {
  engine: "gemini",
  azureVoice: "zh-CN-XiaoxiaoNeural",
  azureRate: 0,
  azurePitch: 0,
  aiStudioUrl: "https://aistudio.google.com/u/1/generate-speech?model=gemini-3.1-flash-tts-preview",
  languageCode: "auto",
  languageName: "Auto-detect",
  ignoreOtherLanguages: false,
  testText: "Hello from Google AI Studio text to speech. This is a short voice test.",
  maxCharacters: 3500
};

const AZURE_VOICES = [
  ["zh-CN-XiaoxiaoNeural", "Chinese - Xiaoxiao (Female)"],
  ["zh-CN-YunxiNeural", "Chinese - Yunxi (Male)"],
  ["ru-RU-SvetlanaNeural", "Russian - Svetlana (Female)"],
  ["ru-RU-DmitryNeural", "Russian - Dmitry (Male)"],
  ["en-US-AriaNeural", "English - Aria (Female)"],
  ["en-US-GuyNeural", "English - Guy (Male)"]
];

const LANGUAGES = [
  ["auto", "Auto-detect"],
  ["ar", "Arabic"],
  ["bn", "Bangla"],
  ["nl", "Dutch"],
  ["en", "English"],
  ["fr", "French"],
  ["de", "German"],
  ["hi", "Hindi"],
  ["id", "Indonesian"],
  ["it", "Italian"],
  ["ja", "Japanese"],
  ["ko", "Korean"],
  ["mr", "Marathi"],
  ["pl", "Polish"],
  ["pt", "Portuguese"],
  ["ro", "Romanian"],
  ["ru", "Russian"],
  ["es", "Spanish"],
  ["ta", "Tamil"],
  ["te", "Telugu"],
  ["th", "Thai"],
  ["tr", "Turkish"],
  ["uk", "Ukrainian"],
  ["vi", "Vietnamese"],
  ["af", "Afrikaans"],
  ["sq", "Albanian"],
  ["am", "Amharic"],
  ["hy", "Armenian"],
  ["az", "Azerbaijani"],
  ["eu", "Basque"],
  ["be", "Belarusian"],
  ["bg", "Bulgarian"],
  ["my", "Burmese"],
  ["ca", "Catalan"],
  ["ceb", "Cebuano"],
  ["cmn", "Chinese, Mandarin"],
  ["hr", "Croatian"],
  ["cs", "Czech"],
  ["da", "Danish"],
  ["et", "Estonian"],
  ["fil", "Filipino"],
  ["fi", "Finnish"],
  ["gl", "Galician"],
  ["ka", "Georgian"],
  ["el", "Greek"],
  ["gu", "Gujarati"],
  ["ht", "Haitian Creole"],
  ["he", "Hebrew"],
  ["hu", "Hungarian"],
  ["is", "Icelandic"],
  ["jv", "Javanese"],
  ["kn", "Kannada"],
  ["kok", "Konkani"],
  ["lo", "Lao"],
  ["la", "Latin"],
  ["lv", "Latvian"],
  ["lt", "Lithuanian"],
  ["lb", "Luxembourgish"],
  ["mk", "Macedonian"],
  ["mai", "Maithili"],
  ["mg", "Malagasy"],
  ["ms", "Malay"],
  ["ml", "Malayalam"],
  ["mn", "Mongolian"],
  ["ne", "Nepali"],
  ["nb", "Norwegian, Bokmal"],
  ["nn", "Norwegian, Nynorsk"],
  ["or", "Odia"],
  ["ps", "Pashto"],
  ["fa", "Persian"],
  ["pa", "Punjabi"],
  ["sr", "Serbian"],
  ["sd", "Sindhi"],
  ["si", "Sinhala"],
  ["sk", "Slovak"],
  ["sl", "Slovenian"],
  ["sw", "Swahili"],
  ["sv", "Swedish"],
  ["ur", "Urdu"]
];

const form = document.querySelector("#settingsForm");
const saveState = document.querySelector("#saveState");
const testButton = document.querySelector("#testButton");
const openStudioButton = document.querySelector("#openStudioButton");
const shortcutButton = document.querySelector("#shortcutButton");
const shortcutCurrent = document.querySelector("#shortcutCurrent");

const fields = {
  engine: document.querySelector("#engine"),
  azureVoice: document.querySelector("#azureVoice"),
  azureRate: document.querySelector("#azureRate"),
  azureRateVal: document.querySelector("#azureRateVal"),
  azurePitch: document.querySelector("#azurePitch"),
  azurePitchVal: document.querySelector("#azurePitchVal"),
  azureOptionsContainer: document.querySelector("#azureOptionsContainer"),
  geminiSection: document.querySelector("#geminiSection"),
  aiStudioUrl: document.querySelector("#aiStudioUrl"),
  language: document.querySelector("#language"),
  ignoreOtherLanguages: document.querySelector("#ignoreOtherLanguages"),
  testText: document.querySelector("#testText"),
  maxCharacters: document.querySelector("#maxCharacters")
};

init();

async function init() {
  populateSelect(fields.language, LANGUAGES, 0, 1);
  populateSelect(fields.azureVoice, AZURE_VOICES, 0, 1);
  
  fields.azureRate.addEventListener("input", () => fields.azureRateVal.textContent = fields.azureRate.value > 0 ? "+" + fields.azureRate.value : fields.azureRate.value);
  fields.azurePitch.addEventListener("input", () => fields.azurePitchVal.textContent = fields.azurePitch.value > 0 ? "+" + fields.azurePitch.value : fields.azurePitch.value);
  
  await loadSettings();
  await loadShortcut();

  fields.engine.addEventListener("change", updateUiState);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    await saveSettings();
  });

  testButton.addEventListener("click", async () => {
    try {
      await saveSettings();
      setState("Testing...", "busy");
      const response = await chrome.runtime.sendMessage({
        type: "TEST_TTS",
        text: fields.testText.value.trim() || DEFAULT_SETTINGS.testText
      });

      if (response?.ok) {
        const msg = fields.engine.value === "azure" ? "Playing" : "Started in AI Studio";
        setState(msg, "saved");
      } else {
        setState(response?.error || "Test failed", "error");
      }
    } catch (error) {
      setState(error?.message || "Test failed", "error");
    }
  });

  openStudioButton.addEventListener("click", async () => {
    try {
      const response = await chrome.runtime.sendMessage({ type: "OPEN_AI_STUDIO" });
      if (response?.ok) {
        setState("AI Studio opened", "saved");
      } else {
        setState(response?.error || "Could not open AI Studio", "error");
      }
    } catch (error) {
      setState(error?.message || "Could not open AI Studio", "error");
    }
  });

  shortcutButton.addEventListener("click", async () => {
    try {
      await chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
    } catch (error) {
      shortcutCurrent.textContent = "Open chrome://extensions/shortcuts";
      console.error(error);
    }
  });

  form.addEventListener("input", () => {
    setState("Unsaved changes", "dirty");
  });
}

async function loadShortcut() {
  const commands = await chrome.commands.getAll();
  const command = commands.find((item) => item.name === "read-selection");
  shortcutCurrent.textContent = command?.shortcut || "Not assigned";
}

function populateSelect(select, items, valueKey, labelKey) {
  for (const item of items) {
    const option = document.createElement("option");
    option.value = item[valueKey];
    option.textContent = item[labelKey];
    select.append(option);
  }
}

async function loadSettings() {
  const stored = await chrome.storage.sync.get(Object.keys(DEFAULT_SETTINGS));
  const settings = { ...DEFAULT_SETTINGS, ...stored };

  fields.engine.value = settings.engine;
  fields.azureVoice.value = settings.azureVoice;
  fields.azureRate.value = settings.azureRate;
  fields.azureRateVal.textContent = settings.azureRate > 0 ? "+" + settings.azureRate : settings.azureRate;
  fields.azurePitch.value = settings.azurePitch;
  fields.azurePitchVal.textContent = settings.azurePitch > 0 ? "+" + settings.azurePitch : settings.azurePitch;
  fields.aiStudioUrl.value = sanitizeAiStudioUrl(settings.aiStudioUrl);
  fields.language.value = settings.languageCode;
  fields.ignoreOtherLanguages.checked = Boolean(settings.ignoreOtherLanguages);
  fields.testText.value = settings.testText;
  fields.maxCharacters.value = settings.maxCharacters;

  updateUiState();
  setState("Saved", "saved");
}

function updateUiState() {
  const isAzure = fields.engine.value === "azure";
  fields.azureOptionsContainer.style.display = isAzure ? "grid" : "none";
  fields.geminiSection.style.display = isAzure ? "none" : "block";
}

async function saveSettings() {
  const languageOption = fields.language.selectedOptions[0];
  const settings = {
    engine: fields.engine.value,
    azureVoice: fields.azureVoice.value,
    azureRate: Number(fields.azureRate.value),
    azurePitch: Number(fields.azurePitch.value),
    aiStudioUrl: sanitizeAiStudioUrl(fields.aiStudioUrl.value),
    languageCode: fields.language.value,
    languageName: languageOption?.textContent || DEFAULT_SETTINGS.languageName,
    ignoreOtherLanguages: fields.ignoreOtherLanguages.checked,
    testText: fields.testText.value.trim() || DEFAULT_SETTINGS.testText,
    maxCharacters: clampMaxCharacters(fields.maxCharacters.value)
  };

  await chrome.storage.sync.set(settings);
  fields.aiStudioUrl.value = settings.aiStudioUrl;
  fields.testText.value = settings.testText;
  fields.maxCharacters.value = settings.maxCharacters;
  setState("Saved", "saved");
}

function sanitizeAiStudioUrl(value) {
  const url = String(value || DEFAULT_SETTINGS.aiStudioUrl).trim();
  try {
    const parsed = new URL(url);
    if (parsed.origin === "https://aistudio.google.com" && parsed.pathname === "/u/1/generate-speech") {
      return url;
    }
  } catch {
    return DEFAULT_SETTINGS.aiStudioUrl;
  }
  if (url.startsWith("https://aistudio.google.com/u/1/generate-speech")) {
    return url;
  }
  return DEFAULT_SETTINGS.aiStudioUrl;
}

function clampMaxCharacters(value) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) {
    return DEFAULT_SETTINGS.maxCharacters;
  }
  return Math.min(Math.max(parsed, 200), 12000);
}

function setState(text, kind) {
  if (!saveState) {
    return;
  }
  saveState.textContent = text;
  saveState.dataset.kind = kind;
}
