const status = document.querySelector("#status");
const optionsButton = document.querySelector("#optionsButton");
const openStudioButton = document.querySelector("#openStudioButton");
const stopButton = document.querySelector("#stopButton");

init();

async function init() {
  const response = await chrome.runtime.sendMessage({ type: "GET_STATUS" });
  if (response?.ok) {
    status.textContent = response.aiStudioTabOpen
      ? "Ready. AI Studio tab is open."
      : "Ready. AI Studio will open in the background on first use.";
  } else {
    status.textContent = "Could not check AI Studio status.";
  }

  optionsButton.addEventListener("click", () => {
    chrome.runtime.sendMessage({ type: "OPEN_OPTIONS" });
  });

  openStudioButton.addEventListener("click", async () => {
    const response = await chrome.runtime.sendMessage({ type: "OPEN_AI_STUDIO" });
    status.textContent = response?.ok
      ? "AI Studio opened."
      : response?.error || "Could not open AI Studio.";
  });

  stopButton.addEventListener("click", async () => {
    await chrome.runtime.sendMessage({ type: "STOP_PLAYBACK" });
    status.textContent = "Stopped.";
  });
}
