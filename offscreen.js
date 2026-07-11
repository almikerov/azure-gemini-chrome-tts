let currentAudio = null;

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "PLAY_AUDIO") {
    if (currentAudio) {
      currentAudio.pause();
      currentAudio = null;
    }
    currentAudio = new Audio(message.url);
    currentAudio.play();
    sendResponse({ ok: true });
  } else if (message.type === "STOP_AUDIO") {
    if (currentAudio) {
      currentAudio.pause();
      currentAudio = null;
    }
    sendResponse({ ok: true });
  } else if (message.type === "TTS_REQUEST") {
    const iframe = document.getElementById("sandbox");
    let responded = false;
    let timeoutId;

    const respond = (data) => {
      if (responded) return;
      responded = true;
      clearTimeout(timeoutId);
      window.removeEventListener("message", handler);
      sendResponse(data);
    };

    const handler = (event) => {
      if (!event.data || event.data.runId !== message.runId) return;

      if (event.data.type === "TTS_SUCCESS") {
        // Decode base64 back to binary
        const binary = atob(event.data.audioBase64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        const blob = new Blob([bytes], { type: 'audio/mpeg' });
        const url = URL.createObjectURL(blob);

        if (currentAudio) {
          currentAudio.pause();
        }
        currentAudio = new Audio(url);
        currentAudio.play();

        respond({ ok: true });
      } else if (event.data.type === "TTS_ERROR") {
        respond({ ok: false, error: event.data.error });
      }
    };
    window.addEventListener("message", handler);

    const timeoutMs = Number.isFinite(message.timeoutMs) ? message.timeoutMs : 30000;

    // Safety net timeout
    timeoutId = setTimeout(() => {
      respond({ ok: false, error: "Azure TTS response timed out" });
    }, timeoutMs);

    const sendToSandbox = () => {
      iframe.contentWindow.postMessage(message, "*");
    };

    const docReady = document.readyState === "complete" || document.readyState === "interactive";
    const iframeLoaded = iframe.contentDocument && iframe.contentDocument.readyState === "complete";

    if (docReady || iframeLoaded) {
      sendToSandbox();
    } else {
      iframe.addEventListener("load", sendToSandbox, { once: true });
    }

    return true;
  }
});
