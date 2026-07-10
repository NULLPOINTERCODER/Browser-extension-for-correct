# FixMyEnglish 🖊️

A Chrome extension that helps non-native English speakers **fix grammar and spelling** before sending messages on **WhatsApp Web** and **Gmail**.

Type your message → click the floating **"Fix English"** button → your text is corrected in-place by AI.

---

## Architecture

```
┌──────────────────────┐      message       ┌──────────────────────┐
│  Content Script      │ ──────────────────▶ │  Background Worker   │
│  (WhatsApp / Gmail)  │                     │  (background.js)     │
│                      │ ◀────────────────── │                      │
│  Shows "Fix English" │     corrected text  │  Proxies fetch()     │
│  button, replaces    │                     │  to backend           │
│  text on success     │                     └──────────┬───────────┘
└──────────────────────┘                                │ POST /correct
                                                        ▼
                                             ┌──────────────────────┐
                                             │  Backend Server      │
                                             │  (Node.js + Express) │
                                             │  localhost:3000       │
                                             │                      │
                                             │  Calls Groq AI API   │
                                             │  (API key stays here) │
                                             └──────────────────────┘
```

---

## Setup

### Prerequisites

- **Node.js ≥ 18** — [download](https://nodejs.org/)
- **Google Chrome** (or any Chromium browser)
- **Groq API key** — [get one free](https://console.groq.com/)

### 1. Start the backend

```bash
cd backend

# Install dependencies
npm install

# Add your Groq API key
# Open .env and set:   GROQ_API_KEY=gsk_your_key_here
# (if you haven't already)

# Start the server
node server.js
```

You should see:

```
🚀  FixMyEnglish backend running → http://localhost:3000
```

### 2. Load the Chrome extension

1. Open Chrome and navigate to `chrome://extensions`
2. Enable **Developer mode** (toggle in the top-right)
3. Click **"Load unpacked"**
4. Select the `extension/` folder from this project
5. The extension is now active ✅

### 3. Use it

1. Open [WhatsApp Web](https://web.whatsapp.com) or [Gmail](https://mail.google.com)
2. Start typing a message
3. A small **"Fix English"** button appears near the text input
4. Click it → your text is corrected in-place!

---

## How it works

| Step | What happens |
|------|-------------|
| 1 | Content script detects the message input (contenteditable div) |
| 2 | A floating button is injected near the input |
| 3 | On click, text is sent to the background service worker |
| 4 | Service worker forwards it to `localhost:3000/correct` |
| 5 | Backend sends text to Groq AI (LLaMA 3.3 70B) with a grammar-fix prompt |
| 6 | Corrected text flows back and replaces the original |

### Key behaviors

- **Button visibility** — only appears when the input has focus or contains text
- **Loading state** — shows "Fixing…" with a spinner while waiting
- **Error handling** — shows a brief red "Failed" flash without touching your text
- **Debounce** — multiple rapid clicks won't fire overlapping requests
- **Multi-compose** — Gmail supports multiple compose windows, each gets its own button

---

## Project structure

```
fixmyenglish/
├── backend/
│   ├── server.js          Express server, POST /correct endpoint
│   ├── package.json       Dependencies (express, cors, dotenv)
│   ├── .env               Your Groq API key (gitignored)
│   └── .env.example       Template for .env
│
├── extension/
│   ├── manifest.json      Manifest V3 config
│   ├── background.js      Service worker — relays fetch to backend
│   ├── utils.js           Shared helpers (getText, setText, button mgmt)
│   ├── content-whatsapp.js  WhatsApp Web content script
│   ├── content-gmail.js     Gmail content script
│   └── styles.css         Floating button styling
│
├── .gitignore
└── README.md
```

---

## Configuration

| Variable | File | Default | Description |
|----------|------|---------|-------------|
| `GROQ_API_KEY` | `backend/.env` | — | Your Groq API key (required) |
| `PORT` | `backend/.env` | `3000` | Port for the backend server |

To change the AI model, edit `MODEL` in `backend/server.js`.

---

## Troubleshooting

| Problem | Solution |
|---------|----------|
| Button doesn't appear | Refresh the page; check the extension is enabled in `chrome://extensions` |
| "Cannot reach backend" error | Make sure `node server.js` is running on port 3000 |
| "Backend error (502)" | Check your Groq API key in `.env`; check the server console for details |
| Text not replaced on WhatsApp | WhatsApp frequently updates its DOM; open an issue if selectors break |

---

## Sharing via GitHub (Without Web Store) 🚀

If you want other people to use this extension without publishing it to the Chrome Web Store, you can host the backend on the cloud and share the pre-packaged extension ZIP on GitHub:

1.  **Deploy the backend**: Host the `backend` folder on a cloud provider like [Render](https://render.com) (see Render's guide for deploying Node.js apps). Add your `GROQ_API_KEY` in Render's environment variables.
2.  **Get your production URL**: Render will give you a public URL (e.g., `https://your-app-name.onrender.com`).
3.  **Update the extension configs**:
    *   In [`extension/manifest.json`](file:///c:/Users/visha/Downloads/fixmyenglish/extension/manifest.json), add your Render URL to `host_permissions`:
        ```json
        "host_permissions": [
          "https://your-app-name.onrender.com/*"
        ]
        ```
    *   In [`extension/background.js`](file:///c:/Users/visha/Downloads/fixmyenglish/extension/background.js), update the `BACKEND_URLS` array to use your Render URL:
        ```javascript
        const BACKEND_URLS = [
          'https://your-app-name.onrender.com/correct'
        ];
        ```
4.  **Package the extension**:
    *   **Option A (Manual Local Build)**: Run the packaging command in the root folder to generate `extension.zip`:
        ```bash
        npm run package
        ```
        Then, commit and push `extension.zip` to your repository so users can download it directly.
    *   **Option B (Automated GitHub Actions)**: Push your changes to the `main` branch or push a version tag (e.g., `git tag v1.0.0 && git push origin v1.0.0`). The included GitHub Actions workflow will automatically bundle the extension and attach `extension.zip` directly to the GitHub release or save it as a workflow artifact.
5.  **How others install it**:
    1.  Download **only** the extension file `extension.zip` from the GitHub Releases page (or download it directly from your repository's raw link: `https://github.com/<your-username>/<your-repo-name>/raw/main/extension.zip`).
    2.  Extract the `extension.zip` file on your computer.
    3.  Open Chrome and navigate to `chrome://extensions`.
    4.  Enable **Developer mode** (toggle in the top-right).
    5.  Click **"Load unpacked"** and select the extracted folder.
    6.  It will work immediately on your browser! ✅

---

## License

MIT

