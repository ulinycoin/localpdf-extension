/// <reference types="chrome"/>

import '../ui/base.css';
import '../ui/sidepanel.css';
import { buildStudioUrl, fileNameFromUrl, hostFromUrl, isPdfUrl, MORE_TOOLS, QUICK_TOOLS } from '../shared/studio';
import { saveHandoff } from '../shared/handoff-store';

interface StudioHandoffResponse {
    success: boolean;
    manual?: boolean;
    error?: string;
}

function $(id: string): HTMLElement {
    return document.getElementById(id) as HTMLElement;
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

function toolIcon(icon: string): string {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon}</svg>`;
}

function send<T>(message: unknown): Promise<T | undefined> {
    return new Promise((resolve) => {
        chrome.runtime.sendMessage(message, (result) => {
            void chrome.runtime.lastError;
            resolve(result as T | undefined);
        });
    });
}

let currentTab: chrome.tabs.Tab | undefined;
let busy = false;
let toastTimer: number | undefined;

function showToast(message: string): void {
    const toast = $('toast');
    toast.textContent = message;
    toast.hidden = false;
    if (toastTimer !== undefined) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
        toast.hidden = true;
        toastTimer = undefined;
    }, 3500);
}

function setToolsDisabled(disabled: boolean): void {
    document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((button) => {
        button.disabled = disabled;
    });
}

function renderDocCard(tab: chrome.tabs.Tab | undefined): void {
    const card = $('doc-card');
    if (tab && isPdfUrl(tab.url)) {
        const name = fileNameFromUrl(tab.url);
        const host = hostFromUrl(tab.url);
        card.innerHTML = `
            <div class="doc">
                <div class="doc-badge" aria-hidden="true">PDF</div>
                <div class="doc-info">
                    <div class="doc-name" title="${escapeHtml(name)}">${escapeHtml(name)}</div>
                    <div class="doc-meta">${escapeHtml(host)} · PDF</div>
                </div>
                <span class="badge">On device</span>
            </div>
            <button class="text-btn" type="button" data-action="pick-file">Choose a different PDF…</button>`;
    } else {
        card.innerHTML = `
            <div class="doc doc-empty">
                <div class="doc-info">
                    <div class="doc-title">No PDF in this tab</div>
                    <div class="doc-meta">Open a PDF, or pick a file below.</div>
                </div>
            </div>`;
    }
}

function renderPanelBody(tab: chrome.tabs.Tab | undefined): void {
    const body = $('panel-body');
    if (!tab || !isPdfUrl(tab.url)) {
        body.innerHTML = `
            <div class="empty-actions">
                <button class="btn btn-primary" type="button" data-action="pick-file">Choose a PDF</button>
                <button class="btn" type="button" data-action="open-studio">Open Studio</button>
            </div>`;
        return;
    }

    const quickRows = QUICK_TOOLS.map((tool) => `
        <button class="tool-row" type="button" data-tool="${tool.id}">
            <span class="tool-ico">${toolIcon(tool.icon)}</span>
            <span class="tool-text">
                <span class="tool-name">${tool.label}</span>
                <span class="tool-desc">${tool.description}</span>
            </span>
            <svg class="chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
                stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m9 6 6 6-6 6" />
            </svg>
        </button>`).join('');

    const moreTiles = MORE_TOOLS.map((tool) => `
        <button class="tool-tile" type="button" data-tool="${tool.id}" title="${tool.description}">
            <span class="tool-ico">${toolIcon(tool.icon)}</span>
            <span class="tool-name">${tool.label}</span>
        </button>`).join('');

    body.innerHTML = `
        <section>
            <div class="section-head">
                <span class="section-label">Quick tools</span>
                <span class="section-note">opens in Studio</span>
            </div>
            <div class="tool-list">${quickRows}</div>
        </section>
        <section>
            <div class="section-head">
                <span class="section-label">More in Studio</span>
            </div>
            <div class="tool-grid">${moreTiles}</div>
        </section>`;
}

async function refresh(): Promise<void> {
    try {
        const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
        currentTab = tab;
    } catch {
        currentTab = undefined;
    }
    renderDocCard(currentTab);
    renderPanelBody(currentTab);
}

async function handoffActivePdf(tool: string): Promise<void> {
    if (busy) return;
    busy = true;
    setToolsDisabled(true);
    try {
        const response = await send<StudioHandoffResponse>({ action: 'studioHandoff', tool });
        if (!response?.success) {
            showToast(response?.error === 'LOCAL_FILE_ACCESS'
                ? 'Allow file URL access in chrome://extensions to send local files.'
                : 'Could not open LocalPDF Studio. Please try again.');
        } else if (response.manual) {
            showToast('Couldn’t attach this file — pick it in Studio.');
        }
    } finally {
        busy = false;
        setToolsDisabled(false);
    }
}

async function handoffFromFilePicker(): Promise<void> {
    const picker = $('file-picker') as HTMLInputElement;
    picker.value = '';
    picker.click();
}

async function handlePickedFile(): Promise<void> {
    const picker = $('file-picker') as HTMLInputElement;
    const file = picker.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
        showToast('Please choose a PDF file.');
        picker.value = '';
        return;
    }
    try {
        await saveHandoff({ blob: file, name: file.name, type: 'application/pdf' });
        await chrome.tabs.create({ url: buildStudioUrl('', true) });
    } catch {
        showToast('Could not open LocalPDF Studio. Please try again.');
    } finally {
        picker.value = '';
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    const version = `v${chrome.runtime.getManifest().version}`;
    $('version').textContent = version;
    $('version-foot').textContent = version;

    await refresh();

    document.addEventListener('click', (event) => {
        const target = event.target as Element | null;
        if (!target) return;
        const toolButton = target.closest<HTMLButtonElement>('[data-tool]');
        if (toolButton?.dataset.tool) {
            void handoffActivePdf(toolButton.dataset.tool);
            return;
        }
        const actionEl = target.closest<HTMLElement>('[data-action]');
        if (!actionEl) return;
        const action = actionEl.dataset.action;
        if (action === 'pick-file') {
            void handoffFromFilePicker();
        } else if (action === 'open-studio') {
            void (async () => {
                const response = await send<StudioHandoffResponse>({ action: 'openStudio', tool: '' });
                if (!response?.success) showToast('Could not open LocalPDF Studio. Please try again.');
            })();
        }
    });

    $('file-picker').addEventListener('change', () => {
        void handlePickedFile();
    });

    chrome.tabs.onActivated.addListener(() => {
        void refresh();
    });
    chrome.tabs.onUpdated.addListener((_tabId, changeInfo) => {
        if (changeInfo.url || changeInfo.status === 'complete') void refresh();
    });
    chrome.windows.onFocusChanged.addListener((windowId) => {
        if (windowId !== chrome.windows.WINDOW_ID_NONE) void refresh();
    });
});
