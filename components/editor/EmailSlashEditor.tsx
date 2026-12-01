'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  List as ListIcon,
  ListOrdered,
  Image as ImageIcon,
  Quote,
  Minus,
  Square,
  MousePointerClick,
  Sparkles,
  ChevronDown,
  Undo2,
  Redo2,
  Heading1,
  Heading2,
  Heading3,
  Type,
  Code2,
} from 'lucide-react';
import { AVAILABLE_MERGE_FIELDS } from '@/lib/messaging/merge-fields';

export interface SlashCommand {
  id: string;
  badge: React.ReactNode;
  label: string;
  insertSnippet: string;
}

const SLASH_COMMANDS: SlashCommand[] = [
  {
    id: 'text',
    badge: <span className="font-serif font-bold text-slate-700 text-sm">¶</span>,
    label: 'Text',
    insertSnippet: '',
  },
  {
    id: 'h1',
    badge: (
      <span className="font-sans font-bold text-slate-700 text-xs tracking-tight flex items-baseline">
        H<span className="text-[10px]">1</span>
      </span>
    ),
    label: 'Heading 1',
    insertSnippet: '# Heading 1\n\n',
  },
  {
    id: 'h2',
    badge: (
      <span className="font-sans font-bold text-slate-700 text-xs tracking-tight flex items-baseline">
        H<span className="text-[10px]">2</span>
      </span>
    ),
    label: 'Heading 2',
    insertSnippet: '## Heading 2\n\n',
  },
  {
    id: 'h3',
    badge: (
      <span className="font-sans font-bold text-slate-700 text-xs tracking-tight flex items-baseline">
        H<span className="text-[10px]">3</span>
      </span>
    ),
    label: 'Heading 3',
    insertSnippet: '### Heading 3\n\n',
  },
  {
    id: 'bulleted',
    badge: <ListIcon className="w-3.5 h-3.5 text-slate-700" />,
    label: 'Bulleted list',
    insertSnippet: '• Item 1\n• Item 2\n• Item 3\n\n',
  },
  {
    id: 'numbered',
    badge: <ListOrdered className="w-3.5 h-3.5 text-slate-700" />,
    label: 'Numbered list',
    insertSnippet: '1. Step 1\n2. Step 2\n3. Step 3\n\n',
  },
  {
    id: 'image',
    badge: <ImageIcon className="w-3.5 h-3.5 text-slate-700" />,
    label: 'Image',
    insertSnippet: '[image: https://images.unsplash.com/photo-1579546929518-9e396f3cc809 | Email Header]\n\n',
  },
  {
    id: 'quote',
    badge: <Quote className="w-3.5 h-3.5 text-slate-700" />,
    label: 'Quote',
    insertSnippet: '> "The key to email success is delivering genuine value with consistency."\n\n',
  },
  {
    id: 'divider',
    badge: <Minus className="w-3.5 h-3.5 text-slate-700 stroke-[2.5]" />,
    label: 'Divider',
    insertSnippet: '---\n\n',
  },
  {
    id: 'box',
    badge: <Square className="w-3.5 h-3.5 text-slate-700 rounded-[2px]" />,
    label: 'Box',
    insertSnippet: '[box: Key Takeaway | Consistent daily actions compound into massive long-term results.]\n\n',
  },
  {
    id: 'button',
    badge: <MousePointerClick className="w-3.5 h-3.5 text-slate-700" />,
    label: 'Button',
    insertSnippet: '[button: Read Full Strategy → | https://emailkit.online]\n\n',
  },
];

interface EmailSlashEditorProps {
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  placeholder?: string;
  className?: string;
  showToolbar?: boolean;
}

export function EmailSlashEditor({
  value,
  onChange,
  rows = 16,
  placeholder = 'Type your email message here... Type / for formatting commands',
  className = '',
  showToolbar = true,
}: EmailSlashEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const activeItemRef = useRef<HTMLButtonElement>(null);
  const varMenuRef = useRef<HTMLDivElement>(null);

  // Slash Menu State
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [slashIndex, setSlashIndex] = useState(-1);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number }>({ top: 40, left: 16 });

  // Personalize Dropdown State
  const [isVarOpen, setIsVarOpen] = useState(false);

  // Undo/Redo History Stack
  const historyRef = useRef<string[]>([value]);
  const historyIndexRef = useRef<number>(0);

  const pushHistory = useCallback((newVal: string) => {
    const history = historyRef.current.slice(0, historyIndexRef.current + 1);
    history.push(newVal);
    if (history.length > 50) history.shift();
    historyRef.current = history;
    historyIndexRef.current = history.length - 1;
  }, []);

  const handleUndo = () => {
    if (historyIndexRef.current > 0) {
      historyIndexRef.current -= 1;
      const prevVal = historyRef.current[historyIndexRef.current];
      onChange(prevVal);
    }
  };

  const handleRedo = () => {
    if (historyIndexRef.current < historyRef.current.length - 1) {
      historyIndexRef.current += 1;
      const nextVal = historyRef.current[historyIndexRef.current];
      onChange(nextVal);
    }
  };

  // Filter commands by search query
  const filteredCommands = SLASH_COMMANDS.filter((cmd) =>
    cmd.label.toLowerCase().includes(query.toLowerCase()) ||
    cmd.id.toLowerCase().includes(query.toLowerCase())
  );

  // Wrap or insert text helper
  const wrapOrInsert = (prefix: string, suffix: string = '', defaultText: string = '') => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selectedText = value.substring(start, end);
    const contentToWrap = selectedText || defaultText;

    const replacement = prefix + contentToWrap + suffix;
    const newText = value.substring(0, start) + replacement + value.substring(end);

    onChange(newText);
    pushHistory(newText);

    // Reposition cursor
    setTimeout(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        if (selectedText) {
          textareaRef.current.setSelectionRange(start + prefix.length, end + prefix.length);
        } else {
          textareaRef.current.setSelectionRange(
            start + prefix.length,
            start + prefix.length + defaultText.length
          );
        }
      }
    }, 10);
  };

  // Insert merge field placeholder
  const insertVariable = (variableKey: string) => {
    const textarea = textareaRef.current;
    const start = textarea?.selectionStart ?? value.length;
    const end = textarea?.selectionEnd ?? value.length;

    const newText = value.substring(0, start) + variableKey + value.substring(end);
    onChange(newText);
    pushHistory(newText);
    setIsVarOpen(false);

    setTimeout(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        const nextPos = start + variableKey.length;
        textareaRef.current.setSelectionRange(nextPos, nextPos);
      }
    }, 10);
  };

  // Recalculate menu position based on caret position
  const calculateCaretPosition = (caretIndex: number) => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const textBeforeCaret = textarea.value.substring(0, caretIndex);
    const lines = textBeforeCaret.split('\n');
    const lineIndex = lines.length - 1;
    const currentLineText = lines[lineIndex];

    const lineHeight = 24;
    const charWidth = 8.2;

    const top = Math.min(
      lineIndex * lineHeight + (showToolbar ? 84 : 36) - textarea.scrollTop,
      textarea.clientHeight + (showToolbar ? 40 : 0) - 80
    );
    const maxLeft = Math.max(textarea.clientWidth - 240, 8);
    const left = Math.min(
      Math.max(currentLineText.length * charWidth + 14, 8),
      maxLeft
    );

    setMenuPosition({
      top: Math.max(top, showToolbar ? 80 : 28),
      left: Math.max(left, 8),
    });
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    const selStart = e.target.selectionStart;
    onChange(val);
    pushHistory(val);

    // Look for slash trigger: start of line or preceded by whitespace
    const textUpToCursor = val.substring(0, selStart);
    const lastSlash = textUpToCursor.lastIndexOf('/');

    if (lastSlash !== -1) {
      const charBeforeSlash = lastSlash > 0 ? textUpToCursor[lastSlash - 1] : '\n';
      const isStartOfLineOrWord = charBeforeSlash === '\n' || charBeforeSlash === ' ' || lastSlash === 0;
      const textAfterSlash = textUpToCursor.substring(lastSlash + 1);

      if (isStartOfLineOrWord && !textAfterSlash.includes(' ') && !textAfterSlash.includes('\n')) {
        setSlashIndex(lastSlash);
        setQuery(textAfterSlash);
        setIsOpen(true);
        setSelectedIndex(0);
        calculateCaretPosition(lastSlash);
        return;
      }
    }

    setIsOpen(false);
  };

  const executeCommand = (cmd: SlashCommand) => {
    if (!textareaRef.current || slashIndex === -1) return;

    const textarea = textareaRef.current;
    const textBeforeSlash = value.substring(0, slashIndex);
    const cursorCurrent = textarea.selectionStart;
    const textAfterCursor = value.substring(cursorCurrent);

    const newText = textBeforeSlash + cmd.insertSnippet + textAfterCursor;
    onChange(newText);
    pushHistory(newText);
    setIsOpen(false);

    const newCursorPos = textBeforeSlash.length + cmd.insertSnippet.length;
    setTimeout(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(newCursorPos, newCursorPos);
      }
    }, 10);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Keyboard shortcuts for rich formatting
    if (e.metaKey || e.ctrlKey) {
      if (e.key === 'b' || e.key === 'B') {
        e.preventDefault();
        wrapOrInsert('**', '**', 'bold text');
        return;
      }
      if (e.key === 'i' || e.key === 'I') {
        e.preventDefault();
        wrapOrInsert('*', '*', 'italic text');
        return;
      }
      if (e.key === 'u' || e.key === 'U') {
        e.preventDefault();
        wrapOrInsert('<u>', '</u>', 'underlined text');
        return;
      }
      if (e.key === 'z' || e.key === 'Z') {
        if (e.shiftKey) {
          e.preventDefault();
          handleRedo();
        } else {
          e.preventDefault();
          handleUndo();
        }
        return;
      }
    }

    if (!isOpen || filteredCommands.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % filteredCommands.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + filteredCommands.length) % filteredCommands.length);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      executeCommand(filteredCommands[selectedIndex]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
    }
  };

  // Scroll active slash item into view
  useEffect(() => {
    if (activeItemRef.current) {
      activeItemRef.current.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  // Click outside to dismiss menus
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(e.target as Node) &&
        textareaRef.current &&
        !textareaRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
      if (
        varMenuRef.current &&
        !varMenuRef.current.contains(e.target as Node)
      ) {
        setIsVarOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  return (
    <div className="relative w-full rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-visible">
      {/* Rich Text Editor Toolbar */}
      {showToolbar && (
        <div className="flex items-center justify-between flex-wrap gap-1 px-3 py-2 border-b border-slate-200/90 bg-slate-50/80 rounded-t-2xl">
          <div className="flex items-center flex-wrap gap-1">
            {/* 1. Variable / Personalize Dropdown Button */}
            <div className="relative" ref={varMenuRef}>
              <button
                type="button"
                onClick={() => setIsVarOpen((prev) => !prev)}
                className="px-2.5 py-1.5 bg-white hover:bg-slate-100/80 text-slate-800 text-xs font-semibold rounded-lg border border-slate-200/90 shadow-2xs flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Insert personalization merge fields"
              >
                <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                <span>Personalize</span>
                <ChevronDown className="w-3 h-3 text-slate-400" />
              </button>

              {isVarOpen && (
                <div className="absolute left-0 mt-1.5 w-60 bg-white rounded-xl border border-slate-200/90 shadow-xl p-1.5 z-50 animate-in fade-in zoom-in-95 duration-100">
                  <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Insert Merge Field
                  </div>
                  <div className="space-y-0.5">
                    {AVAILABLE_MERGE_FIELDS.map((field) => (
                      <button
                        key={field.key}
                        type="button"
                        onClick={() => insertVariable(field.key)}
                        className="w-full px-2.5 py-1.5 flex items-center justify-between rounded-lg text-left hover:bg-indigo-50/70 hover:text-indigo-900 transition-colors group cursor-pointer"
                      >
                        <div>
                          <p className="text-xs font-semibold text-slate-800 group-hover:text-indigo-900">
                            {field.label}
                          </p>
                          <p className="text-[10px] font-mono text-slate-400 group-hover:text-indigo-600">
                            {field.key}
                          </p>
                        </div>
                        <span className="text-[10px] text-slate-400 bg-slate-100 group-hover:bg-indigo-100 px-1.5 py-0.5 rounded font-mono">
                          {field.example}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="h-4 w-[1px] bg-slate-200/90 mx-1" />

            {/* 2. Headings Quick Buttons */}
            <div className="flex items-center gap-0.5 bg-white border border-slate-200/90 rounded-lg p-0.5 shadow-2xs">
              <button
                type="button"
                onClick={() => wrapOrInsert('# ', '\n\n', 'Heading 1')}
                className="px-1.5 py-1 text-slate-700 hover:text-slate-950 hover:bg-slate-100 rounded text-xs font-bold"
                title="Heading 1 (#)"
              >
                H1
              </button>
              <button
                type="button"
                onClick={() => wrapOrInsert('## ', '\n\n', 'Heading 2')}
                className="px-1.5 py-1 text-slate-700 hover:text-slate-950 hover:bg-slate-100 rounded text-xs font-bold"
                title="Heading 2 (##)"
              >
                H2
              </button>
              <button
                type="button"
                onClick={() => wrapOrInsert('### ', '\n\n', 'Heading 3')}
                className="px-1.5 py-1 text-slate-700 hover:text-slate-950 hover:bg-slate-100 rounded text-xs font-bold"
                title="Heading 3 (###)"
              >
                H3
              </button>
            </div>

            <div className="h-4 w-[1px] bg-slate-200/90 mx-1" />

            {/* 3. Inline Styles */}
            <div className="flex items-center gap-0.5 bg-white border border-slate-200/90 rounded-lg p-0.5 shadow-2xs">
              <button
                type="button"
                onClick={() => wrapOrInsert('**', '**', 'bold text')}
                className="p-1.5 text-slate-700 hover:text-slate-950 hover:bg-slate-100 rounded transition-colors"
                title="Bold (Cmd+B)"
              >
                <Bold className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => wrapOrInsert('*', '*', 'italic text')}
                className="p-1.5 text-slate-700 hover:text-slate-950 hover:bg-slate-100 rounded transition-colors"
                title="Italic (Cmd+I)"
              >
                <Italic className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => wrapOrInsert('<u>', '</u>', 'underlined text')}
                className="p-1.5 text-slate-700 hover:text-slate-950 hover:bg-slate-100 rounded transition-colors"
                title="Underline (Cmd+U)"
              >
                <Underline className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => wrapOrInsert('~~', '~~', 'strikethrough text')}
                className="p-1.5 text-slate-700 hover:text-slate-950 hover:bg-slate-100 rounded transition-colors"
                title="Strikethrough"
              >
                <Strikethrough className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="h-4 w-[1px] bg-slate-200/90 mx-1" />

            {/* 4. Lists */}
            <div className="flex items-center gap-0.5 bg-white border border-slate-200/90 rounded-lg p-0.5 shadow-2xs">
              <button
                type="button"
                onClick={() => wrapOrInsert('• ', '\n', 'List item')}
                className="p-1.5 text-slate-700 hover:text-slate-950 hover:bg-slate-100 rounded transition-colors"
                title="Bulleted List"
              >
                <ListIcon className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => wrapOrInsert('1. ', '\n', 'Ordered item')}
                className="p-1.5 text-slate-700 hover:text-slate-950 hover:bg-slate-100 rounded transition-colors"
                title="Numbered List"
              >
                <ListOrdered className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="h-4 w-[1px] bg-slate-200/90 mx-1" />

            {/* 5. Block Elements */}
            <div className="flex items-center gap-0.5 bg-white border border-slate-200/90 rounded-lg p-0.5 shadow-2xs">
              <button
                type="button"
                onClick={() => wrapOrInsert('> "', '"\n\n', 'Inspiring quote or key takeaway')}
                className="p-1.5 text-slate-700 hover:text-slate-950 hover:bg-slate-100 rounded transition-colors"
                title="Quote Block"
              >
                <Quote className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => wrapOrInsert('---\n\n')}
                className="p-1.5 text-slate-700 hover:text-slate-950 hover:bg-slate-100 rounded transition-colors"
                title="Horizontal Divider"
              >
                <Minus className="w-3.5 h-3.5 stroke-[2.5]" />
              </button>
              <button
                type="button"
                onClick={() => wrapOrInsert('[box: Key Takeaway | ', ']\n\n', 'Highlighted takeaway content')}
                className="p-1.5 text-slate-700 hover:text-slate-950 hover:bg-slate-100 rounded transition-colors"
                title="Callout Box"
              >
                <Square className="w-3.5 h-3.5 rounded-[2px]" />
              </button>
              <button
                type="button"
                onClick={() => wrapOrInsert('[button: ', ' | https://emailkit.online]\n\n', 'Read Full Strategy →')}
                className="p-1.5 text-slate-700 hover:text-slate-950 hover:bg-slate-100 rounded transition-colors"
                title="CTA Button Link"
              >
                <MousePointerClick className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => wrapOrInsert('[image: https://images.unsplash.com/photo-1579546929518-9e396f3cc809 | ', ']\n\n', 'Email Header Banner')}
                className="p-1.5 text-slate-700 hover:text-slate-950 hover:bg-slate-100 rounded transition-colors"
                title="Insert Image"
              >
                <ImageIcon className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Right Tools: Undo/Redo & Slash info */}
          <div className="flex items-center gap-1">
            <div className="flex items-center gap-0.5 bg-white border border-slate-200/90 rounded-lg p-0.5 shadow-2xs">
              <button
                type="button"
                onClick={handleUndo}
                className="p-1.5 text-slate-600 hover:text-slate-950 hover:bg-slate-100 rounded transition-colors"
                title="Undo (Cmd+Z)"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                className="p-1.5 text-slate-600 hover:text-slate-950 hover:bg-slate-100 rounded transition-colors"
                title="Redo (Cmd+Shift+Z)"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
            </div>
            <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-mono text-slate-400 bg-slate-100 border border-slate-200/60 ml-1">
              / commands
            </span>
          </div>
        </div>
      )}

      {/* Editor Main Textarea */}
      <textarea
        ref={textareaRef}
        rows={rows}
        value={value}
        onChange={handleTextareaChange}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        className={`w-full text-[15px] p-4 focus:outline-none focus:ring-2 focus:ring-[#8BE600] bg-transparent text-slate-800 leading-relaxed font-sans resize-y placeholder:text-slate-400 ${
          showToolbar ? 'rounded-b-2xl' : 'rounded-2xl'
        } ${className}`}
      />

      {/* Floating Slash Command Dropdown Menu matching user UI design */}
      {isOpen && filteredCommands.length > 0 && (
        <div
          ref={menuRef}
          style={{
            top: `${menuPosition.top}px`,
            left: `${menuPosition.left}px`,
          }}
          className="absolute z-50 w-56 bg-white rounded-2xl border border-slate-200/90 shadow-[0_12px_36px_rgba(0,0,0,0.12)] p-1.5 max-h-72 overflow-y-auto animate-in fade-in zoom-in-95 duration-100 select-none space-y-0.5"
        >
          {filteredCommands.map((cmd, idx) => {
            const isSelected = idx === selectedIndex;
            return (
              <button
                key={cmd.id}
                ref={isSelected ? activeItemRef : null}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  executeCommand(cmd);
                }}
                onMouseEnter={() => setSelectedIndex(idx)}
                className={`w-full px-2.5 py-1.5 flex items-center gap-3 rounded-xl text-left transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-slate-100 text-slate-900 font-medium'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="w-7 h-7 rounded-lg border border-slate-200/90 bg-white flex items-center justify-center shrink-0 shadow-2xs">
                  {cmd.badge}
                </div>
                <span className="text-[13.5px] font-normal text-slate-800 leading-snug">
                  {cmd.label}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
