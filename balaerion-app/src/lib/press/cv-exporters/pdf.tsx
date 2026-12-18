import React from 'react';
import { Document, Page, Text, View, Link, StyleSheet, renderToBuffer } from '@react-pdf/renderer';
import { VERIFIED_FACTS, type TailoredCvOutput } from '@/lib/career/master-cvs';
import {
  resolveExportRoles,
  sanitizeTailoredCv,
  SIGNAL_CV_LIGHT_TOKENS,
  stripEmEnDashes,
} from '../cv-schema';

/**
 * Signal Press `cv_ats` PDF Exporter:
 * - Signal Light Blueprint tokens: page #FFFFFF, surface #F5F6F8, ink #14161C, muted #5B6270,
 *   hairline #E1E4EA, quiet accent #0E8A86, rare accent #C71048.
 * - Single-column ATS order, NO edge stripes, NO heading underlines, NO circular icons, ZERO em/en dashes.
 * - `honestGapsNote` is strictly excluded from exports.
 */
const styles = StyleSheet.create({
  page: {
    paddingTop: 32,
    paddingBottom: 32,
    paddingHorizontal: 36,
    backgroundColor: SIGNAL_CV_LIGHT_TOKENS.page,
    fontFamily: 'Helvetica',
    fontSize: 9.5,
    color: SIGNAL_CV_LIGHT_TOKENS.ink,
    lineHeight: 1.38,
  },
  headerBlock: {
    marginBottom: 12,
  },
  name: {
    fontSize: 18,
    fontFamily: 'Helvetica-Bold',
    color: SIGNAL_CV_LIGHT_TOKENS.ink,
    marginBottom: 3,
  },
  headline: {
    fontSize: 10.5,
    fontFamily: 'Helvetica-Bold',
    color: SIGNAL_CV_LIGHT_TOKENS.accentQuiet,
    marginBottom: 5,
  },
  contact: {
    fontSize: 8.5,
    color: SIGNAL_CV_LIGHT_TOKENS.muted,
  },
  link: {
    color: SIGNAL_CV_LIGHT_TOKENS.accentQuiet,
    textDecoration: 'none',
  },
  sectionLabel: {
    fontSize: 9.5,
    fontFamily: 'Helvetica-Bold',
    color: SIGNAL_CV_LIGHT_TOKENS.accentQuiet,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    marginTop: 12,
    marginBottom: 4,
  },
  hairlineRule: {
    height: 0.75,
    backgroundColor: SIGNAL_CV_LIGHT_TOKENS.hairline,
    marginTop: 8,
    marginBottom: 4,
  },
  skillsSurface: {
    backgroundColor: SIGNAL_CV_LIGHT_TOKENS.surface,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 3,
    marginBottom: 4,
  },
  roleWrap: {
    marginBottom: 6,
  },
  roleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginTop: 3,
  },
  roleTitle: {
    fontFamily: 'Helvetica-Bold',
    fontSize: 9.5,
    color: SIGNAL_CV_LIGHT_TOKENS.ink,
  },
  roleMeta: {
    fontSize: 8.3,
    color: SIGNAL_CV_LIGHT_TOKENS.muted,
  },
  bullet: {
    marginLeft: 10,
    marginTop: 2,
    color: SIGNAL_CV_LIGHT_TOKENS.ink,
  },
  mutedBlock: {
    fontSize: 8.3,
    color: SIGNAL_CV_LIGHT_TOKENS.muted,
    marginTop: 4,
  },
});

function SignalAtsCvDocument({ tailored }: { tailored: TailoredCvOutput }) {
  const clean = sanitizeTailoredCv(tailored);
  const c = VERIFIED_FACTS.candidate;
  const roles = resolveExportRoles(clean);

  return (
    <Document title={`${c.fullName} - ${clean.tailoredHeadline}`}>
      <Page size="A4" style={styles.page}>
        <View style={styles.headerBlock}>
          <Text style={styles.name}>{c.fullName}</Text>
          <Text style={styles.headline}>{clean.tailoredHeadline}</Text>
          <Text style={styles.contact}>
            {c.location} | {c.phone} | {c.email} |{' '}
            <Link src={c.linkedin} style={styles.link}>
              LinkedIn
            </Link>{' '}
            |{' '}
            <Link src={c.portfolioUrl} style={styles.link}>
              {c.portfolioLabel}
            </Link>
          </Text>
        </View>

        <Text style={styles.sectionLabel}>Profile</Text>
        <Text>{clean.tailoredSummary}</Text>

        <Text style={styles.sectionLabel}>Core Competencies</Text>
        <View style={styles.skillsSurface}>
          <Text>{clean.prioritizedSkills.join(' | ')}</Text>
        </View>

        <Text style={styles.sectionLabel}>Professional Experience</Text>
        {roles.map((role) => (
          <View key={role.id} style={styles.roleWrap} wrap={false}>
            <View style={styles.roleHeader}>
              <Text style={styles.roleTitle}>
                {role.title} - {role.company}
              </Text>
              <Text style={styles.roleMeta}>
                {role.location} | {role.period}
              </Text>
            </View>
            {role.bullets.map((b, i) => (
              <Text key={i} style={styles.bullet}>
                - {b}
              </Text>
            ))}
          </View>
        ))}
        <Text style={styles.mutedBlock}>{stripEmEnDashes(VERIFIED_FACTS.roles.earlier_summary)}</Text>

        <Text style={styles.sectionLabel}>Systems Architecture &amp; Technical Projects</Text>
        {clean.selectedProjects.map((pid) => {
          const proj = VERIFIED_FACTS.projects[pid];
          return (
            <View key={proj.id} style={styles.roleWrap} wrap={false}>
              <Text style={styles.roleTitle}>
                {stripEmEnDashes(proj.name)} ({proj.role})
              </Text>
              {proj.verifiedFacts.map((fact, idx) => (
                <Text key={idx} style={styles.bullet}>
                  - {stripEmEnDashes(fact)}
                </Text>
              ))}
            </View>
          );
        })}

        <View style={styles.hairlineRule} />
        <Text style={styles.sectionLabel}>Certifications, Education &amp; Languages</Text>
        <Text>
          Certifications: {VERIFIED_FACTS.certifications.map((cert) => `${cert.name} (${cert.date})`).join(' | ')}
        </Text>
        <Text>
          Education: {VERIFIED_FACTS.education[0].credential} - {VERIFIED_FACTS.education[0].institution} ({VERIFIED_FACTS.education[0].year})
        </Text>
        <Text>
          Languages: {VERIFIED_FACTS.languages.map((l) => `${l.language} (${l.level})`).join(' | ')}
        </Text>
      </Page>
    </Document>
  );
}

export async function exportCvToPdfBuffer(tailored: TailoredCvOutput): Promise<Buffer> {
  return renderToBuffer(<SignalAtsCvDocument tailored={tailored} />);
}
