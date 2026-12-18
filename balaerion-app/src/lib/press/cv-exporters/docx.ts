import { Document, Packer, Paragraph, ShadingType, TextRun } from 'docx';
import { VERIFIED_FACTS, type TailoredCvOutput } from '@/lib/career/master-cvs';
import {
  resolveExportRoles,
  sanitizeTailoredCv,
  SIGNAL_CV_LIGHT_TOKENS,
  stripEmEnDashes,
} from '../cv-schema';

function hex(color: string): string {
  return color.replace(/^#/, '').toUpperCase();
}

/**
 * Signal Press `cv_ats` DOCX Exporter:
 * Single-column ATS order, Carlito/Calibri typography, Signal Light Blueprint colors,
 * NO heading underlines, NO edge stripes, NO circular icons, ZERO em/en dashes.
 */
export async function exportCvToDocxBuffer(tailored: TailoredCvOutput): Promise<Buffer> {
  const clean = sanitizeTailoredCv(tailored);
  const c = VERIFIED_FACTS.candidate;
  const roles = resolveExportRoles(clean);
  const font = SIGNAL_CV_LIGHT_TOKENS.fontPrimary;

  const sectionHeading = (label: string) =>
    new Paragraph({
      spacing: { before: 220, after: 80 },
      children: [
        new TextRun({
          text: label.toUpperCase(),
          font,
          size: 20,
          bold: true,
          color: hex(SIGNAL_CV_LIGHT_TOKENS.accentQuiet),
        }),
      ],
    });

  const children: Paragraph[] = [
    new Paragraph({
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: c.fullName,
          font,
          size: 36,
          bold: true,
          color: hex(SIGNAL_CV_LIGHT_TOKENS.ink),
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: clean.tailoredHeadline,
          font,
          size: 22,
          bold: true,
          color: hex(SIGNAL_CV_LIGHT_TOKENS.accentQuiet),
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 160 },
      children: [
        new TextRun({
          text: `${c.location} | ${c.phone} | ${c.email} | ${c.linkedin} | ${c.portfolioUrl}`,
          font,
          size: 18,
          color: hex(SIGNAL_CV_LIGHT_TOKENS.muted),
        }),
      ],
    }),
    sectionHeading('Profile'),
    new Paragraph({
      spacing: { after: 100 },
      children: [
        new TextRun({
          text: clean.tailoredSummary,
          font,
          size: 20,
          color: hex(SIGNAL_CV_LIGHT_TOKENS.ink),
        }),
      ],
    }),
    sectionHeading('Core Competencies'),
    new Paragraph({
      spacing: { after: 120 },
      shading: {
        type: ShadingType.CLEAR,
        color: 'auto',
        fill: hex(SIGNAL_CV_LIGHT_TOKENS.surface),
      },
      children: [
        new TextRun({
          text: clean.prioritizedSkills.join(' | '),
          font,
          size: 19,
          color: hex(SIGNAL_CV_LIGHT_TOKENS.ink),
        }),
      ],
    }),
    sectionHeading('Professional Experience'),
  ];

  for (const role of roles) {
    children.push(
      new Paragraph({
        spacing: { before: 120, after: 40 },
        children: [
          new TextRun({
            text: `${role.title} - ${role.company}`,
            font,
            size: 20,
            bold: true,
            color: hex(SIGNAL_CV_LIGHT_TOKENS.ink),
          }),
          new TextRun({
            text: `   (${role.location} | ${role.period})`,
            font,
            size: 18,
            color: hex(SIGNAL_CV_LIGHT_TOKENS.muted),
          }),
        ],
      })
    );
    for (const bullet of role.bullets) {
      children.push(
        new Paragraph({
          spacing: { after: 40 },
          indent: { left: 260 },
          children: [
            new TextRun({
              text: `- ${bullet}`,
              font,
              size: 19,
              color: hex(SIGNAL_CV_LIGHT_TOKENS.ink),
            }),
          ],
        })
      );
    }
  }

  children.push(
    new Paragraph({
      spacing: { before: 100, after: 100 },
      children: [
        new TextRun({
          text: stripEmEnDashes(VERIFIED_FACTS.roles.earlier_summary),
          font,
          size: 18,
          color: hex(SIGNAL_CV_LIGHT_TOKENS.muted),
        }),
      ],
    })
  );

  children.push(sectionHeading('Systems Architecture & Technical Projects'));
  for (const pid of clean.selectedProjects) {
    const proj = VERIFIED_FACTS.projects[pid];
    children.push(
      new Paragraph({
        spacing: { before: 100, after: 40 },
        children: [
          new TextRun({
            text: `${stripEmEnDashes(proj.name)} (${proj.role})`,
            font,
            size: 20,
            bold: true,
            color: hex(SIGNAL_CV_LIGHT_TOKENS.ink),
          }),
        ],
      })
    );
    for (const fact of proj.verifiedFacts) {
      children.push(
        new Paragraph({
          spacing: { after: 40 },
          indent: { left: 260 },
          children: [
            new TextRun({
              text: `- ${stripEmEnDashes(fact)}`,
              font,
              size: 19,
              color: hex(SIGNAL_CV_LIGHT_TOKENS.ink),
            }),
          ],
        })
      );
    }
  }

  children.push(sectionHeading('Certifications, Education & Languages'));
  children.push(
    new Paragraph({
      spacing: { after: 40 },
      children: [
        new TextRun({
          text: `Certifications: ${VERIFIED_FACTS.certifications.map((cert) => `${cert.name} (${cert.date})`).join(' | ')}`,
          font,
          size: 19,
          color: hex(SIGNAL_CV_LIGHT_TOKENS.ink),
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 40 },
      children: [
        new TextRun({
          text: `Education: ${VERIFIED_FACTS.education[0].credential} - ${VERIFIED_FACTS.education[0].institution} (${VERIFIED_FACTS.education[0].year})`,
          font,
          size: 19,
          color: hex(SIGNAL_CV_LIGHT_TOKENS.ink),
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 40 },
      children: [
        new TextRun({
          text: `Languages: ${VERIFIED_FACTS.languages.map((l) => `${l.language} (${l.level})`).join(' | ')}`,
          font,
          size: 19,
          color: hex(SIGNAL_CV_LIGHT_TOKENS.ink),
        }),
      ],
    })
  );

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 720, bottom: 720, left: 820, right: 820 },
          },
        },
        children,
      },
    ],
  });

  const buf = await Packer.toBuffer(doc);
  return Buffer.from(buf);
}
