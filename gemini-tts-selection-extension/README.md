# Gemini Selection Reader

Personal Chrome extension that reads selected text through a signed-in Google AI Studio text-to-speech page.

## Install

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked**.
4. Select this folder: `gemini-tts-selection-extension`.
5. Open the extension settings and click **Open AI Studio**.
6. Sign in to Google AI Studio and choose the voice/settings you want there.

## Use

Select text on a page, then either:

- right-click it and choose **Read selected text with Google AI Studio**
- press **Ctrl+Shift+1**

The extension opens or reuses `https://aistudio.google.com/u/1/generate-speech?model=gemini-3.1-flash-tts-preview` in a non-active tab, inserts the selected text, and starts generation from that page. Your Google account and TTS settings stay inside AI Studio.

Use the popup button **Stop** to stop playback.

You can change the shortcut from the extension settings or at `chrome://extensions/shortcuts`.

## Notes

- No Gemini API keys are used or stored.
- No direct Gemini API requests are made.
- The first setup still needs a visible AI Studio tab so you can sign in and configure the voice.
- If Google changes the AI Studio page layout, the extension may need selector updates.

## Language filtering

Enable **Ignore other languages** and choose a specific supported language to read only text written in that language's script. This is useful for mixed Russian and English selections.

The filter is script-based. It cannot reliably separate Latin-script languages such as English, French and German without a separate language model.
