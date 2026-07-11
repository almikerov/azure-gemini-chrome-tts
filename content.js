// Content script: read word on double-click (if enabled)
document.addEventListener("dblclick", () => {
  const selection = window.getSelection().toString().trim();
  if (selection) {
    chrome.runtime.sendMessage({ type: "DBLCLICK_READ", text: selection });
  }
});
