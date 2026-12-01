'use client';

import React, { useState } from 'react';
import { Heart, Loader2 } from 'lucide-react';
import {
  MAX_COMMENT_LENGTH,
  PREFERRED_FREQUENCIES,
  UNSUBSCRIBE_REASONS,
} from '@/lib/contacts/unsubscribe-feedback';

export function UnsubscribeFeedbackForm({ token }: { token: string }) {
  const [reason, setReason] = useState('');
  const [preferredFrequency, setPreferredFrequency] = useState('');
  const [comment, setComment] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason) {
      setError('Please choose a reason first.');
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/unsubscribe/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, reason, preferredFrequency: preferredFrequency || null, comment }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'We couldn’t save your answers. Please try again.');
      }
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We couldn’t save your answers. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="text-center py-4" role="status">
        <div className="mx-auto mb-4 w-11 h-11 rounded-full bg-[#8BE600]/15 border border-[#8BE600]/40 flex items-center justify-center">
          <Heart className="w-5 h-5 text-[#3d6600]" />
        </div>
        <h2 className="text-lg font-bold text-[#111111]">Thank you</h2>
        <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
          Your answers are saved. They help us send better emails. You can close this page.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-7">
      <div>
        <h2 className="text-lg font-bold text-[#111111]">Before you go</h2>
        <p className="mt-1 text-sm text-slate-600 leading-relaxed">
          Three quick questions. Answering is optional, and you are unsubscribed either way.
        </p>
      </div>

      <fieldset>
        <legend className="text-sm font-semibold text-[#111111]">
          <span className="text-slate-400 mr-1.5">1.</span>Why are you unsubscribing?
        </legend>
        <div className="mt-3 space-y-2">
          {UNSUBSCRIBE_REASONS.map((option) => (
            <label
              key={option.key}
              className="flex items-center gap-3 rounded-xl border border-[#E5E5DF] bg-white px-4 py-3 text-sm text-slate-700 cursor-pointer transition-colors hover:border-slate-300 has-[:checked]:border-[#8BE600] has-[:checked]:bg-[#8BE600]/10 has-[:checked]:text-[#111111] has-[:checked]:font-semibold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#8BE600]/40"
            >
              <input
                type="radio"
                name="reason"
                value={option.key}
                checked={reason === option.key}
                onChange={() => {
                  setReason(option.key);
                  setError(null);
                }}
                className="h-4 w-4 shrink-0 accent-[#518a00]"
              />
              <span>{option.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-sm font-semibold text-[#111111]">
          <span className="text-slate-400 mr-1.5">2.</span>How often would you have liked to hear from us?
        </legend>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {PREFERRED_FREQUENCIES.map((option) => (
            <label
              key={option.key}
              className="relative flex items-center justify-center rounded-xl border border-[#E5E5DF] bg-white px-3 py-2.5 text-sm text-slate-700 text-center cursor-pointer transition-colors hover:border-slate-300 has-[:checked]:border-[#111111] has-[:checked]:bg-[#111111] has-[:checked]:text-white has-[:checked]:font-semibold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#8BE600]/60"
            >
              <input
                type="radio"
                name="preferredFrequency"
                value={option.key}
                checked={preferredFrequency === option.key}
                onChange={() => setPreferredFrequency(option.key)}
                className="sr-only"
              />
              <span>{option.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <label htmlFor="unsubscribe-comment" className="text-sm font-semibold text-[#111111]">
          <span className="text-slate-400 mr-1.5">3.</span>Anything we could have done better?
        </label>
        <textarea
          id="unsubscribe-comment"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          maxLength={MAX_COMMENT_LENGTH}
          rows={3}
          placeholder="Tell us in your own words"
          className="mt-3 w-full resize-y rounded-xl border border-[#E5E5DF] bg-[#F7F7F2]/60 px-4 py-3 text-sm text-[#111111] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#8BE600]/30 focus:border-[#8BE600] focus:bg-white"
        />
        <p className="mt-1 text-right text-[11px] text-slate-400">
          {comment.length}/{MAX_COMMENT_LENGTH}
        </p>
      </div>

      {error && (
        <div role="alert" className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={isSubmitting}
        className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#8BE600] hover:bg-[#7cd300] px-5 py-3 text-sm font-bold text-[#0B0B0B] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/30 disabled:opacity-60"
      >
        {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
        Send feedback
      </button>
    </form>
  );
}
