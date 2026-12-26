# Privacy Policy for LocalPDF Companion

**Last Updated: December 25, 2026**

LocalPDF Companion ("the Extension") is committed to protecting your privacy. This Privacy Policy explains how we handle your information.

## 1. No Data Collection
**The Extension does not collect, store, or transmit any personal data.**
- We do not track your browsing history.
- We do not collect information about the files you process.
- We do not use cookies or any tracking technologies.

## 2. Local Processing
All PDF processing (viewing, signing, OCR, etc.) initiated via the Extension happens **entirely on your local machine** within your browser's sandbox.

If you choose to use the LocalPDF Studio integration, the Extension stages the selected PDF temporarily in the browser and passes it to `localpdf.online/app/studio` within your browser. The staged copy is cleared after the handoff. Processing on `localpdf.online` is designed to be privacy-first and happens locally in your browser.

## 3. Permissions Explained
- `activeTab`: Used to detect the PDF in the current tab and to open the side panel.
- `storage`: Used to remember the position of the draggable LocalPDF button.
- `sidePanel`: Used to show the LocalPDF side panel.
- `contextMenus`: Used to provide the "Open in LocalPDF" shortcut when right-clicking a PDF link.
- `offscreen`: Used to read a locally opened PDF when it is handed to LocalPDF Studio. The offscreen document is closed right after the read.
- `host_permissions` (`https://*/*.pdf*`, `http://*/*.pdf*`, `https://localpdf.online/*`, `file:///*`): Used to detect PDF files across websites and to attach a PDF to LocalPDF Studio. Local files are only read when the user explicitly enabled "Allow access to file URLs" for the Extension and clicked a LocalPDF tool.

## 4. Third-Party Services
The Extension does not share any information with third-party services.

## 5. Contact
If you have any questions about this Privacy Policy, please contact us at [hello@localpdf.online](mailto:hello@localpdf.online).
