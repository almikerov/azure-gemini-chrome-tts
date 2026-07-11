# Azure/Gemini Selection Reader

Personal Chrome extension that reads selected text with either Azure Neural TTS or Google AI Studio Gemini TTS.

## TTS engines

- **Azure Neural TTS**: runs in the background through the Edge/Azure speech WebSocket and plays audio directly in the extension.
- **Gemini / Google AI Studio TTS**: opens or reuses a signed-in Google AI Studio speech page, inserts the selected text, and starts generation there.

## Install

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked**.
4. Select the repository folder that contains `manifest.json`.
5. Open the extension settings.
6. Choose the TTS engine and voice/settings you want.

For Gemini mode, click **Open AI Studio**, sign in, and configure the voice/settings in AI Studio.

## Use

Select text on a page, then either:

- right-click it and choose **Read Selected Text**
- press **Alt+Space**

In Azure mode, playback starts directly in the background.

In Gemini mode, the extension opens or reuses `https://aistudio.google.com/u/1/generate-speech?model=gemini-3.1-flash-tts-preview` in a non-active tab. Your Google account and Gemini TTS settings stay inside AI Studio.

Use the popup button **Stop** to stop playback.

You can change the shortcut from the extension settings or at `chrome://extensions/shortcuts`.

## Notes

- No Gemini API keys are used or stored.
- No direct Gemini API requests are made.
- Azure mode uses the public Edge/Azure speech endpoint used by Microsoft read-aloud voices.
- Gemini mode still needs a visible AI Studio tab for first setup so you can sign in and configure the voice.
- If Google changes the AI Studio page layout, the extension may need selector updates.

## Language filtering

Enable **Ignore other languages** and choose a specific supported language to read only text written in that language's script. This is useful for mixed Russian and English selections.

The filter is script-based. It cannot reliably separate Latin-script languages such as English, French and German without a separate language model.
