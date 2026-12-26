/// <reference types="chrome" />

import { buildStudioUrl, fileNameFromUrl, isPdfUrl } from '../shared/studio';
import { clearHandoff, readHandoff, saveHandoff } from '../shared/handoff-store';

const CHUNK_LIMIT = 1024 * 1024;
const PDF_MAGIC = '%PDF-';
const OFFSCREEN_URL = 'offscreen.html';

interface HandoffResult {
    success: boolean;
    manual?: boolean;
    error?: string;
}

function openStudio(tool: string, withHandoff: boolean): void {
    chrome.tabs.create({ url: buildStudioUrl(tool, withHandoff) });
}

function bytesToBase64(bytes: Uint8Array): string {
    let binary = '';
    const step = 0x8000;
    for (let i = 0; i < bytes.length; i += step) {
        binary += String.fromCharCode(...bytes.subarray(i, i + step));
    }
    return btoa(binary);
}

async function validatePdf(blob: Blob): Promise<void> {
    if (blob.size === 0) throw new Error('Empty PDF');
    const head = await blob.slice(0, 1024).text();
    if (!head.includes(PDF_MAGIC)) throw new Error('Not a PDF');
}

async function stageRemotePdf(url: string): Promise<void> {
    const response = await fetch(url, { credentials: 'include' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.toLowerCase().includes('text/html')) throw new Error('Not a PDF');
    const blob = await response.blob();
    await validatePdf(blob);
    await saveHandoff({ blob, name: fileNameFromUrl(url), type: 'application/pdf' });
}

/*
 * The service worker cannot fetch file:// URLs, but an extension document can
 * when the user allowed file URL access. The offscreen document reads the local
 * PDF and stages it in the same IndexedDB the Studio content script reads.
 */
let offscreenQueue: Promise<unknown> = Promise.resolve();

async function ensureOffscreen(): Promise<void> {
    const contexts = await chrome.runtime.getContexts({
        contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    });
    if (contexts.length > 0) return;
    try {
        await chrome.offscreen.createDocument({
            url: OFFSCREEN_URL,
            reasons: [chrome.offscreen.Reason.BLOBS],
            justification: 'Read a PDF opened locally so it can be handed to LocalPDF Studio',
        });
    } catch (error) {
        // Another creation may have won the race; verify the document exists.
        const after = await chrome.runtime.getContexts({
            contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
        });
        if (after.length === 0) throw error;
    }
}

async function stageLocalPdf(url: string): Promise<void> {
    const name = fileNameFromUrl(url);
    const task = offscreenQueue.then(async () => {
        try {
            await ensureOffscreen();
            const result = await chrome.runtime.sendMessage({
                action: 'stageUrl',
                url,
                name,
            }) as { success?: boolean; error?: string } | undefined;
            if (!result?.success) throw new Error(result?.error ?? 'Could not read local PDF');
        } finally {
            try {
                await chrome.offscreen.closeDocument();
            } catch {
                // Document may already be gone.
            }
        }
    });
    offscreenQueue = task.catch(() => undefined);
    await task;
}

/**
 * Fetch a PDF from the given URL, stage it for the Studio tab, and open Studio.
 * If the PDF cannot be fetched (auth, CORS, CSP, local file) we still open Studio
 * so the user can pick the file there.
 */
async function handoffFromUrl(url: string, tool: string): Promise<HandoffResult> {
    if (!isPdfUrl(url)) {
        openStudio(tool, false);
        return { success: true, manual: true };
    }
    if (url.startsWith('file:')) {
        try {
            await stageLocalPdf(url);
            openStudio(tool, true);
            return { success: true };
        } catch {
            return { success: false, manual: false, error: 'LOCAL_FILE_ACCESS' };
        }
    }
    try {
        await stageRemotePdf(url);
        openStudio(tool, true);
        return { success: true };
    } catch (error) {
        openStudio(tool, false);
        return { success: true, manual: true, error: (error as Error).message };
    }
}

async function handoffFromActiveTab(sender: chrome.runtime.MessageSender, tool: string): Promise<HandoffResult> {
    let url = sender.tab?.url;
    if (!url) {
        const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
        url = tab?.url;
    }
    if (url && isPdfUrl(url)) {
        return handoffFromUrl(url, tool);
    }
    openStudio(tool, false);
    return { success: true, manual: true };
}

chrome.runtime.onInstalled.addListener(() => {
    chrome.contextMenus.removeAll(() => {
        chrome.contextMenus.create({
            id: 'open-in-localpdf',
            title: 'Open in LocalPDF',
            contexts: ['link'],
            targetUrlPatterns: ['*://*/*.pdf*'],
        });
    });
});

chrome.contextMenus.onClicked.addListener((info) => {
    if (info.menuItemId === 'open-in-localpdf' && info.linkUrl) {
        void handoffFromUrl(info.linkUrl, '');
    }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const request = message as { action?: string; tool?: string; offset?: number; length?: number };
    const respond = (result: unknown) => sendResponse(result);

    switch (request.action) {
        case 'studioHandoff': {
            void handoffFromActiveTab(sender, typeof request.tool === 'string' ? request.tool : '')
                .then(respond)
                .catch((error) => respond({ success: false, error: (error as Error).message }));
            return true;
        }
        case 'openStudio': {
            openStudio(typeof request.tool === 'string' ? request.tool : '', false);
            respond({ success: true });
            return;
        }
        case 'handoffInfo': {
            void readHandoff()
                .then((staged) => {
                    if (!staged) {
                        respond({ success: false });
                        return;
                    }
                    respond({ success: true, size: staged.blob.size, name: staged.name, type: staged.type });
                })
                .catch((error) => respond({ success: false, error: (error as Error).message }));
            return true;
        }
        case 'handoffRead': {
            const offset = Math.max(0, Math.floor(Number(request.offset) || 0));
            const length = Math.min(CHUNK_LIMIT, Math.max(0, Math.floor(Number(request.length) || 0)));
            void readHandoff()
                .then(async (staged) => {
                    if (!staged) {
                        respond({ success: false, error: 'No staged file' });
                        return;
                    }
                    const bytes = new Uint8Array(await staged.blob.slice(offset, offset + length).arrayBuffer());
                    respond({ success: true, base64: bytesToBase64(bytes), size: staged.blob.size });
                })
                .catch((error) => respond({ success: false, error: (error as Error).message }));
            return true;
        }
        case 'handoffClear': {
            void clearHandoff()
                .then(() => respond({ success: true }))
                .catch((error) => respond({ success: false, error: (error as Error).message }));
            return true;
        }
        default:
            return;
    }
});
