/// <reference types="chrome"/>

import { saveHandoff } from '../shared/handoff-store';

interface StageRequest {
    action?: string;
    url?: string;
    name?: string;
}

/**
 * Offscreen document: the service worker cannot fetch file:// URLs, but an
 * extension document can (when the user allows file URL access). It reads the
 * PDF, validates it and stages it for the Studio tab in the same IndexedDB.
 */
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    const request = message as StageRequest;
    if (request.action !== 'stageUrl' || !request.url) return;

    void (async () => {
        try {
            const response = await fetch(request.url as string);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
            if (contentType.includes('text/html')) throw new Error('Not a PDF');
            const blob = await response.blob();
            if (blob.size === 0) throw new Error('Empty PDF');
            const head = await blob.slice(0, 1024).text();
            if (!head.includes('%PDF-')) throw new Error('Not a PDF');
            const name = request.name || 'document.pdf';
            await saveHandoff({ blob, name, type: 'application/pdf' });
            sendResponse({ success: true, size: blob.size, name });
        } catch (error) {
            sendResponse({ success: false, error: error instanceof Error ? error.message : String(error) });
        }
    })();
    return true;
});

export {};
