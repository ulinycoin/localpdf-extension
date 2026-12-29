# LocalPDF Companion - v3.0.1

Compress, sign, edit and OCR PDFs in Chrome — no uploads. Private PDF tools that run in your browser. Files are processed in your browser and never uploaded by the extension.

## Features

- **Side panel**: see the PDF in the current tab and jump to a tool in one click.
- **Popup launcher**: open the side panel or LocalPDF Studio from the toolbar.
- **PDF page button**: the LocalPDF button on a PDF page opens a flower of tool shortcuts (Compress, Sign, Add text, Whiteout, OCR, Open Studio).
- **Studio handoff**: tools open `localpdf.online/app/studio` in a new tab and attach the current PDF automatically.
- **Privacy-first**: the extension does not send files to a server; the handoff only moves the file inside your browser.
- **Lightweight**: minimal performance impact.

## Installation

### For Developers

1. Clone this repository:
   ```bash
   git clone https://github.com/ulinycoin/localpdf-extension.git
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Build the extension:
   ```bash
   npm run build
   ```
4. Load in Chrome:
   - Go to `chrome://extensions/`
   - Enable "Developer mode"
   - Click "Load unpacked" and select the `dist` folder.
   - **IMPORTANT**: If you want to use the extension with local files, click "Details" and enable **"Allow access to file URLs"**.

Local PDFs (`file://`) are handed to Studio through a short-lived offscreen document (Chrome cannot fetch `file://` from the service worker). If file URL access is off, the extension tells you instead of opening an empty Studio tab.

## Development

- `npm run dev`: Start development server (for popup UI)
- `npm run build`: Build the extension for production
- `npm run package`: Build and zip the extension for the Chrome Web Store

## License

MIT
