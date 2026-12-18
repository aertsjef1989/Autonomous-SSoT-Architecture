import { VERIFIED_FACTS, type TailoredCvOutput } from '@/lib/career/master-cvs';
import { resolveExportRoles, sanitizeTailoredCv, stripEmEnDashes } from '../cv-schema';

/**
 * Signal Press `cv_ats` Markdown Exporter:
 * Single-column ATS order, zero em/en dashes, excludes internal `honestGapsNote`.
 */
export function exportCvToMarkdown(tailored: TailoredCvOutput): string {
  const clean = sanitizeTailoredCv(tailored);
  const c = VERIFIED_FACTS.candidate;
  const roles = resolveExportRoles(clean);

  const lines: string[] = [
    `# ${c.fullName}`,
    `**${clean.tailoredHeadline}**`,
    `${c.location} | ${c.phone} | ${c.email} | [LinkedIn](${c.linkedin}) | [${c.portfolioLabel}](${c.portfolioUrl})`,
    '',
    '## Profile',
    clean.tailoredSummary,
    '',
    '## Core Competencies',
    clean.prioritizedSkills.join(' | '),
    '',
    '## Professional Experience',
  ];

  for (const role of roles) {
    lines.push(`### ${role.title} - ${role.company}`);
    lines.push(`*${role.location} | ${role.period}*`);
    for (const b of role.bullets) {
      lines.push(`- ${b}`);
    }
    lines.push('');
  }

  lines.push(stripEmEnDashes(VERIFIED_FACTS.roles.earlier_summary));
  lines.push('');
  lines.push('## Systems Architecture & Technical Projects');
  for (const pid of clean.selectedProjects) {
    const proj = VERIFIED_FACTS.projects[pid];
    lines.push(`### ${stripEmEnDashes(proj.name)} (${proj.role})`);
    for (const fact of proj.verifiedFacts) {
      lines.push(`- ${stripEmEnDashes(fact)}`);
    }
    lines.push('');
  }

  lines.push('## Certifications, Education & Languages');
  lines.push(
    `- **Certifications:** ${VERIFIED_FACTS.certifications.map((cert) => `${cert.name} (${cert.date})`).join(' | ')}`
  );
  lines.push(
    `- **Education:** ${VERIFIED_FACTS.education[0].credential} - ${VERIFIED_FACTS.education[0].institution} (${VERIFIED_FACTS.education[0].year})`
  );
  lines.push(
    `- **Languages:** ${VERIFIED_FACTS.languages.map((l) => `${l.language} (${l.level})`).join(' | ')}`
  );

  return stripEmEnDashes(lines.join('\n'));
}
