'use client';

import React, { useState } from 'react';
import { Code2, Copy, Check, ExternalLink, Globe, Sparkles } from 'lucide-react';
import { Modal, ModalBody, ModalFooter } from '@/components/ui/Modal';

interface EmbedCodeModalProps {
  form: any;
  isOpen: boolean;
  onClose: () => void;
}

export function EmbedCodeModal({ form, isOpen, onClose }: EmbedCodeModalProps) {
  const [activeTab, setActiveTab] = useState<'script' | 'html'>('script');
  const [copied, setCopied] = useState(false);

  if (!form) return null;

  const origin = typeof window !== 'undefined' ? window.location.origin : (process.env.NEXT_PUBLIC_APP_URL || 'https://emailkit.online');
  const scriptSnippet = `<script src="${origin}/embed/form/${form.id}" async></script>`;

  const htmlSnippet = `<form action="${origin}/api/forms/${form.id}/submit" method="POST" class="emailkit-form">
  <input type="text" name="firstName" placeholder="First Name" />
  <input type="email" name="email" required placeholder="Your email address" />
  <button type="submit">${form.buttonText || 'Subscribe'}</button>
</form>`;

  const currentCode = activeTab === 'script' ? scriptSnippet : htmlSnippet;

  const handleCopy = () => {
    navigator.clipboard.writeText(currentCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      title={`Embed code: ${form.name}`}
      description="Paste this code anywhere on your website or blog"
      icon={<Code2 />}
      size="lg"
    >
      {/* Content */}
      <ModalBody className="space-y-4 sm:space-y-5">
        {/* Format selector */}
        <div className="flex items-center gap-2 border-b border-stone-100 pb-3 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('script')}
            aria-pressed={activeTab === 'script'}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'script'
                ? 'bg-[#1A1A1A] text-[#2E9E5B]'
                : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
            }`}
          >
            <span>1-Line JavaScript</span>
            <span className="hidden sm:inline ml-1 font-normal opacity-80">(Recommended)</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('html')}
            aria-pressed={activeTab === 'html'}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'html'
                ? 'bg-[#1A1A1A] text-[#2E9E5B]'
                : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
            }`}
          >
            Raw HTML Form
          </button>
        </div>

        {/* Code block */}
        <div className="rounded-2xl bg-stone-900 border border-stone-800 overflow-hidden ">
          <div className="flex items-center justify-between px-4 py-2.5 bg-stone-950/80 border-b border-stone-800/80">
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full bg-rose-500/80 inline-block" />
              <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full bg-amber-500/80 inline-block" />
              <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full bg-emerald-500/80 inline-block" />
              <span className="ml-2 text-[11px] font-mono text-stone-400">
                {activeTab === 'script' ? 'JavaScript Snippet' : 'HTML Form Snippet'}
              </span>
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold backdrop-blur-xs transition-colors cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#2E9E5B]" aria-hidden="true" />
                  <span className="text-[#2E9E5B]">Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-stone-300" aria-hidden="true" />
                  <span>Copy Code</span>
                </>
              )}
            </button>
          </div>
          <pre className="p-4 text-[#2E9E5B] text-xs font-mono overflow-x-auto leading-relaxed">
            <code>{currentCode}</code>
          </pre>
        </div>

        {/* Guide tip */}
        <div className="p-3.5 bg-stone-50 border border-stone-200/80 rounded-2xl text-xs text-stone-600 space-y-1">
          <span className="font-medium text-stone-800">💡 Installation Instructions:</span>
          {activeTab === 'script' ? (
            <p>
              Add this single line of code into your WordPress, Webflow, Squarespace, Ghost, or custom HTML website.
              It will automatically render the styled, responsive form and handle submissions asynchronously.
            </p>
          ) : (
            <p>
              Use this pure HTML code if you prefer to style the form elements using your own CSS stylesheet or form builder.
            </p>
          )}
        </div>

        {/* Live Preview Card */}
        <div className="border border-stone-200 rounded-2xl p-5 bg-[#F7F5F2]">
          <span className="text-[10px] font-medium text-stone-400  block mb-3">
            Live Form Preview
          </span>
          <div className="bg-white border border-[#E9E4DD] rounded-2xl p-6  max-w-sm mx-auto text-left">
            <h4 className="font-semibold text-stone-900 text-base leading-tight mb-1">
              {form.title}
            </h4>
            {form.description && (
              <p className="text-xs text-stone-500 mb-4">{form.description}</p>
            )}
            <div className="space-y-2">
              <input
                type="text"
                disabled
                aria-label="First name (preview)"
                placeholder="First Name (optional)"
                className="w-full px-3 py-2 text-xs rounded-xl border border-stone-200 bg-stone-50 text-stone-400"
              />
              <input
                type="email"
                disabled
                aria-label="Email (preview)"
                placeholder="Enter your email"
                className="w-full px-3 py-2 text-xs rounded-xl border border-stone-200 bg-stone-50 text-stone-400"
              />
              <button
                type="button"
                disabled
                className="w-full py-2.5 rounded-xl text-xs font-medium bg-[#1A1A1A] text-white opacity-90 cursor-default"
              >
                {form.buttonText || 'Subscribe'}
              </button>
            </div>
          </div>
        </div>
      </ModalBody>

      {/* Footer */}
      <ModalFooter>
        <button
          type="button"
          onClick={onClose}
          className="px-5 py-2.5 rounded-xl text-xs font-medium bg-stone-900 text-white hover:bg-stone-800 transition-colors cursor-pointer"
        >
          Done
        </button>
      </ModalFooter>
    </Modal>
  );
}
