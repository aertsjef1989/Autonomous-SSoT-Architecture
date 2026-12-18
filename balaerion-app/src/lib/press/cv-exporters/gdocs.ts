import { VERIFIED_FACTS, type TailoredCvOutput } from '@/lib/career/master-cvs';
import {
  resolveExportRoles,
  sanitizeTailoredCv,
  SIGNAL_CV_LIGHT_TOKENS,
  stripEmEnDashes,
} from '../cv-schema';

export interface GoogleDocsBatchUpdatePayload {
  schemaVersion: 'signal-press-gdocs-v1';
  title: string;
  fontFamily: string;
  requests: Array<Record<string, unknown>>;
}

/**
 * Signal Press `cv_ats` Google Docs API Exporter:
 * Emits a ready-to-apply `documents.batchUpdate` JSON payload using strictly RGB 0..1 floats
 * from Signal Light Blueprint `tokens.docs.json` (NEVER hex strings).
 */
export function exportCvToGoogleDocsPayload(
  tailored: TailoredCvOutput,
  opts?: { company?: string; roleTitle?: string }
): GoogleDocsBatchUpdatePayload {
  const clean = sanitizeTailoredCv(tailored);
  const c = VERIFIED_FACTS.candidate;
  const roles = resolveExportRoles(clean);
  const rgb = SIGNAL_CV_LIGHT_TOKENS.rgbFloat;
  const font = SIGNAL_CV_LIGHT_TOKENS.fontPrimary;

  const lines: Array<{
    text: string;
    sizePt: number;
    bold?: boolean;
    color: { red: number; green: number; blue: number };
  }> = [
    { text: `${c.fullName}\n`, sizePt: 18, bold: true, color: rgb.ink },
    { text: `${clean.tailoredHeadline}\n`, sizePt: 10.5, bold: true, color: rgb.accentQuiet },
    {
      text: `${c.location} | ${c.phone} | ${c.email} | ${c.linkedin} | ${c.portfolioUrl}\n\n`,
      sizePt: 8.5,
      color: rgb.muted,
    },
    { text: 'PROFILE\n', sizePt: 9.5, bold: true, color: rgb.accentQuiet },
    { text: `${clean.tailoredSummary}\n\n`, sizePt: 9.5, color: rgb.ink },
    { text: 'CORE COMPETENCIES\n', sizePt: 9.5, bold: true, color: rgb.accentQuiet },
    { text: `${clean.prioritizedSkills.join(' | ')}\n\n`, sizePt: 9.5, color: rgb.ink },
    { text: 'PROFESSIONAL EXPERIENCE\n', sizePt: 9.5, bold: true, color: rgb.accentQuiet },
  ];

  for (const role of roles) {
    lines.push({
      text: `${role.title} - ${role.company} (${role.location} | ${role.period})\n`,
      sizePt: 9.5,
      bold: true,
      color: rgb.ink,
    });
    for (const b of role.bullets) {
      lines.push({ text: `- ${b}\n`, sizePt: 9.5, color: rgb.ink });
    }
    lines.push({ text: '\n', sizePt: 6, color: rgb.ink });
  }

  lines.push({
    text: `${stripEmEnDashes(VERIFIED_FACTS.roles.earlier_summary)}\n\n`,
    sizePt: 8.5,
    color: rgb.muted,
  });

  lines.push({ text: 'SYSTEMS ARCHITECTURE & TECHNICAL PROJECTS\n', sizePt: 9.5, bold: true, color: rgb.accentQuiet });
  for (const pid of clean.selectedProjects) {
    const proj = VERIFIED_FACTS.projects[pid];
    lines.push({
      text: `${stripEmEnDashes(proj.name)} (${proj.role})\n`,
      sizePt: 9.5,
      bold: true,
      color: rgb.ink,
    });
    for (const fact of proj.verifiedFacts) {
      lines.push({ text: `- ${stripEmEnDashes(fact)}\n`, sizePt: 9.5, color: rgb.ink });
    }
  }

  lines.push({ text: '\nCERTIFICATIONS, EDUCATION & LANGUAGES\n', sizePt: 9.5, bold: true, color: rgb.accentQuiet });
  lines.push({
    text: `Certifications: ${VERIFIED_FACTS.certifications.map((cert) => `${cert.name} (${cert.date})`).join(' | ')}\n`,
    sizePt: 9.5,
    color: rgb.ink,
  });
  lines.push({
    text: `Education: ${VERIFIED_FACTS.education[0].credential} - ${VERIFIED_FACTS.education[0].institution} (${VERIFIED_FACTS.education[0].year})\n`,
    sizePt: 9.5,
    color: rgb.ink,
  });
  lines.push({
    text: `Languages: ${VERIFIED_FACTS.languages.map((l) => `${l.language} (${l.level})`).join(' | ')}\n`,
    sizePt: 9.5,
    color: rgb.ink,
  });

  const requests: Array<Record<string, unknown>> = [];
  let cursor = 1;

  for (const seg of lines) {
    const startIndex = cursor;
    const endIndex = cursor + seg.text.length;
    requests.push({
      insertText: {
        location: { index: startIndex },
        text: seg.text,
      },
    });
    requests.push({
      updateTextStyle: {
        range: { startIndex, endIndex },
        textStyle: {
          bold: Boolean(seg.bold),
          underline: false,
          weightedFontFamily: { fontFamily: font },
          fontSize: { magnitude: seg.sizePt, unit: 'PT' },
          foregroundColor: {
            color: {
              rgbColor: {
                red: seg.color.red,
                green: seg.color.green,
                blue: seg.color.blue,
              },
            },
          },
        },
        fields: 'bold,underline,weightedFontFamily,fontSize,foregroundColor',
      },
    });
    cursor = endIndex;
  }

  const suffix = opts?.company ? ` - ${opts.company}${opts.roleTitle ? ` (${opts.roleTitle})` : ''}` : '';
  return {
    schemaVersion: 'signal-press-gdocs-v1',
    title: stripEmEnDashes(`${c.fullName} CV${suffix}`),
    fontFamily: font,
    requests,
  };
}
