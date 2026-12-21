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
        <div className="mx-auto mb-4 w-11 h-11 rounded-full bg-[#E9F4EC] border border-[#CFE5D5] flex items-center justify-center">
          <Heart className="w-5 h-5 text-[#3d6600]" />
        </div>
        <h2 className="text-lg font-medium text-[#1A1A1A]">Thank you</h2>
        <p className="mt-1.5 text-sm text-stone-600 leading-relaxed">
          Your answers are saved. They help us send better emails. You can close this page.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-7">
      <div>
        <h2 className="text-lg font-medium text-[#1A1A1A]">Before you go</h2>
        <p className="mt-1 text-sm text-stone-600 leading-relaxed">
          Three quick questions. Answering is optional, and you are unsubscribed either way.
        </p>
      </div>

      <fieldset>
        <legend className="text-sm font-semibold text-[#1A1A1A]">
          <span className="text-stone-400 mr-1.5">1.</span>Why are you unsubscribing?
        </legend>
        <div className="mt-3 space-y-2">
          {UNSUBSCRIBE_REASONS.map((option) => (
            <label
              key={option.key}
              className="flex items-center gap-3 rounded-xl border border-[#E9E4DD] bg-white px-4 py-3 text-sm text-stone-700 cursor-pointer transition-colors hover:border-stone-300 has-[:checked]:border-[#1A1A1A] has-[:checked]:bg-[#E9F4EC] has-[:checked]:text-[#1A1A1A] has-[:checked]:font-semibold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#1A1A1A]/15"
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
                className="h-4 w-4 shrink-0 accent-[#1F7A43]"
              />
              <span>{option.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-sm font-semibold text-[#1A1A1A]">
          <span className="text-stone-400 mr-1.5">2.</span>How often would you have liked to hear from us?
        </legend>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {PREFERRED_FREQUENCIES.map((option) => (
            <label
              key={option.key}
              className="relative flex items-center justify-center rounded-xl border border-[#E9E4DD] bg-white px-3 py-2.5 text-sm text-stone-700 text-center cursor-pointer transition-colors hover:border-stone-300 has-[:checked]:border-[#1A1A1A] has-[:checked]:bg-[#1A1A1A] has-[:checked]:text-white has-[:checked]:font-semibold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#1A1A1A]/15"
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
        <label htmlFor="unsubscribe-comment" className="text-sm font-semibold text-[#1A1A1A]">
          <span className="text-stone-400 mr-1.5">3.</span>Anything we could have done better?
        </label>
        <textarea
          id="unsubscribe-comment"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          maxLength={MAX_COMMENT_LENGTH}
          rows={3}
          placeholder="Tell us in your own words"
          className="mt-3 w-full resize-y rounded-xl border border-[#E9E4DD] bg-[#F7F5F2]/60 px-4 py-3 text-sm text-[#1A1A1A] placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#1A1A1A]/15 focus:border-[#1A1A1A] focus:bg-white"
        />
        <p className="mt-1 text-right text-[11px] text-stone-400">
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
        className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#1A1A1A] hover:bg-black px-5 py-3 text-sm font-medium text-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A1A]/30 disabled:opacity-60"
      >
        {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
        Send feedback
      </button>
    </form>
  );
}
