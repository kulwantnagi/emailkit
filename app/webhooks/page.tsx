'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Send,
  Webhook,
  Code2,
  ArrowRight,
  Sparkles,
  Tag as TagIcon,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { Header } from '@/components/Header';
import { toast } from '@/lib/ui/feedback';

type PlatformTab = 'zapier' | 'pabbly' | 'make' | 'curl';

const INPUT =
  'w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-stone-900 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#1A1A1A]/15 focus:border-[#1A1A1A] focus:bg-white';

const MAPPING_ROWS = [
  {
    target: 'Email Address',
    required: true,
    acceptedKeys: ['email', 'email_address', 'emailAddress', 'customer_email', 'user_email', 'contact_email', 'mail'],
    example: 'alex@example.com',
    notes: 'Normalized to lowercase. Required to create or update the subscriber.',
  },
  {
    target: 'First Name',
    required: false,
    acceptedKeys: ['firstName', 'first_name', 'fname', 'given_name'],
    example: 'Alex',
    notes: 'If omitted, automatically extracted from the first word of name / full_name.',
  },
  {
    target: 'Last Name',
    required: false,
    acceptedKeys: ['lastName', 'last_name', 'lname', 'family_name'],
    example: 'Rivera',
    notes: 'If omitted, automatically extracted from the remaining words of name / full_name.',
  },
  {
    target: 'Full Name',
    required: false,
    acceptedKeys: ['name', 'full_name', 'fullName', 'contact_name', 'customer_name'],
    example: 'Alex Rivera',
    notes: 'Splits automatically into First Name and Last Name when separate fields are not sent.',
  },
  {
    target: 'Phone / WhatsApp',
    required: false,
    acceptedKeys: ['phone', 'phone_number', 'phoneNumber', 'mobile', 'mobile_number', 'whatsapp', 'tel'],
    example: '+15550199',
    notes: 'Stored directly on the subscriber profile.',
  },
  {
    target: 'Tags',
    required: false,
    acceptedKeys: ['tags', 'tag', 'tagNames', 'tagIds'],
    example: 'pabbly-lead, webinar',
    notes: 'Comma-separated string or JSON array. Missing tags are created automatically.',
  },
  {
    target: 'Lead Source',
    required: false,
    acceptedKeys: ['source'],
    example: 'zapier',
    notes: 'Saved to customFields.leadSource (can also be passed as ?source=... in the URL).',
  },
  {
    target: 'Custom Fields',
    required: false,
    acceptedKeys: ['company', 'plan', 'city', 'utm_source', 'any_other_key'],
    example: '{"company": "Acme Inc"}',
    notes: 'Any extra key in your JSON or form payload is stored under customFields automatically.',
  },
];

export default function WebhooksPage() {
  const [baseUrl, setBaseUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [defaultTag, setDefaultTag] = useState('');
  const [defaultSource, setDefaultSource] = useState('');
  const [copied, setCopied] = useState(false);
  const [copiedCurl, setCopiedCurl] = useState(false);

  const [verifying, setVerifying] = useState(false);
  const [verified, setVerified] = useState(false);

  const [activePlatform, setActivePlatform] = useState<PlatformTab>('zapier');

  // Test Lead Simulator
  const [testEmail, setTestEmail] = useState('');
  const [testFirstName, setTestFirstName] = useState('Test');
  const [testLastName, setTestLastName] = useState('Lead');
  const [testCompany, setTestCompany] = useState('Acme Inc');
  const [sendingTest, setSendingTest] = useState(false);
  const [testResponse, setTestResponse] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/webhooks/leads/info');
        const data = await res.json();
        if (!res.ok || !data.success) {
          setLoadError(data.error || 'Unable to load webhook configuration.');
        } else {
          setBaseUrl(data.url);
        }
      } catch {
        setLoadError('Could not load webhook configuration.');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const builtUrl = useMemo(() => {
    if (!baseUrl) return '';
    try {
      const parsed = new URL(baseUrl);
      if (defaultTag.trim()) parsed.searchParams.set('tag', defaultTag.trim());
      if (defaultSource.trim()) parsed.searchParams.set('source', defaultSource.trim());
      return parsed.toString();
    } catch {
      return baseUrl;
    }
  }, [baseUrl, defaultTag, defaultSource]);

  const samplePayload = useMemo(() => {
    const obj: Record<string, any> = {
      email: 'alex@example.com',
      firstName: 'Alex',
      lastName: 'Rivera',
      phone: '+15550199',
      tags: defaultTag.trim() || 'lead, newsletter',
      source: defaultSource.trim() || 'zapier',
      company: 'Acme Inc',
    };
    return JSON.stringify(obj, null, 2);
  }, [defaultTag, defaultSource]);

  const curlSnippet = useMemo(() => {
    const target = builtUrl || 'https://your-domain.com/api/webhooks/leads?token=YOUR_TOKEN';
    return `curl -X POST "${target}" \\\n  -H "Content-Type: application/json" \\\n  -d '${samplePayload}'`;
  }, [builtUrl, samplePayload]);

  const handleCopyUrl = async () => {
    if (!builtUrl) return;
    await navigator.clipboard.writeText(builtUrl);
    setCopied(true);
    toast.success('Webhook URL copied');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleVerify = async () => {
    if (!builtUrl) return;
    setVerifying(true);
    try {
      const res = await fetch(builtUrl);
      const data = await res.json();
      if (res.ok && data.success) {
        setVerified(true);
        toast.success('Webhook endpoint is active and ready');
      } else {
        toast.error(data.error || 'Webhook verification failed');
      }
    } catch {
      toast.error('Failed to reach webhook endpoint');
    } finally {
      setVerifying(false);
    }
  };

  const handleSendTestLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!builtUrl || !testEmail.trim()) {
      toast.error('Enter an email address to send a test lead');
      return;
    }
    setSendingTest(true);
    setTestResponse(null);
    try {
      const res = await fetch(builtUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: testEmail.trim(),
          firstName: testFirstName.trim(),
          lastName: testLastName.trim(),
          company: testCompany.trim() || undefined,
        }),
      });
      const data = await res.json();
      setTestResponse(JSON.stringify(data, null, 2));
      if (res.ok && data.success) {
        toast.success(data.created ? 'Test lead created in Subscribers!' : 'Existing subscriber updated!');
      } else {
        toast.error(data.error || 'Test lead failed');
      }
    } catch {
      toast.error('Network error while sending test lead');
    } finally {
      setSendingTest(false);
    }
  };

  return (
    <div className="min-h-screen pb-20">
      <Header
        title="Webhooks"
        subtitle="Add leads automatically from Zapier, Pabbly Connect, Make, n8n, or any custom app"
      />

      <main className="w-full max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-10 py-8 space-y-6">
        {loading ? (
          <div className="bg-white border border-stone-200 rounded-2xl p-12 flex items-center justify-center text-stone-500 text-sm gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading webhook endpoint…
          </div>
        ) : loadError ? (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-5 flex items-start gap-3 text-sm text-rose-800">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-rose-600" />
            <div>
              <p className="font-semibold">Webhook unavailable</p>
              <p className="text-xs mt-0.5 text-rose-700">{loadError}</p>
            </div>
          </div>
        ) : (
          <>
            {/* 1. Endpoint Builder Card */}
            <section className="bg-white border border-stone-200/90 rounded-2xl p-6 space-y-5">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#F3FDE0] border border-[#8BE600]/50 flex items-center justify-center shrink-0">
                  <Webhook className="w-5 h-5 text-[#1B3600]" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-stone-900">Your Inbound Leads Webhook URL</h2>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Send a <code className="bg-stone-100 px-1 rounded">POST</code> request from any tool to create or update a subscriber and trigger your active workflows.
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1.5">
                  Authenticated Webhook Endpoint
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    readOnly
                    type="text"
                    value={builtUrl}
                    aria-label="Authenticated Webhook Endpoint"
                    onFocus={(e) => e.currentTarget.select()}
                    className={`${INPUT} flex-1`}
                  />
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-stone-800 bg-[#F7F5F2] hover:bg-white border border-[#E9E4DD] rounded-xl transition-colors shrink-0"
                  >
                    <Copy className="w-4 h-4" />
                    {copied ? 'Copied' : 'Copy URL'}
                  </button>
                  <button
                    type="button"
                    onClick={handleVerify}
                    disabled={verifying}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#0B0B0B] bg-[#8BE600] hover:bg-[#7ED400] disabled:opacity-50 rounded-xl transition-colors shrink-0"
                  >
                    {verified ? <CheckCircle2 className="w-4 h-4" /> : <Webhook className="w-4 h-4" />}
                    {verifying ? 'Testing…' : verified ? 'Verified' : 'Test URL'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-medium text-stone-700 mb-1.5">
                    <TagIcon className="w-3.5 h-3.5 text-stone-400" />
                    Auto-assign tag(s) <span className="text-stone-400 font-normal">(optional, comma-separated)</span>
                  </label>
                  <input
                    type="text"
                    value={defaultTag}
                    onChange={(e) => setDefaultTag(e.target.value)}
                    placeholder="e.g. pabbly-lead, webinar"
                    className={INPUT}
                  />
                </div>
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-medium text-stone-700 mb-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-stone-400" />
                    Lead source label <span className="text-stone-400 font-normal">(optional)</span>
                  </label>
                  <input
                    type="text"
                    value={defaultSource}
                    onChange={(e) => setDefaultSource(e.target.value)}
                    placeholder="e.g. zapier, pabbly, make, typeform"
                    className={INPUT}
                  />
                </div>
              </div>
            </section>

            {/* 2. Data Mapping Guide */}
            <section className="bg-white border border-stone-200/90 rounded-2xl p-6 space-y-4">
              <div>
                <h2 className="text-base font-bold text-stone-900">How to Map Your Data Fields</h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  Send JSON (<code className="bg-stone-100 px-1 rounded">application/json</code>) or Form-Encoded (<code className="bg-stone-100 px-1 rounded">application/x-www-form-urlencoded</code>). Nested wrappers like <code className="bg-stone-100 px-1 rounded">data</code>, <code className="bg-stone-100 px-1 rounded">lead</code>, <code className="bg-stone-100 px-1 rounded">contact</code>, or <code className="bg-stone-100 px-1 rounded">payload</code> are unwrapped automatically.
                </p>
              </div>

              <div className="overflow-x-auto border border-stone-200 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-stone-50 border-b border-stone-200 text-stone-600 font-semibold">
                      <th className="py-2.5 px-3.5">Subscriber Field</th>
                      <th className="py-2.5 px-3.5">Accepted Payload Keys</th>
                      <th className="py-2.5 px-3.5">Example Value</th>
                      <th className="py-2.5 px-3.5">Behavior</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {MAPPING_ROWS.map((row) => (
                      <tr key={row.target} className="hover:bg-stone-50/70">
                        <td className="py-3 px-3.5 font-semibold text-stone-900 whitespace-nowrap">
                          {row.target}
                          {row.required ? (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold">
                              Required
                            </span>
                          ) : (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-stone-100 text-stone-500 text-[10px] font-medium">
                              Optional
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3.5">
                          <div className="flex flex-wrap gap-1 max-w-[280px]">
                            {row.acceptedKeys.map((k) => (
                              <code
                                key={k}
                                className="px-1.5 py-0.5 rounded bg-stone-100 text-stone-800 font-mono text-[11px]"
                              >
                                {k}
                              </code>
                            ))}
                          </div>
                        </td>
                        <td className="py-3 px-3.5 font-mono text-[11px] text-stone-600 whitespace-nowrap">
                          {row.example}
                        </td>
                        <td className="py-3 px-3.5 text-stone-600 leading-relaxed min-w-[220px]">
                          {row.notes}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* 3. Platform Setup Guides */}
            <section className="bg-white border border-stone-200/90 rounded-2xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-stone-900">Platform Setup Guides</h2>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Follow the steps for your automation platform.
                  </p>
                </div>

                <div className="inline-flex bg-stone-100 p-1 rounded-xl gap-1 self-start">
                  {(
                    [
                      { id: 'zapier', label: 'Zapier' },
                      { id: 'pabbly', label: 'Pabbly Connect' },
                      { id: 'make', label: 'Make' },
                      { id: 'curl', label: 'cURL / API' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActivePlatform(tab.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        activePlatform === tab.id
                          ? 'bg-white text-stone-900 shadow-xs'
                          : 'text-stone-500 hover:text-stone-800'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {activePlatform === 'zapier' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2">
                  <ol className="list-decimal pl-5 space-y-2.5 text-xs text-stone-700 leading-relaxed">
                    <li>In your Zap, add an action step and choose <strong>Webhooks by Zapier</strong>.</li>
                    <li>Select Event: <strong>POST</strong>.</li>
                    <li>Paste your <strong>Webhook Endpoint URL</strong> above into the <strong>URL</strong> field.</li>
                    <li>Set <strong>Payload Type</strong> to <code className="bg-stone-100 px-1 rounded">Json</code>.</li>
                    <li>
                      Under <strong>Data</strong>, map your trigger fields:
                      <ul className="list-disc pl-5 mt-1 space-y-1 text-stone-600">
                        <li><code className="bg-stone-100 px-1 rounded">email</code> <ArrowRight className="w-3 h-3 inline" /> Lead&apos;s email address</li>
                        <li><code className="bg-stone-100 px-1 rounded">firstName</code> / <code className="bg-stone-100 px-1 rounded">lastName</code> (or <code className="bg-stone-100 px-1 rounded">name</code>)</li>
                        <li><code className="bg-stone-100 px-1 rounded">phone</code>, <code className="bg-stone-100 px-1 rounded">tags</code>, and any custom fields</li>
                      </ul>
                    </li>
                    <li>Click <strong>Test step</strong> — the lead will appear immediately in <strong>Subscribers</strong>.</li>
                  </ol>
                  <div className="rounded-xl bg-[#111111] text-stone-200 p-4 text-xs font-mono overflow-x-auto">
                    <p className="text-stone-400 mb-2">// Example JSON body sent by Zapier</p>
                    <pre>{samplePayload}</pre>
                  </div>
                </div>
              )}

              {activePlatform === 'pabbly' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2">
                  <ol className="list-decimal pl-5 space-y-2.5 text-xs text-stone-700 leading-relaxed">
                    <li>In Pabbly Connect, add an Action step and choose <strong>API (Pabbly)</strong>.</li>
                    <li>Select Action Event: <strong>Execute API Request</strong> (or <strong>POST</strong>).</li>
                    <li>Paste your <strong>Webhook Endpoint URL</strong> above into <strong>API Endpoint URL</strong>.</li>
                    <li>Set <strong>Payload Type</strong> to <code className="bg-stone-100 px-1 rounded">JSON</code> (or <code className="bg-stone-100 px-1 rounded">Form Data</code>).</li>
                    <li>Map <code className="bg-stone-100 px-1 rounded">email</code>, <code className="bg-stone-100 px-1 rounded">firstName</code>, <code className="bg-stone-100 px-1 rounded">lastName</code>, <code className="bg-stone-100 px-1 rounded">phone</code>, and optional <code className="bg-stone-100 px-1 rounded">tags</code> in <strong>Parameters</strong>.</li>
                    <li>Click <strong>Save &amp; Send Test Request</strong> to verify the subscriber is created.</li>
                  </ol>
                  <div className="rounded-xl bg-[#111111] text-stone-200 p-4 text-xs font-mono overflow-x-auto">
                    <p className="text-stone-400 mb-2">// Example JSON body sent by Pabbly</p>
                    <pre>{samplePayload}</pre>
                  </div>
                </div>
              )}

              {activePlatform === 'make' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2">
                  <ol className="list-decimal pl-5 space-y-2.5 text-xs text-stone-700 leading-relaxed">
                    <li>Add the <strong>HTTP → Make a request</strong> module to your Make scenario.</li>
                    <li>Set <strong>URL</strong> to your Webhook Endpoint URL and <strong>Method</strong> to <code className="bg-stone-100 px-1 rounded">POST</code>.</li>
                    <li>Set <strong>Body type</strong> to <strong>Raw</strong> and <strong>Content type</strong> to <code className="bg-stone-100 px-1 rounded">JSON (application/json)</code>.</li>
                    <li>Paste the JSON template on the right into <strong>Request content</strong> and map your dynamic Make variables.</li>
                    <li>Enable <strong>Parse response</strong> so downstream Make modules can read <code className="bg-stone-100 px-1 rounded">contact.id</code>.</li>
                  </ol>
                  <div className="rounded-xl bg-[#111111] text-stone-200 p-4 text-xs font-mono overflow-x-auto">
                    <p className="text-stone-400 mb-2">// Example Make Request Content</p>
                    <pre>{samplePayload}</pre>
                  </div>
                </div>
              )}

              {activePlatform === 'curl' && (
                <div className="space-y-3 pt-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-stone-600 flex items-center gap-1.5">
                      <Code2 className="w-4 h-4 text-stone-400" />
                      Ready-to-run cURL command
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(curlSnippet);
                        setCopiedCurl(true);
                        toast.success('cURL command copied');
                        setTimeout(() => setCopiedCurl(false), 2000);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-stone-100 hover:bg-stone-200 text-stone-800"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {copiedCurl ? 'Copied' : 'Copy cURL'}
                    </button>
                  </div>
                  <pre className="rounded-xl bg-[#111111] text-stone-200 p-4 text-xs font-mono overflow-x-auto leading-relaxed">
                    {curlSnippet}
                  </pre>
                </div>
              )}
            </section>

            {/* 4. Live Test Lead Simulator */}
            <section className="bg-white border border-stone-200/90 rounded-2xl p-6 space-y-4">
              <div>
                <h2 className="text-base font-bold text-stone-900">Send a Live Test Lead</h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  Test your mapping right here — this sends a real <code className="bg-stone-100 px-1 rounded">POST</code> request to your webhook and shows the JSON response.
                </p>
              </div>

              <form onSubmit={handleSendTestLead} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">Email *</label>
                  <input
                    type="email"
                    required
                    value={testEmail}
                    onChange={(e) => setTestEmail(e.target.value)}
                    placeholder="testlead@example.com"
                    className={INPUT}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">First Name</label>
                  <input
                    type="text"
                    value={testFirstName}
                    onChange={(e) => setTestFirstName(e.target.value)}
                    className={INPUT}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">Custom Field (company)</label>
                  <input
                    type="text"
                    value={testCompany}
                    onChange={(e) => setTestCompany(e.target.value)}
                    className={INPUT}
                  />
                </div>
                <button
                  type="submit"
                  disabled={sendingTest}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#0B0B0B] bg-[#8BE600] hover:bg-[#7ED400] disabled:opacity-50 rounded-xl transition-colors"
                >
                  {sendingTest ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  {sendingTest ? 'Sending…' : 'Send Test Lead'}
                </button>
              </form>

              {testResponse && (
                <pre className="rounded-xl bg-[#111111] text-[#8BE600] p-4 text-xs font-mono overflow-x-auto">
                  {testResponse}
                </pre>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
