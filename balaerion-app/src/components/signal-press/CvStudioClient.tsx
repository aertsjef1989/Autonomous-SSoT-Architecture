'use client';

import { useEffect, useMemo, useState } from 'react';
import { Download, Save } from 'lucide-react';
import {
  buildDefaultTailoredCv,
  VERIFIED_FACTS,
  type CareerArchetypeId,
  type TailoredCvOutput,
} from '@/lib/career/master-cvs';
import {
  computeJdKeywordDiff,
  resolveExportRoles,
  sanitizeTailoredCv,
  SIGNAL_CV_LIGHT_TOKENS,
} from '@/lib/press/cv-schema';
import { VoiceDictateButton } from '@/components/voice/VoiceDictateButton';

interface Props {
  isOwnerLive: boolean;
  dbConfigured: boolean;
  jobId: string;
  initialCompany: string;
  initialRoleTitle: string;
  initialJdText: string;
  initialTailored: TailoredCvOutput;
}

type RoleKey = keyof TailoredCvOutput['roleBullets'];

export function CvStudioClient({
  isOwnerLive,
  dbConfigured,
  jobId,
  initialCompany,
  initialRoleTitle,
  initialJdText,
  initialTailored,
}: Props) {
  const [company, setCompany] = useState(initialCompany);
  const [roleTitle, setRoleTitle] = useState(initialRoleTitle);
  const [jdText, setJdText] = useState(initialJdText);
  const [cv, setCv] = useState<TailoredCvOutput>(sanitizeTailoredCv(initialTailored));
  const [busyFormat, setBusyFormat] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Hydrate clipped unsaved draft from sessionStorage when Private Ops DB is unset
  useEffect(() => {
    if (typeof window === 'undefined' || !jobId.startsWith('clip-')) return;
    try {
      const raw = sessionStorage.getItem(`balaerion_clip_${jobId}`);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        company?: string;
        title?: string;
        jdText?: string;
        tailored?: TailoredCvOutput;
      };
      if (parsed.company) setCompany(parsed.company);
      if (parsed.title) setRoleTitle(parsed.title);
      if (parsed.jdText) setJdText(parsed.jdText);
      if (parsed.tailored) setCv(sanitizeTailoredCv(parsed.tailored));
    } catch {
      /* ignore */
    }
  }, [jobId]);

  const keywordDiff = useMemo(() => computeJdKeywordDiff(jdText, cv), [jdText, cv]);
  const previewRoles = useMemo(() => resolveExportRoles(cv), [cv]);

  function updateRoleBullets(roleKey: RoleKey, multilineText: string) {
    const lines = multilineText
      .split('\n')
      .map((l) => l.replace(/^[-*]\s*/, '').replace(/[\u2014\u2013]/g, '-').trim())
      .filter(Boolean);
    setCv((prev) => ({
      ...prev,
      roleBullets: {
        ...prev.roleBullets,
        [roleKey]: lines.length > 0 ? lines : [''],
      },
    }));
  }

  async function handleExport(format: 'pdf' | 'docx' | 'gdocs' | 'markdown' | 'save') {
    if (!isOwnerLive) {
      setNotice('Unlock Owner session on /admin to export or save live CV artifacts.');
      return;
    }
    setBusyFormat(format);
    setNotice(null);

    try {
      const cleanCv = sanitizeTailoredCv(cv);
      const res = await fetch(`/api/career/cv/${encodeURIComponent(jobId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          format,
          company,
          roleTitle,
          tailored: cleanCv,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setNotice(err.error || `Export failed (HTTP ${res.status}).`);
        return;
      }

      if (format === 'save') {
        const data = await res.json();
        setNotice(
          data.savedToDb
            ? `Saved v${data.versionNumber} to Private Ops career-cvs bucket (SHA-256: ${String(data.sha256Pdf).slice(0, 12)}...).`
            : 'Validated clean CV JSON locally (Private Ops DB unset).'
        );
        return;
      }

      const blob = await res.blob();
      const extMap = { pdf: 'pdf', docx: 'docx', gdocs: 'gdocs.json', markdown: 'md' };
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Jef_Aerts_CV_${company.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.${extMap[format]}`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice(`Exported ${format.toUpperCase()} using Signal Light Blueprint tokens (zero em/en dashes).`);
    } catch {
      setNotice('Network error exporting CV.');
    } finally {
      setBusyFormat(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-5 py-6 text-zinc-100">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-carbon-border pb-4">
        <div>
          <h1 className="m-0 text-lg font-semibold text-white">
            Signal Press CV Studio (docType: cv_ats) - {company}
          </h1>
          <p className="mt-1 mb-0 text-xs text-carbon-muted">
            {roleTitle} | Bound to immutable VERIFIED_FACTS | Signal Light Blueprint (#FFFFFF / #0E8A86 / #14161C) | Zero em/en dashes
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!isOwnerLive || busyFormat !== null}
            onClick={() => handleExport('save')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-carbon-border bg-carbon-surface px-3 py-2 text-xs font-medium text-white disabled:opacity-40"
          >
            <Save className="h-3.5 w-3.5 text-mint" />
            {dbConfigured ? 'Save v+1 to Vault' : 'Validate JSON'}
          </button>
          {(['pdf', 'docx', 'gdocs', 'markdown'] as const).map((fmt) => (
            <button
              key={fmt}
              type="button"
              disabled={!isOwnerLive || busyFormat !== null}
              onClick={() => handleExport(fmt)}
              className="inline-flex items-center gap-1.5 rounded-lg border-0 bg-mint px-3 py-2 text-xs font-semibold uppercase text-carbon-bg disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              {busyFormat === fmt ? '...' : fmt === 'gdocs' ? 'GDocs JSON' : fmt}
            </button>
          ))}
        </div>
      </header>

      {notice && (
        <div className="rounded-lg border border-mint/40 bg-mint/10 px-4 py-2 text-xs text-mint">
          {notice}
        </div>
      )}

      {/* JD Keyword Diff Pill Bar */}
      <section className="rounded-xl border border-carbon-border bg-carbon-surface p-4">
        <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-carbon-muted">
          JD Keyword Diff Pill Bar
        </div>
        <div className="flex flex-wrap gap-1.5">
          {keywordDiff.matched.map((kw) => (
            <span
              key={`m-${kw}`}
              className="rounded-full border border-mint/40 bg-mint/15 px-2.5 py-0.5 font-mono text-[11px] text-mint"
            >
              + {kw}
            </span>
          ))}
          {keywordDiff.missing.map((kw) => (
            <span
              key={`x-${kw}`}
              className="rounded-full border border-amber-warn/40 bg-amber-warn/10 px-2.5 py-0.5 font-mono text-[11px] text-amber-warn"
            >
              ? {kw}
            </span>
          ))}
          {keywordDiff.matched.length === 0 && keywordDiff.missing.length === 0 && (
            <span className="text-xs text-carbon-muted">
              Paste a JD excerpt below to inspect live matched vs missing ATS keywords.
            </span>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Left: Manual-First Editor + Voice Dictation */}
        <section className="space-y-4 rounded-xl border border-carbon-border bg-carbon-surface p-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-white">CV Content Editor (Manual-First)</span>
            <select
              value={cv.archetypeId}
              onChange={(e) => setCv(buildDefaultTailoredCv(e.target.value as CareerArchetypeId))}
              className="rounded-lg border border-carbon-border bg-carbon-bg px-2.5 py-1.5 text-xs text-mint"
            >
              <option value="track_a_revops_gtm">Track A: RevOps / GTM Systems</option>
              <option value="track_b1_technical_csm">Track B1: Technical CSM</option>
              <option value="track_b2_onboarding_support">Track B2: Onboarding / Support</option>
            </select>
          </div>

          <label className="block">
            <span className="text-carbon-muted">Tailored Headline</span>
            <input
              type="text"
              value={cv.tailoredHeadline}
              onChange={(e) =>
                setCv((p) => ({ ...p, tailoredHeadline: e.target.value.replace(/[\u2014\u2013]/g, '-') }))
              }
              className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2"
            />
          </label>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-carbon-muted">Executive Profile Summary</span>
              {isOwnerLive && (
                <VoiceDictateButton
                  compact
                  enableHotkey={false}
                  onTranscript={(txt) =>
                    setCv((p) => ({ ...p, tailoredSummary: `${p.tailoredSummary} ${txt}`.trim().slice(0, 520) }))
                  }
                />
              )}
            </div>
            <textarea
              rows={4}
              value={cv.tailoredSummary}
              onChange={(e) =>
                setCv((p) => ({ ...p, tailoredSummary: e.target.value.replace(/[\u2014\u2013]/g, '-') }))
              }
              className="w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2"
            />
          </div>

          <label className="block">
            <span className="text-carbon-muted">Prioritized Skills (one per line)</span>
            <textarea
              rows={4}
              value={cv.prioritizedSkills.join('\n')}
              onChange={(e) =>
                setCv((p) => ({
                  ...p,
                  prioritizedSkills: e.target.value
                    .split('\n')
                    .map((s) => s.replace(/[\u2014\u2013]/g, '-').trim())
                    .filter(Boolean),
                }))
              }
              className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2 font-mono"
            />
          </label>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-carbon-muted">Current Ad-Tech Role Bullets (one per line)</span>
              {isOwnerLive && (
                <VoiceDictateButton
                  compact
                  enableHotkey={false}
                  onTranscript={(txt) =>
                    setCv((p) => ({
                      ...p,
                      roleBullets: {
                        ...p.roleBullets,
                        current_adtech: [...p.roleBullets.current_adtech, txt].slice(0, 4),
                      },
                    }))
                  }
                />
              )}
            </div>
            <textarea
              rows={4}
              value={cv.roleBullets.current_adtech.join('\n')}
              onChange={(e) => updateRoleBullets('current_adtech', e.target.value)}
              className="w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2"
            />
          </div>

          <label className="block">
            <span className="text-carbon-muted">Freelance &amp; Capgemini Bullets (Freelance / Capgemini)</span>
            <textarea
              rows={3}
              value={cv.roleBullets.freelance.join('\n')}
              onChange={(e) => updateRoleBullets('freelance', e.target.value)}
              className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="text-amber-warn">Honest Gaps Note (Internal UI Only - NEVER Exported)</span>
            <input
              type="text"
              value={cv.honestGapsNote}
              onChange={(e) =>
                setCv((p) => ({ ...p, honestGapsNote: e.target.value.replace(/[\u2014\u2013]/g, '-') }))
              }
              placeholder="Internal prep note..."
              className="mt-1 w-full rounded-lg border border-amber-warn/40 bg-carbon-bg px-3 py-2 text-amber-warn"
            />
          </label>

          <label className="block">
            <span className="text-carbon-muted">Target JD Reference (updates Keyword Diff Bar)</span>
            <textarea
              rows={3}
              value={jdText}
              onChange={(e) => setJdText(e.target.value)}
              placeholder="Paste target job description..."
              className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2"
            />
          </label>
        </section>

        {/* Right: Signal Light Blueprint Single-Column ATS Preview */}
        <section
          className="rounded-xl border p-6"
          style={{
            backgroundColor: SIGNAL_CV_LIGHT_TOKENS.page,
            color: SIGNAL_CV_LIGHT_TOKENS.ink,
            borderColor: SIGNAL_CV_LIGHT_TOKENS.hairline,
            fontFamily: '"Carlito", "Calibri", system-ui, sans-serif',
          }}
        >
          <div className="mb-3">
            <div className="text-xl font-bold">{VERIFIED_FACTS.candidate.fullName}</div>
            <div className="text-xs font-bold" style={{ color: SIGNAL_CV_LIGHT_TOKENS.accentQuiet }}>
              {cv.tailoredHeadline}
            </div>
            <div className="mt-1 text-[11px]" style={{ color: SIGNAL_CV_LIGHT_TOKENS.muted }}>
              {VERIFIED_FACTS.candidate.location} | {VERIFIED_FACTS.candidate.phone} | {VERIFIED_FACTS.candidate.email}
            </div>
          </div>

          <div
            className="mt-4 mb-1 text-[11px] font-bold uppercase tracking-wider"
            style={{ color: SIGNAL_CV_LIGHT_TOKENS.accentQuiet }}
          >
            Profile
          </div>
          <p className="m-0 text-xs leading-relaxed">{cv.tailoredSummary}</p>

          <div
            className="mt-4 mb-1 text-[11px] font-bold uppercase tracking-wider"
            style={{ color: SIGNAL_CV_LIGHT_TOKENS.accentQuiet }}
          >
            Core Competencies
          </div>
          <div
            className="rounded p-2 text-xs"
            style={{ backgroundColor: SIGNAL_CV_LIGHT_TOKENS.surface }}
          >
            {cv.prioritizedSkills.join(' | ')}
          </div>

          <div
            className="mt-4 mb-1 text-[11px] font-bold uppercase tracking-wider"
            style={{ color: SIGNAL_CV_LIGHT_TOKENS.accentQuiet }}
          >
            Professional Experience
          </div>
          <div className="space-y-2.5">
            {previewRoles.map((role) => (
              <div key={role.id} className="text-xs">
                <div className="flex flex-wrap justify-between gap-1 font-bold">
                  <span>
                    {role.title} - {role.company}
                  </span>
                  <span className="font-normal" style={{ color: SIGNAL_CV_LIGHT_TOKENS.muted }}>
                    {role.location} | {role.period}
                  </span>
                </div>
                <ul className="mt-1 mb-0 list-none space-y-0.5 pl-2">
                  {role.bullets.map((b, idx) => (
                    <li key={idx}>- {b}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
