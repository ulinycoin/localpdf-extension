/// <reference types="chrome" />

interface StudioHandoffResponse {
    success: boolean;
    manual?: boolean;
    error?: string;
}

interface StagedInfo {
    success: boolean;
    size?: number;
    name?: string;
    type?: string;
}

function sendMessage<T = unknown>(message: unknown): Promise<T | undefined> {
    return new Promise((resolve) => {
        try {
            chrome.runtime.sendMessage(message, (result) => {
                void chrome.runtime.lastError;
                resolve(result as T | undefined);
            });
        } catch {
            resolve(undefined);
        }
    });
}

/* ------------------------------------------------------------------ */
/* LocalPDF Studio (localpdf.online): inject a file staged by background */
/* ------------------------------------------------------------------ */

const HANDOFF_PARAM = 'lpHandoff';

const isStudioHost = (): boolean => {
    const host = window.location.hostname;
    return host === 'localpdf.online' || host.endsWith('.localpdf.online') ||
        host === 'localhost' || host === '127.0.0.1';
};

function base64ToBytes(base64: string): Uint8Array {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

function stripHandoffParam(): void {
    const url = new URL(window.location.href);
    url.searchParams.delete(HANDOFF_PARAM);
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
}

function findUploadInput(): HTMLInputElement | null {
    const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="file"]'));
    if (inputs.length === 0) return null;
    const acceptsPdf = inputs.find((input) => (input.accept || '').toLowerCase().includes('pdf'));
    return acceptsPdf ?? inputs[0];
}

function waitForUploadInput(timeoutMs = 30000): Promise<HTMLInputElement | null> {
    return new Promise((resolve) => {
        const existing = findUploadInput();
        if (existing) {
            resolve(existing);
            return;
        }
        let settled = false;
        let timer: number | undefined;
        const finish = (value: HTMLInputElement | null): void => {
            if (settled) return;
            settled = true;
            observer.disconnect();
            if (timer !== undefined) window.clearTimeout(timer);
            resolve(value);
        };
        const observer = new MutationObserver(() => {
            const input = findUploadInput();
            if (input) finish(input);
        });
        observer.observe(document.documentElement, { childList: true, subtree: true });
        timer = window.setTimeout(() => finish(null), timeoutMs);
    });
}

async function injectStagedFile(): Promise<void> {
    const params = new URLSearchParams(window.location.search);
    if (params.get(HANDOFF_PARAM) !== '1') return;

    const info = await sendMessage<StagedInfo>({ action: 'handoffInfo' });
    if (!info?.success || !info.size || info.size <= 0) {
        stripHandoffParam();
        return;
    }

    const chunkSize = 1024 * 1024;
    const parts: Uint8Array[] = [];
    let offset = 0;
    while (offset < info.size) {
        const length = Math.min(chunkSize, info.size - offset);
        const chunk = await sendMessage<{ success: boolean; base64?: string; error?: string }>({
            action: 'handoffRead',
            offset,
            length,
        });
        if (!chunk?.success || !chunk.base64) {
            throw new Error(chunk?.error ?? 'Could not read staged file');
        }
        parts.push(base64ToBytes(chunk.base64));
        offset += length;
    }

    const file = new File(parts as unknown as BlobPart[], info.name || 'document.pdf', {
        type: info.type || 'application/pdf',
    });
    const input = await waitForUploadInput();
    if (!input) throw new Error('Upload input not found');

    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(file);
    input.files = dataTransfer.files;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));

    await sendMessage({ action: 'handoffClear' });
    stripHandoffParam();
}

if (isStudioHost()) {
    void injectStagedFile().catch((error) => {
        console.warn('LocalPDF: Studio handoff failed', error);
    });
}

/* ------------------------------------------------------------------ */
/* PDF pages: FAB "flower" with tool petals                            */
/* ------------------------------------------------------------------ */

/*
 * The content script is bundled as a standalone classic script, so it cannot
 * import the shared module. Keep these values in sync with src/shared/studio.ts.
 */
interface PetalDef {
    toolId: string;
    label: string;
    icon: string;
    dx: number;
    dy: number;
}

const PETALS: PetalDef[] = [
    {
        toolId: 'compress-pdf', label: 'Compress', dx: 0, dy: -70,
        // Lucide Shrink, matching the Compress tool in Studio (LinearIcon 'compress').
        icon: '<path d="m15 15 6 6m-6-6v4.8m0-4.8h4.8"/><path d="M9 19.8V15m0 0H4.2M9 15l-6 6"/><path d="M15 4.2V9m0 0h4.8M15 9l6-6"/><path d="M9 4.2V9m0 0H4.2M9 9 3 3"/>',
    },
    {
        toolId: 'sign', label: 'Sign', dx: 61, dy: -35,
        // Lucide FileSignature, matching the Sign tool in Studio (LinearIcon 'signature').
        icon: '<path d="M14.364 13.634a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506l4.013-4.009a1 1 0 0 0-3.004-3.004z"/><path d="M14.487 7.858A1 1 0 0 1 14 7V2"/><path d="M20 19.645V20a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l2.516 2.516"/><path d="M8 18h1"/>',
    },
    {
        toolId: 'text', label: 'Add text', dx: 61, dy: 35,
        // Lucide Type, matching the Text tool in Studio (LinearIcon 'text').
        icon: '<path d="M12 4v16"/><path d="M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2"/><path d="M9 20h6"/>',
    },
    {
        toolId: 'whiteout', label: 'Whiteout', dx: 0, dy: 70,
        // Lucide Eraser, matching the Whiteout tool in Studio (LinearIcon 'eraser').
        icon: '<path d="M21 21H8a2 2 0 0 1-1.42-.587l-3.994-3.999a2 2 0 0 1 0-2.828l10-10a2 2 0 0 1 2.829 0l5.999 6a2 2 0 0 1 0 2.828L12.834 21"/><path d="m5.082 11.09 8.828 8.828"/>',
    },
    {
        toolId: 'ocr-pdf', label: 'OCR', dx: -61, dy: 35,
        // Lucide ScanText, matching the OCR tool in Studio (LinearIcon 'ocr').
        icon: '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 8h8"/><path d="M7 12h10"/><path d="M7 16h6"/>',
    },
    {
        toolId: '', label: 'Open Studio', dx: -61, dy: -35,
        icon: '<path d="M14 4h6v6M20 4l-9 9M10 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-4"/>',
    },
];

function isPdfUrl(url: string): boolean {
    try {
        const parsed = new URL(url);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:' && parsed.protocol !== 'file:') {
            return false;
        }
        return parsed.pathname.toLowerCase().endsWith('.pdf');
    } catch {
        return false;
    }
}

const ORB_SVG = `
<svg width="80" height="80" viewBox="0 0 128 128">
  <defs>
    <radialGradient id="lp-lens" cx="38%" cy="32%" r="78%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.22"/>
      <stop offset="42%" stop-color="#B5ECFF" stop-opacity="0.12"/>
      <stop offset="70%" stop-color="#2C6BFF" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="#050915" stop-opacity="0.40"/>
    </radialGradient>
    <radialGradient id="lp-rim" cx="40%" cy="35%" r="85%">
      <stop offset="70%" stop-color="#FFFFFF" stop-opacity="0"/>
      <stop offset="82%" stop-color="#FFFFFF" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="#7AD6FF" stop-opacity="0.22"/>
    </radialGradient>
    <radialGradient id="lp-innerDepth" cx="50%" cy="55%" r="80%">
      <stop offset="60%" stop-color="#000000" stop-opacity="0"/>
      <stop offset="100%" stop-color="#000000" stop-opacity="0.28"/>
    </radialGradient>
    <radialGradient id="lp-glow" cx="38%" cy="30%" r="85%">
      <stop offset="0%" stop-color="#7FE3FF" stop-opacity="0.55"/>
      <stop offset="55%" stop-color="#3D7BFF" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#000000" stop-opacity="0"/>
    </radialGradient>
    <filter id="lp-shadow" x="-50%" y="-50%" width="200%" height="200%">
      <feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#000000" flood-opacity="0.55"/>
      <feDropShadow dx="0" dy="2" stdDeviation="4" flood-color="#6FDFFF" flood-opacity="0.20"/>
    </filter>
    <filter id="lp-noise" x="-20%" y="-20%" width="140%" height="140%">
      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch"/>
      <feColorMatrix type="matrix" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 0.06 0"/>
    </filter>
    <clipPath id="lp-clip">
      <circle cx="64" cy="64" r="54"/>
    </clipPath>
  </defs>
  <circle cx="64" cy="64" r="60" fill="url(#lp-glow)" opacity="0.9"/>
  <g filter="url(#lp-shadow)">
    <circle cx="64" cy="64" r="54" fill="url(#lp-lens)"/>
    <circle cx="64" cy="64" r="54" fill="url(#lp-rim)"/>
    <circle cx="64" cy="64" r="54" fill="url(#lp-innerDepth)"/>
  </g>
  <ellipse cx="46" cy="42" rx="18" ry="14" fill="#FFFFFF" opacity="0.18"/>
  <ellipse cx="40" cy="36" rx="8" ry="6" fill="#FFFFFF" opacity="0.18"/>
  <g clip-path="url(#lp-clip)" opacity="0.65">
    <rect x="0" y="0" width="128" height="128" filter="url(#lp-noise)"/>
  </g>
  <g text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, Roboto, Arial">
    <text x="64" y="62" font-size="17" font-weight="700" fill="#FFFFFF" opacity="0.96">LocalPDF</text>
    <text x="64" y="77" font-size="11" font-weight="700" letter-spacing="1" fill="#7CCBFF" opacity="0.95">STUDIO</text>
  </g>
</svg>`;

const FAB_CSS = `
:host {
    all: initial;
    position: fixed;
    top: 0;
    left: 0;
    width: 0;
    height: 0;
    z-index: 2147483646;
    pointer-events: none;
}
.lp-fab {
    position: fixed;
    right: 30px;
    bottom: 30px;
    width: 80px;
    height: 80px;
    border-radius: 50%;
    cursor: grab;
    outline: none;
    -webkit-user-select: none;
    user-select: none;
    touch-action: none;
    pointer-events: auto;
    transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1);
}
.lp-fab svg {
    display: block;
    width: 100%;
    height: 100%;
    animation: lp-pulse 3.2s ease-in-out infinite;
    transition: transform 0.25s ease;
    pointer-events: none;
}
.lp-fab:hover svg {
    animation-play-state: paused;
    transform: scale(1.06);
}
.lp-fab:focus-visible {
    box-shadow: 0 0 0 3px rgba(124, 203, 255, 0.75);
}
.lp-fab.is-dragging {
    cursor: grabbing;
}
@keyframes lp-pulse {
    0%, 100% { transform: scale(1); }
    50% { transform: scale(1.045); }
}
.lp-flower {
    position: fixed;
    left: 0;
    top: 0;
    width: 0;
    height: 0;
    pointer-events: none;
}
.lp-petal {
    position: absolute;
    left: 0;
    top: 0;
    width: 44px;
    height: 44px;
    margin: -22px 0 0 -22px;
    padding: 0;
    border-radius: 50%;
    border: 1px solid rgba(255, 255, 255, 0.5);
    background:
        radial-gradient(circle at 34% 26%, rgba(255, 255, 255, 0.62) 0%, rgba(181, 236, 255, 0.28) 22%, rgba(44, 107, 255, 0.12) 46%, rgba(8, 14, 28, 0.55) 78%, rgba(5, 9, 21, 0.88) 100%),
        radial-gradient(circle at 50% 55%, rgba(44, 107, 255, 0.22) 0%, rgba(5, 9, 21, 0.82) 82%);
    -webkit-backdrop-filter: blur(8px);
    backdrop-filter: blur(8px);
    color: #fff;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow:
        0 10px 22px rgba(0, 0, 0, 0.38),
        0 0 14px rgba(61, 123, 255, 0.25),
        inset 0 2px 5px rgba(255, 255, 255, 0.34),
        inset 0 -6px 12px rgba(0, 0, 0, 0.34),
        inset 0 0 0 1px rgba(122, 214, 255, 0.22);
    cursor: pointer;
    opacity: 0;
    pointer-events: none;
    transform: translate(var(--dx, 0px), var(--dy, 0px)) scale(0.35);
    transition: transform 0.42s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.18s ease, background 0.18s ease, border-color 0.18s ease, box-shadow 0.2s ease;
    transition-delay: 0ms;
}
.lp-flower.open .lp-petal {
    opacity: 1;
    pointer-events: auto;
    transform: translate(var(--dx, 0px), var(--dy, 0px)) scale(1);
    transition-delay: var(--delay, 0ms);
}
.lp-flower.open .lp-petal:hover,
.lp-flower.open .lp-petal:focus-visible {
    border-color: rgba(181, 236, 255, 0.95);
    background:
        radial-gradient(circle at 34% 26%, rgba(255, 255, 255, 0.85) 0%, rgba(181, 236, 255, 0.5) 24%, rgba(61, 123, 255, 0.45) 52%, rgba(14, 28, 60, 0.88) 100%),
        radial-gradient(circle at 50% 55%, rgba(61, 123, 255, 0.4) 0%, rgba(8, 14, 28, 0.9) 85%);
    box-shadow:
        0 0 0 3px rgba(124, 203, 255, 0.34),
        0 0 24px rgba(61, 123, 255, 0.7),
        0 10px 26px rgba(0, 0, 0, 0.4),
        inset 0 2px 6px rgba(255, 255, 255, 0.5),
        inset 0 -6px 12px rgba(0, 0, 0, 0.3),
        inset 0 0 16px rgba(124, 203, 255, 0.4);
    transform: translate(var(--dx, 0px), var(--dy, 0px)) scale(1.08);
    transition-delay: 0ms;
}
.lp-petal:focus-visible {
    outline: 2px solid #fff;
    outline-offset: 2px;
}
.lp-petal:disabled {
    opacity: 0.45;
    cursor: default;
}
.lp-petal svg {
    display: block;
    width: 18px;
    height: 18px;
    pointer-events: none;
    filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.35));
    transition: transform 0.2s ease;
}
.lp-petal:hover svg,
.lp-petal:focus-visible svg {
    transform: scale(1.14);
}
.lp-label {
    position: absolute;
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
    white-space: nowrap;
    padding: 4px 8px;
    border-radius: 6px;
    background: #16181f;
    color: #fff;
    font: 600 11px/1.2 system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif;
    letter-spacing: 0.01em;
    box-shadow: 0 6px 16px rgba(0, 0, 0, 0.3);
    transition: opacity 0.12s ease;
}
.lp-petal:hover .lp-label,
.lp-petal:focus-visible .lp-label {
    opacity: 1;
    visibility: visible;
}
.lp-label[data-side="right"] {
    left: calc(100% + 9px);
    top: 50%;
    transform: translateY(-50%);
}
.lp-label[data-side="left"] {
    right: calc(100% + 9px);
    top: 50%;
    transform: translateY(-50%);
}
.lp-label[data-side="above"] {
    left: 50%;
    bottom: calc(100% + 9px);
    transform: translateX(-50%);
}
.lp-label[data-side="below"] {
    left: 50%;
    top: calc(100% + 9px);
    transform: translateX(-50%);
}
.lp-toast {
    position: fixed;
    right: 24px;
    bottom: 120px;
    max-width: 280px;
    padding: 9px 12px;
    border-radius: 10px;
    background: rgba(22, 24, 31, 0.94);
    color: #fff;
    font: 500 12px/1.35 system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif;
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.32);
    z-index: 2147483647;
}
.lp-toast[hidden] {
    display: none;
}
`;

const ORB_SIZE = 80;
const EDGE = 10;
const PETAL_HALF = 22;
const FLOWER_EXTENT_X = 61 + PETAL_HALF;
const FLOWER_EXTENT_Y = 70 + PETAL_HALF;
const LABEL_GAP = 9;
const LABEL_MARGIN = 6;

function clamp(value: number, min: number, max: number): number {
    return Math.min(Math.max(value, min), Math.max(min, max));
}

function parsePx(value: unknown, fallback: number): number {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string') {
        const parsed = parseFloat(value);
        if (Number.isFinite(parsed)) return parsed;
    }
    return fallback;
}

interface Box {
    left: number;
    top: number;
    right: number;
    bottom: number;
}

function overlaps(a: Box, b: Box): boolean {
    return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function mountFab(): void {
    if (document.getElementById('localpdf-overlay-root')) return;

    const container = document.createElement('div');
    container.id = 'localpdf-overlay-root';
    const shadow = container.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = FAB_CSS;

    const flower = document.createElement('div');
    flower.className = 'lp-flower';
    flower.id = 'lp-flower';
    flower.setAttribute('aria-hidden', 'true');
    flower.innerHTML = PETALS.map(({ toolId, label, icon, dx, dy }, index) => `
        <button class="lp-petal" type="button" tabindex="-1" data-tool="${toolId}"
            aria-label="${label}" style="--dx:${dx}px;--dy:${dy}px;--delay:${index * 35}ms">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon}</svg>
            <span class="lp-label" data-side="right" aria-hidden="true">${label}</span>
        </button>`).join('');

    const orb = document.createElement('div');
    orb.className = 'lp-fab';
    orb.setAttribute('role', 'button');
    orb.setAttribute('tabindex', '0');
    orb.setAttribute('aria-label', 'LocalPDF tools');
    orb.setAttribute('aria-expanded', 'false');
    orb.setAttribute('aria-controls', 'lp-flower');
    orb.innerHTML = ORB_SVG;

    const toast = document.createElement('div');
    toast.className = 'lp-toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    toast.hidden = true;

    shadow.append(style, flower, orb, toast);
    document.documentElement.appendChild(container);

    const petals = Array.from(shadow.querySelectorAll<HTMLButtonElement>('.lp-petal'));

    let pos = { right: 30, bottom: 30 };
    let isOpen = false;
    let isBusy = false;
    let activePointer: number | null = null;
    let dragMoved = false;
    let startX = 0;
    let startY = 0;
    let startRight = 0;
    let startBottom = 0;
    let toastTimer: number | undefined;

    const applyPosition = (): void => {
        const maxRight = Math.max(EDGE, window.innerWidth - ORB_SIZE - EDGE);
        const maxBottom = Math.max(EDGE, window.innerHeight - ORB_SIZE - EDGE);
        pos.right = clamp(pos.right, EDGE, maxRight);
        pos.bottom = clamp(pos.bottom, EDGE, maxBottom);
        orb.style.right = `${Math.round(pos.right)}px`;
        orb.style.bottom = `${Math.round(pos.bottom)}px`;
    };

    const orbCenter = (): { x: number; y: number } => ({
        x: window.innerWidth - pos.right - ORB_SIZE / 2,
        y: window.innerHeight - pos.bottom - ORB_SIZE / 2,
    });

    const positionLabels = (cx: number, cy: number, width: number, height: number): void => {
        const orbBox: Box = {
            left: cx - ORB_SIZE / 2 - 4,
            top: cy - ORB_SIZE / 2 - 4,
            right: cx + ORB_SIZE / 2 + 4,
            bottom: cy + ORB_SIZE / 2 + 4,
        };
        const petalBoxes: Box[] = PETALS.map(({ dx, dy }) => ({
            left: cx + dx - PETAL_HALF,
            top: cy + dy - PETAL_HALF,
            right: cx + dx + PETAL_HALF,
            bottom: cy + dy + PETAL_HALF,
        }));

        petals.forEach((petal, index) => {
            const label = petal.querySelector<HTMLElement>('.lp-label');
            if (!label) return;
            const { dx, dy } = PETALS[index];
            const petalX = cx + dx;
            const petalY = cy + dy;
            const w = label.offsetWidth;
            const h = label.offsetHeight;
            const boxes: Record<string, Box> = {
                right: {
                    left: petalX + PETAL_HALF + LABEL_GAP,
                    top: petalY - h / 2,
                    right: petalX + PETAL_HALF + LABEL_GAP + w,
                    bottom: petalY + h / 2,
                },
                left: {
                    left: petalX - PETAL_HALF - LABEL_GAP - w,
                    top: petalY - h / 2,
                    right: petalX - PETAL_HALF - LABEL_GAP,
                    bottom: petalY + h / 2,
                },
                above: {
                    left: petalX - w / 2,
                    top: petalY - PETAL_HALF - LABEL_GAP - h,
                    right: petalX + w / 2,
                    bottom: petalY - PETAL_HALF - LABEL_GAP,
                },
                below: {
                    left: petalX - w / 2,
                    top: petalY + PETAL_HALF + LABEL_GAP,
                    right: petalX + w / 2,
                    bottom: petalY + PETAL_HALF + LABEL_GAP + h,
                },
            };
            const preferred = dx >= 0 ? 'right' : 'left';
            const opposite = preferred === 'right' ? 'left' : 'right';
            const vertical = dy < 0 ? 'above' : dy > 0 ? 'below' : 'above';
            const order = [preferred, vertical, opposite, vertical === 'above' ? 'below' : 'above'];
            const seen = new Set<string>();
            let chosen = preferred;
            for (const side of order) {
                if (seen.has(side)) continue;
                seen.add(side);
                const box = boxes[side];
                const inside = box.left >= LABEL_MARGIN && box.top >= LABEL_MARGIN &&
                    box.right <= width - LABEL_MARGIN && box.bottom <= height - LABEL_MARGIN;
                if (!inside) continue;
                if (overlaps(box, orbBox)) continue;
                let hitsPetal = false;
                petalBoxes.forEach((petalBox, petalIndex) => {
                    if (petalIndex === index) return;
                    const padded: Box = {
                        left: petalBox.left - 2,
                        top: petalBox.top - 2,
                        right: petalBox.right + 2,
                        bottom: petalBox.bottom + 2,
                    };
                    if (overlaps(box, padded)) hitsPetal = true;
                });
                if (hitsPetal) continue;
                chosen = side;
                break;
            }
            label.dataset.side = chosen;
        });
    };

    const layoutFlower = (): void => {
        const width = window.innerWidth;
        const height = window.innerHeight;
        const base = orbCenter();
        const minX = LABEL_MARGIN + FLOWER_EXTENT_X;
        const maxX = width - LABEL_MARGIN - FLOWER_EXTENT_X;
        const minY = LABEL_MARGIN + FLOWER_EXTENT_Y;
        const maxY = height - LABEL_MARGIN - FLOWER_EXTENT_Y;
        const cx = maxX < minX ? width / 2 : clamp(base.x, minX, maxX);
        const cy = maxY < minY ? height / 2 : clamp(base.y, minY, maxY);
        orb.style.transform = `translate(${cx - base.x}px, ${cy - base.y}px)`;
        flower.style.left = `${cx}px`;
        flower.style.top = `${cy}px`;
        positionLabels(cx, cy, width, height);
    };

    const showToast = (message: string): void => {
        toast.textContent = message;
        toast.hidden = false;
        if (toastTimer !== undefined) window.clearTimeout(toastTimer);
        toastTimer = window.setTimeout(() => {
            toast.hidden = true;
            toastTimer = undefined;
        }, 3500);
    };

    const onResize = (): void => {
        if (isOpen) layoutFlower();
    };

    const onDocPointerDown = (event: PointerEvent): void => {
        if (!isOpen) return;
        if (event.composedPath().includes(container)) return;
        closeFlower();
    };

    const onDocKeyDown = (event: KeyboardEvent): void => {
        if (!isOpen || event.key !== 'Escape') return;
        closeFlower();
        orb.focus();
    };

    const openFlower = (): void => {
        isOpen = true;
        flower.setAttribute('aria-hidden', 'false');
        orb.setAttribute('aria-expanded', 'true');
        petals.forEach((petal) => {
            petal.tabIndex = 0;
        });
        layoutFlower();
        flower.classList.add('open');
        document.addEventListener('pointerdown', onDocPointerDown, true);
        document.addEventListener('keydown', onDocKeyDown, true);
        window.addEventListener('resize', onResize);
    };

    const closeFlower = (): void => {
        if (!isOpen) return;
        isOpen = false;
        flower.classList.remove('open');
        flower.setAttribute('aria-hidden', 'true');
        orb.setAttribute('aria-expanded', 'false');
        orb.style.transform = '';
        petals.forEach((petal) => {
            petal.tabIndex = -1;
        });
        document.removeEventListener('pointerdown', onDocPointerDown, true);
        document.removeEventListener('keydown', onDocKeyDown, true);
        window.removeEventListener('resize', onResize);
        const active = shadow.activeElement;
        if (active && flower.contains(active)) orb.focus();
    };

    const toggleFlower = (): void => {
        if (isOpen) closeFlower();
        else openFlower();
    };

    const useTool = async (tool: string): Promise<void> => {
        if (isBusy) return;
        isBusy = true;
        petals.forEach((petal) => {
            petal.disabled = true;
        });
        let response: StudioHandoffResponse | undefined;
        try {
            response = await sendMessage<StudioHandoffResponse>({ action: 'studioHandoff', tool });
        } finally {
            isBusy = false;
            petals.forEach((petal) => {
                petal.disabled = false;
            });
            closeFlower();
        }
        if (!response?.success) {
            showToast(response?.error === 'LOCAL_FILE_ACCESS'
                ? 'Allow file URL access in extension details, then try again.'
                : 'Could not open LocalPDF Studio. Please try again.');
        } else if (response.manual) {
            showToast('Couldn’t attach this file — pick it in Studio.');
        }
    };

    petals.forEach((petal) => {
        petal.addEventListener('click', (event) => {
            event.stopPropagation();
            void useTool(petal.dataset.tool ?? '');
        });
    });

    orb.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            event.stopPropagation();
            toggleFlower();
        }
    });

    const endPointer = (event: PointerEvent): void => {
        if (event.pointerId !== activePointer) return;
        activePointer = null;
        orb.classList.remove('is-dragging');
        if (dragMoved) {
            try {
                void chrome.storage.local.set({
                    fabPosition: { right: `${Math.round(pos.right)}px`, bottom: `${Math.round(pos.bottom)}px` },
                });
            } catch {
                /* storage is optional */
            }
        } else if (event.type === 'pointerup') {
            toggleFlower();
        }
    };

    orb.addEventListener('pointerdown', (event) => {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        if (activePointer !== null) return;
        activePointer = event.pointerId;
        dragMoved = false;
        startX = event.clientX;
        startY = event.clientY;
        startRight = pos.right;
        startBottom = pos.bottom;
        try {
            orb.setPointerCapture(event.pointerId);
        } catch {
            /* pointer capture is best-effort */
        }
        orb.classList.add('is-dragging');
        event.preventDefault();
    });

    orb.addEventListener('pointermove', (event) => {
        if (event.pointerId !== activePointer) return;
        const dx = event.clientX - startX;
        const dy = event.clientY - startY;
        if (!dragMoved && Math.hypot(dx, dy) > 5) {
            dragMoved = true;
            if (isOpen) closeFlower();
        }
        if (!dragMoved) return;
        pos.right = startRight - dx;
        pos.bottom = startBottom - dy;
        applyPosition();
    });

    orb.addEventListener('pointerup', endPointer);
    orb.addEventListener('pointercancel', endPointer);

    applyPosition();
    try {
        chrome.storage.local.get(['fabPosition'], (result) => {
            if (chrome.runtime.lastError) return;
            const saved = result?.fabPosition as { right?: unknown; bottom?: unknown } | undefined;
            if (saved) {
                pos.right = parsePx(saved.right, pos.right);
                pos.bottom = parsePx(saved.bottom, pos.bottom);
            }
            applyPosition();
        });
    } catch {
        /* storage is optional */
    }
}

if (document.contentType === 'application/pdf' || (!isStudioHost() && isPdfUrl(window.location.href))) {
    mountFab();
}
