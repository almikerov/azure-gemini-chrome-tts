# TTS Selection Reader

Русская версия: [README.ru.md](README.ru.md)

A Chrome extension that reads the text you select on a page. It ships two engines, and neither one asks you for an API key.

Azure mode sends SSML to the same speech endpoint that Edge uses for Read Aloud, then plays the returned MP3 inside the extension. Nothing shows up on screen.

Gemini mode works completely differently. It opens Google AI Studio's speech page in a background tab, drops your selection into the prompt box, and presses Run for you. The voice, model and generation settings are whatever you already configured in AI Studio, under your own Google account.

## Install

Manifest V3, Chrome 116 or newer. There is no build step, the files load as they are.

1. Clone or download this repository.
2. Open `chrome://extensions`.
3. Turn on Developer mode.
4. Click "Load unpacked" and select the folder that contains `manifest.json`.
5. Open the extension options and pick an engine.

## Use

Select text, then right-click and choose "Read Selected Text", or press Alt+Space. The keyboard shortcut also picks up selections inside inputs and textareas, which the context menu cannot always reach.

The toolbar badge tells you where things are: `...` while the extension is working, `ON` once playback starts, `!` when something failed. The popup has a Stop button that kills both engines.

To rebind the shortcut, use the button in options or go to `chrome://extensions/shortcuts` directly.

## Azure mode

Choose "Azure Neural (Edge TTS)" in options. Six voices are listed: Chinese Xiaoxiao and Yunxi, Russian Svetlana and Dmitry, English Aria and Guy. Rate and pitch both run from -50% to +50% in steps of 5.

Under the hood, the service worker builds the SSML and a `Sec-MS-GEC` token, which is a SHA-256 hash over a five-minute time bucket plus the public client token. It hands that to an offscreen document, which owns a sandboxed iframe, and the iframe is what actually opens the WebSocket to `wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1`. Audio comes back as binary frames, gets stitched into a single MP3 (24 kHz, 48 kbit/s, mono), and the offscreen document plays it through an `Audio` element. One `declarativeNetRequest` rule strips the `Origin` header and sets an Edge `User-Agent` on that WebSocket, because the endpoint turns away requests that look like they came from an extension.

The request timeout scales with the text: 30 seconds plus 60 ms per character, capped at three minutes.

Worth being clear about this: the endpoint is not a documented public API. It is the one Edge itself talks to, so Microsoft can change it or shut it off whenever they like. Azure mode is a personal convenience, not a foundation to build on.

## Gemini mode

Choose "Google AI Studio (Gemini)" in options, click "Open AI Studio", sign in, and set your voice and model on that page. The extension never sees your Google credentials, never calls the Gemini API, and stores no key.

After that one-time setup, reading a selection opens or reuses a background tab at `https://aistudio.google.com/u/1/generate-speech`. A script runs in the page's main world, finds the prompt editor by scoring the candidate elements on the page, replaces its contents with your text, and clicks Run. If your text is already sitting in the editor, it clicks Play instead of generating the same thing twice.

The `/u/1/` part of that URL means the second Google account signed into Chrome. Options only accept a URL whose path is exactly `/u/1/generate-speech` on `aistudio.google.com`, and anything else silently falls back to the default. If AI Studio lives under a different account index for you, change `AI_STUDIO_URL` in [service_worker.js](service_worker.js) and `aiStudioUrl` in [options.js](options.js).

Since this drives the real page, it is tied to that page's structure. When the extension cannot find the controls, or lands on a sign-in screen, it brings the AI Studio tab to the front so you can sort it out by hand.

## Text handling

The character limit defaults to 3500 and can be set anywhere from 200 to 12000. Longer selections are cut at the limit rather than queued. Whitespace is collapsed before anything is sent.

"Ignore other languages" filters your selection by script. Pick a supported language and the extension keeps only the words whose letters are at least 60% in that language's script. That handles a Russian paragraph with English terms scattered through it. It cannot separate English from French or German, because they share the Latin script and telling them apart needs a real language model. If the filter strips everything away, the badge flashes `!` and the original text is read instead.

## Permissions

- `contextMenus` for the "Read Selected Text" item
- `activeTab`, `scripting` and `tabs` to grab the selection from the active tab and to drive the AI Studio page
- `offscreen` to keep audio playing while the service worker sleeps
- `storage` for settings in `chrome.storage.sync` and the AI Studio tab id in `chrome.storage.local`
- `declarativeNetRequest` for the header rewrite on the speech WebSocket, and nothing else

Host access covers `https://aistudio.google.com/*` and `wss://speech.platform.bing.com/*`. No other site is touched.

## Layout

- [service_worker.js](service_worker.js): context menu, shortcut, settings, Azure request building, AI Studio automation, language filter
- [offscreen.js](offscreen.js) and [offscreen.html](offscreen.html): audio playback plus the bridge to the sandbox
- [sandbox.js](sandbox.js) and [sandbox.html](sandbox.html): the WebSocket client that talks to the speech endpoint
- [options.js](options.js) and [options.html](options.html): settings page
- [popup.js](popup.js) and [popup.html](popup.html): status and the Stop button

## Limitations

Azure mode rides an undocumented Microsoft endpoint and can break without notice. Gemini mode depends on the AI Studio DOM, so a Google redesign means updating selectors. The AI Studio URL is pinned to account index 1. Language filtering only distinguishes scripts, not languages within a script. Text past the character limit is dropped rather than read in parts.

## License

MIT, see [LICENSE](LICENSE).
