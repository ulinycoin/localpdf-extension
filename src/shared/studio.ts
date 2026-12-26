/// <reference types="chrome"/>

/** LocalPDF Studio (v6 web app) lives here and reads ?tool=<id>. */
export const STUDIO_BASE_URL = 'https://localpdf.online/app/studio';

/** Query flag that tells the content script on localpdf.online to inject a staged file. */
export const HANDOFF_PARAM = 'lpHandoff';

export interface StudioTool {
    /** Deep-link id understood by V6 StudioToolRail (?tool=<id>). */
    id: string;
    label: string;
    description: string;
    /** Inner markup of a 24x24 stroke icon. */
    icon: string;
}

export const TOOL_ICONS = {
    compress: '<path d="M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4"/><path d="m9 9-5-5M15 9l5-5M9 15l-5 5M15 15l5 5"/>',
    sign: '<path d="M3 17c3 0 3-6 6-6s3 6 6 6 3-4 6-4"/><path d="M3 21h18"/>',
    text: '<path d="M4 6V4h16v2M12 4v16M8 20h8"/>',
    whiteout: '<path d="m7 21-4-4a2 2 0 0 1 0-3L14 3l7 7-9 11z"/><path d="M14 3 7 10l7 7"/>',
    ocr: '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 9h10M7 12h10M7 15h6"/>',
    studio: '<path d="M14 4h6v6M20 4l-9 9M10 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-4"/>',
    protect: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    watermark: '<path d="M5 21h14M7 21v-4h10v4M8 17l1-5h6l1 5"/><path d="M9 8a3 3 0 1 1 6 0c0 2-3 4-3 4s-3-2-3-4Z"/>',
    annotate: '<path d="m9 11 4 4L7 21H3v-4z"/><path d="m13 7 4-4 4 4-4 4z"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
    privacy: '<path d="M12 3 4 6v6c0 4.5 3.4 7.8 8 9 4.6-1.2 8-4.5 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
} as const;

/** First four tool destinations: shown as quick actions in the panel and as FAB petals. */
export const QUICK_TOOLS: StudioTool[] = [
    { id: 'compress-pdf', label: 'Compress', description: 'Reduce PDF size', icon: TOOL_ICONS.compress },
    { id: 'sign', label: 'Sign', description: 'Draw, type or upload a signature', icon: TOOL_ICONS.sign },
    { id: 'text', label: 'Add text', description: 'Place text or notes on any page', icon: TOOL_ICONS.text },
    { id: 'whiteout', label: 'Whiteout', description: 'Erase sensitive content', icon: TOOL_ICONS.whiteout },
];

/** Secondary destinations shown as a grid in the side panel. */
export const MORE_TOOLS: StudioTool[] = [
    { id: 'ocr-pdf', label: 'OCR', description: 'Make scanned PDFs searchable', icon: TOOL_ICONS.ocr },
    { id: 'protect', label: 'Protect', description: 'Encrypt and restrict permissions', icon: TOOL_ICONS.protect },
    { id: 'watermark', label: 'Watermark', description: 'Stamp text or images', icon: TOOL_ICONS.watermark },
    { id: 'annotate', label: 'Annotate', description: 'Highlight, draw and comment', icon: TOOL_ICONS.annotate },
    { id: 'pdf-info', label: 'PDF info', description: 'Pages, fonts and metadata', icon: TOOL_ICONS.info },
    { id: 'privacy-audit', label: 'Privacy check', description: 'Find contact details and hidden data', icon: TOOL_ICONS.privacy },
];

/** Petal order around the FAB: top, top-right, bottom-right, bottom, bottom-left, top-left. */
export const PETALS: Array<{ tool: StudioTool; dx: number; dy: number }> = [
    { tool: { id: 'compress-pdf', label: 'Compress', description: '', icon: TOOL_ICONS.compress }, dx: 0, dy: -70 },
    { tool: { id: 'sign', label: 'Sign', description: '', icon: TOOL_ICONS.sign }, dx: 61, dy: -35 },
    { tool: { id: 'text', label: 'Add text', description: '', icon: TOOL_ICONS.text }, dx: 61, dy: 35 },
    { tool: { id: 'whiteout', label: 'Whiteout', description: '', icon: TOOL_ICONS.whiteout }, dx: 0, dy: 70 },
    { tool: { id: 'ocr-pdf', label: 'OCR', description: '', icon: TOOL_ICONS.ocr }, dx: -61, dy: 35 },
    { tool: { id: 'studio', label: 'Open Studio', description: '', icon: TOOL_ICONS.studio }, dx: -61, dy: -35 },
];

export function buildStudioUrl(tool?: string | null, withHandoff = false): string {
    const params = new URLSearchParams();
    if (tool) params.set('tool', tool);
    if (withHandoff) params.set(HANDOFF_PARAM, '1');
    const query = params.toString();
    return query ? `${STUDIO_BASE_URL}?${query}` : STUDIO_BASE_URL;
}

export function isPdfUrl(url?: string | null): boolean {
    if (!url) return false;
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

export function fileNameFromUrl(url?: string | null): string {
    try {
        const parsed = new URL(url ?? '');
        const segment = parsed.pathname.split('/').filter(Boolean).pop() || 'document.pdf';
        let name = decodeURIComponent(segment).normalize('NFC');
        if (!name.toLowerCase().endsWith('.pdf')) name += '.pdf';
        return name;
    } catch {
        return 'document.pdf';
    }
}

export function hostFromUrl(url?: string | null): string {
    try {
        const parsed = new URL(url ?? '');
        return parsed.protocol === 'file:' ? 'Local file' : parsed.hostname;
    } catch {
        return '';
    }
}
