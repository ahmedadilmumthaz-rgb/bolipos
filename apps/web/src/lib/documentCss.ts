export const DOCUMENT_CSS = `
:root{--primary:#4F46E5;--text:#0F172A;--muted:#64748B;--border:#E2E8F0;--bg:#F8FAFC}
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:system-ui,-apple-system,sans-serif;background:var(--bg);color:var(--text);padding:40px}
.doc{max-width:1100px;margin:auto;background:#fff;border-radius:16px;padding:50px;box-shadow:0 1px 3px rgba(0,0,0,.08);position:relative}
.header{display:flex;justify-content:space-between;gap:40px;border-bottom:1px solid var(--border);padding-bottom:24px}
.logo-area{display:flex;align-items:center;gap:12px}.logo-img{max-height:48px;max-width:160px;object-fit:contain}.logo-text{font-size:24px;font-weight:800;color:var(--primary)}
.company p{color:var(--muted);line-height:1.6;font-size:13px}
.doc-title{text-align:right}.doc-title h1{font-size:36px;font-weight:800;margin-bottom:12px}
.doc-meta{display:grid;grid-template-columns:auto auto;gap:8px 32px;font-size:13px}
.doc-meta span:first-child{color:var(--muted)}
.section{padding:20px 0;border-bottom:1px solid var(--border)}
.section-title{font-size:11px;text-transform:uppercase;letter-spacing:1px;color:var(--primary);margin-bottom:14px;font-weight:700}
.customer h3{font-size:16px;margin-bottom:6px}.customer p{color:var(--muted);line-height:1.6;font-size:13px}
table{width:100%;border-collapse:collapse}thead th{text-align:left;padding:10px 12px;font-size:11px;font-weight:600;color:var(--muted);text-transform:uppercase;background:#F8FAFC;border-bottom:2px solid var(--border)}
td{padding:10px 12px;border-bottom:1px solid var(--border);font-size:13px}
.summary{display:grid;grid-template-columns:1fr 1fr 1fr;gap:20px;margin-top:24px}
.summary-center{display:flex;justify-content:center;margin-top:24px}
.card{border:1px solid var(--border);border-radius:12px;padding:16px 20px}.card h4{font-size:11px;color:var(--muted);margin-bottom:12px;font-weight:600;text-transform:uppercase}
.line{display:flex;justify-content:space-between;margin-bottom:8px;font-size:13px}.line span:first-child{color:var(--muted)}
.total-card{text-align:center;background:linear-gradient(135deg,#EEF2FF,#E0E7FF)}.total-card h5{font-size:11px;color:var(--muted);font-weight:500;margin-bottom:8px}
.grand-total{font-size:36px;font-weight:800;color:var(--primary)}.amount-words{font-size:11px;color:var(--muted);font-style:italic;margin-top:6px}
.note-section p{color:var(--muted);font-size:13px;line-height:1.6;white-space:pre-line}
.footer{padding-top:16px;text-align:center;border-top:1px solid var(--border);margin-top:16px}
.footer p{color:var(--muted);font-size:12px}
.badge{display:inline-block;padding:2px 10px;border-radius:4px;font-size:10px;font-weight:600}
@media(max-width:900px){.header,.summary{flex-direction:column;grid-template-columns:1fr}.doc-title{text-align:left}}
@media print{@page{size:A4 portrait;margin:6mm}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}body{background:white;padding:0;font-size:8px}.doc{box-shadow:none;border-radius:0;max-width:100%;padding:12px}.header{padding-bottom:10px;gap:16px}.logo-img{max-height:24px}.logo-text{font-size:14px}.company p{font-size:8px;line-height:1.3}.doc-title h1{font-size:18px;margin-bottom:6px}.doc-meta{font-size:9px;gap:4px 16px}.section{padding:6px 0}.section-title{font-size:8px;margin-bottom:4px}.customer h3{font-size:10px}.customer p{font-size:8px}th{padding:4px 6px;font-size:8px}td{padding:3px 6px;font-size:8px}.summary{margin-top:6px;gap:8px}.card{padding:6px 10px;border-radius:6px}.card h4{font-size:8px;margin-bottom:4px}.line{font-size:8px;margin-bottom:2px}.grand-total{font-size:18px}.amount-words{font-size:8px}.note-section p{font-size:8px}.footer{padding-top:6px;margin-top:6px}.footer p{font-size:7px}}
`;
