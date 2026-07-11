window.addEventListener('message', (event) => {
  if (event.data.type === 'TTS_REQUEST') {
    const { wsUrl, msg1, msg2, runId } = event.data;
    
    let ws;
    try {
      ws = new WebSocket(wsUrl);
    } catch (e) {
      event.source.postMessage({ type: 'TTS_ERROR', runId, error: e.message }, "*");
      return;
    }
    
    const audioChunks = [];
    const chunkReads = [];
    let gotTurnEnd = false;
    let completed = false;
    
    ws.onopen = () => {
      ws.send(msg1);
      ws.send(msg2);
    };

    ws.onmessage = (wsEvent) => {
      if (wsEvent.data instanceof Blob) {
        const read = wsEvent.data.arrayBuffer().then((buffer) => {
          if (buffer.byteLength < 2) return;
          const view = new DataView(buffer);
          const headerLength = view.getUint16(0);
          if (2 + headerLength >= buffer.byteLength) return;
          const audioData = new Uint8Array(buffer, 2 + headerLength);
          if (audioData.byteLength > 0) {
            audioChunks.push(audioData);
          }
        });
        chunkReads.push(read);
      } else if (typeof wsEvent.data === 'string') {
        if (wsEvent.data.includes("Path:turn.end")) {
          gotTurnEnd = true;
          ws.close();
          finishWithAudio();
        }
      }
    };

    ws.onclose = () => {
      if (!gotTurnEnd && !completed) {
        if (audioChunks.length > 0 || chunkReads.length > 0) {
          finishWithAudio();
        } else {
          event.source.postMessage({ type: 'TTS_ERROR', runId, error: "WebSocket closed before audio received" }, "*");
        }
      }
    };

    ws.onerror = () => {
      if (!completed) {
        event.source.postMessage({ type: 'TTS_ERROR', runId, error: "WebSocket error connecting to Azure TTS" }, "*");
      }
    };

    async function finishWithAudio() {
      if (completed) return;
      completed = true;
      try {
        await Promise.all(chunkReads);
      } catch (error) {
        event.source.postMessage({ type: 'TTS_ERROR', runId, error: error?.message || "Could not read Azure TTS audio" }, "*");
        return;
      }

      if (audioChunks.length === 0) {
        event.source.postMessage({ type: 'TTS_ERROR', runId, error: "Azure TTS returned no audio" }, "*");
        return;
      }

      // Combine all chunks into one Uint8Array, then encode as base64
      const totalLength = audioChunks.reduce((acc, c) => acc + c.byteLength, 0);
      const combined = new Uint8Array(totalLength);
      let offset = 0;
      for (const chunk of audioChunks) {
        combined.set(chunk, offset);
        offset += chunk.byteLength;
      }
      // Convert to base64 for reliable postMessage transfer
      let binary = '';
      for (let i = 0; i < combined.length; i++) {
        binary += String.fromCharCode(combined[i]);
      }
      const base64 = btoa(binary);
      event.source.postMessage({ type: 'TTS_SUCCESS', runId, audioBase64: base64 }, "*");
    }
  }
});
