/// <reference types="chrome"/>

import '../ui/base.css';
import '../ui/popup.css';
import { fileNameFromUrl, hostFromUrl, isPdfUrl } from '../shared/studio';

interface StudioHandoffResponse {
    success: boolean;
    manual?: boolean;
    error?: string;
}

function $(id: string): HTMLElement {
    return document.getElementById(id) as HTMLElement;
}

function setError(message: string): void {
    const hint = $('hint');
    hint.classList.add('is-error');
    hint.innerHTML = `<span>${message}</span>`;
}

function renderDocCard(url: string | undefined): void {
    const card = $('doc-card');
    if (isPdfUrl(url)) {
        const name = fileNameFromUrl(url);
        const host = hostFromUrl(url);
        card.innerHTML = `
            <div class="doc">
                <div class="doc-badge" aria-hidden="true">PDF</div>
                <div class="doc-info">
                    <div class="doc-name" title="${name}">${escapeHtml(name)}</div>
                    <div class="doc-meta">${escapeHtml(host)} · PDF</div>
                </div>
                <span class="badge">On device</span>
            </div>`;
    } else {
        card.innerHTML = `
            <div class="doc doc-empty">
                <div class="doc-info">
                    <div class="doc-title">No PDF in this tab</div>
                    <div class="doc-meta">Open a PDF, or pick a file in the side panel.</div>
                </div>
            </div>`;
    }
}

function escapeHtml(value: string): string {
    return value.replace(/[&<>"']/g, (char) => {
        switch (char) {
            case '&': return '&amp;';
            case '<': return '&lt;';
            case '>': return '&gt;';
            case '"': return '&quot;';
            default: return '&#39;';
        }
    });
}

document.addEventListener('DOMContentLoaded', async () => {
    $('version').textContent = `v${chrome.runtime.getManifest().version}`;

    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    renderDocCard(tab?.url);

    $('open-panel').addEventListener('click', async () => {
        try {
            if (!tab?.windowId && tab?.windowId !== 0) {
                throw new Error('No active window');
            }
            await chrome.sidePanel.open({ windowId: tab.windowId });
            window.close();
        } catch (error) {
            setError('Could not open the side panel. Try opening it from Chrome’s side panel menu.');
        }
    });

    $('open-studio').addEventListener('click', async () => {
        const button = $('open-studio') as HTMLButtonElement;
        button.disabled = true;
        try {
            const response = await new Promise<StudioHandoffResponse>((resolve) => {
                chrome.runtime.sendMessage({ action: 'studioHandoff', tool: '' }, (result) => {
                    void chrome.runtime.lastError;
                    resolve(result as StudioHandoffResponse);
                });
            });
            if (response?.success) {
                window.close();
            } else if (response?.error === 'LOCAL_FILE_ACCESS') {
                setError('Local file: enable “Allow access to file URLs” in the extension details.');
            } else {
                setError('Could not open LocalPDF Studio. Please try again.');
            }
        } catch {
            setError('Could not open LocalPDF Studio. Please try again.');
        } finally {
            button.disabled = false;
        }
    });
});
