"use client";

import {Modal} from "@/components/ui";

const shortcuts = [
  { keys: "Ctrl+K", desc: "Command palette" },
  { keys: "?", desc: "Show this help" },
  { keys: "Esc", desc: "Close modals / panels" },
  { keys: "↑ ↓", desc: "Navigate lists" },
  { keys: "Enter", desc: "Select / confirm" },
];

export default function ShortcutsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Keyboard Shortcuts"
      size="md"
    >
      <div className="space-y-3">
        {shortcuts.map((s) => (
          <div key={s.keys} className="flex items-center justify-between text-sm">
            <span className="text-slate-600 dark:text-slate-300">{s.desc}</span>
            <kbd className="px-2 py-1 bg-slate-100 dark:bg-slate-700 rounded text-xs font-mono text-slate-600 dark:text-slate-300">{s.keys}</kbd>
          </div>
        ))}
      </div>
    </Modal>
  );
}
