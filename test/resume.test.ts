import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CareerSchema } from '../src/career/schema.js';
import { buildExperienceYears } from '../src/evidence/verify.js';
import {
  appendAchievement,
  collectUnusedAchievements,
  trimResume,
} from '../src/resume/one-page.js';
import { findTailoredResume } from '../src/resume/find.js';
import {
  fillProjectBulletTrace,
  hasTraceCoverage,
  normalizeTraceEvidence,
} from '../src/resume/trace.js';
import type { Resume, Trace } from '../src/resume/types.js';
import { verifyTailoredResume } from '../src/resume/verify.js';

const career = CareerSchema.parse({
  basics: {
    name: 'Ryan W.',
    label: 'Software Engineer',
    email: 'ryan@example.com',
    location: { city: 'Chicago', countryCode: 'US' },
  },
  roles: [
    {
      id: 'example',
      company: 'Example Co',
      position: 'Engineer',
      startDate: '2022-01',
      endDate: '2026-01',
      achievements: [
        {
          id: 'example-delivery',
          text: 'Built a production system handling 2.5M daily transactions.',
          strength: 5,
        },
        {
          id: 'example-docs',
          text: 'Wrote system specifications and troubleshooting guides.',
          strength: 3,
        },
      ],
    },
  ],
  projects: [
    {
      id: 'meal-planner',
      name: 'Meal Planner',
      repo: 'rwendell/meal-planner',
      description: 'A multi-user TypeScript application.',
      highlights: [
        {
          id: 'meal-multiuser',
          text: 'Built authentication and real-time shared data.',
        },
      ],
    },
  ],
});

const resume: Resume = {
  $schema:
    'https://raw.githubusercontent.com/jsonresume/resume-schema/master/schema.json',
  basics: {
    name: 'Ryan W.',
    label: 'Software Engineer',
    email: 'ryan@example.com',
    summary: 'Built a production system handling 2.5M daily transactions.',
    location: { city: 'Chicago', countryCode: 'US' },
  },
  work: [
    {
      name: 'Example Co',
      position: 'Engineer',
      startDate: '2022-01',
      endDate: '2026-01',
      highlights: [
        'Built a production system handling 2.5M daily transactions.',
      ],
    },
  ],
  projects: [
    {
      name: 'Meal Planner',
      description: 'A multi-user TypeScript application.',
      highlights: ['Built authentication and real-time shared data.'],
    },
  ],
  skills: [{ name: 'Skills', keywords: ['TypeScript', 'SQL'] }],
};

const trace: Trace = {
  summary_evidence: ['example-delivery'],
  bullets: [
    {
      path: 'work[0].highlights[0]',
      evidence: ['example-delivery'],
    },
    {
      path: 'projects[0].highlights[0]',
      evidence: ['meal-multiuser'],
    },
  ],
  projects: [{ name: 'Meal Planner', evidence: ['meal-multiuser'] }],
  gaps: ['No Kubernetes experience in the fact bank.'],
};

describe('resume trace and one-page helpers', () => {
  it('checks trace coverage for work and project highlights', () => {
    expect(hasTraceCoverage(resume, trace)).toBe(true);
    expect(
      hasTraceCoverage(resume, { ...trace, bullets: [] }),
    ).toBe(false);
  });

  it('fills missing project highlight trace entries', () => {
    const draft = {
      resume: structuredClone(resume),
      trace: {
        ...structuredClone(trace),
        bullets: [trace.bullets![0]!],
      },
    };
    expect(hasTraceCoverage(draft.resume, draft.trace)).toBe(false);
    expect(fillProjectBulletTrace(draft)).toBe(true);
    expect(draft.trace.bullets).toHaveLength(2);
    expect(draft.trace.bullets?.[1]?.evidence).toEqual(['meal-multiuser']);
    expect(hasTraceCoverage(draft.resume, draft.trace)).toBe(true);
  });

  it('normalizes project and candidate names in trace evidence', () => {
    const draft = {
      resume: structuredClone(resume),
      trace: {
        summary_evidence: ['Meal Planner'],
        bullets: [
          {
            path: 'projects[0].highlights[0]',
            evidence: ['SlippiOS'],
          },
        ],
        projects: [
          {
            name: 'Meal Planner',
            evidence: ['meal-planner'],
          },
        ],
      },
    };

    expect(
      normalizeTraceEvidence(draft, career, [
        { name: 'SlippiOS', evidence: 'github:SlippiOS/SlippiOS' },
      ]),
    ).toBe(true);
    expect(draft.trace.summary_evidence).toEqual(['project:meal-planner']);
    expect(draft.trace.bullets[0]?.evidence).toEqual([
      'github:SlippiOS/SlippiOS',
    ]);
    expect(draft.trace.projects[0]?.evidence).toEqual([
      'project:meal-planner',
    ]);
  });

  it('expands a truncated user-confirmed evidence id', () => {
    const withConfirmed = CareerSchema.parse({
      ...career,
      confirmed: [
        {
          id: 'converted-on-prem-cloud-solutions-to-azure-as-pa',
          text: 'Converted on-prem cloud solutions to Azure.',
          target: 'role:example',
        },
      ],
    });
    const draft = {
      resume: structuredClone(resume),
      trace: {
        summary_evidence: [],
        bullets: [
          {
            path: 'work[0].highlights[0]',
            evidence: ['user:converted-on-prem-cloud-solutions-to-az'],
          },
        ],
        projects: [],
      },
    };

    expect(normalizeTraceEvidence(draft, withConfirmed)).toBe(true);
    expect(draft.trace.bullets[0]?.evidence).toEqual([
      'user:converted-on-prem-cloud-solutions-to-azure-as-pa',
    ]);
  });

  it('expands a user-confirmed evidence id with a dropped word', () => {
    const withConfirmed = CareerSchema.parse({
      ...career,
      confirmed: [
        {
          id: 'converted-on-prem-cloud-solutions-to-azure-as-pa',
          text: 'Converted on-prem cloud solutions to Azure.',
          target: 'role:example',
        },
      ],
    });
    const draft = {
      resume: structuredClone(resume),
      trace: {
        summary_evidence: [],
        bullets: [
          {
            path: 'work[0].highlights[0]',
            evidence: ['user:converted-on-prem-solutions-to-azure-as-pa'],
          },
        ],
        projects: [],
      },
    };

    expect(normalizeTraceEvidence(draft, withConfirmed)).toBe(true);
    expect(draft.trace.bullets[0]?.evidence).toEqual([
      'user:converted-on-prem-cloud-solutions-to-azure-as-pa',
    ]);
  });

  it('trims highlights, projects, skills, and trace entries', () => {
    const draft: Resume = {
      ...structuredClone(resume),
      work: [
        {
          ...resume.work![0]!,
          highlights: ['one', 'two', 'three', 'four', 'five', 'six', 'seven'],
        },
      ],
      projects: [
        ...Array.from({ length: 4 }, (_, index) => ({
          name: `Project ${index}`,
          highlights: ['x'],
        })),
      ],
      skills: [
        { name: 'Skills', keywords: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] },
      ],
    };
    const draftTrace: Trace = {
      bullets: [
        ...Array.from({ length: 7 }, (_, index) => ({
          path: `work[0].highlights[${index}]`,
          evidence: ['example-delivery'],
        })),
      ],
      projects: Array.from({ length: 4 }, (_, index) => ({
        name: `Project ${index}`,
      })),
    };

    expect(trimResume(draft, draftTrace, 0)).toBe(true);
    expect(draft.work![0]!.highlights).toHaveLength(6);
    expect(draft.projects).toHaveLength(3);
    expect(draft.skills![0]!.keywords).toHaveLength(7);
    expect(draftTrace.bullets).toHaveLength(6);
  });

  it('keeps decimals intact when shortening the summary', () => {
    const draft: Resume = {
      ...structuredClone(resume),
      basics: {
        ...resume.basics,
        summary:
          'Full-stack engineer handling 2.5M daily transactions. Second sentence here. Third sentence.',
      },
    };
    const draftTrace: Trace = { bullets: [] };

    expect(trimResume(draft, draftTrace, 3)).toBe(true);
    expect(draft.basics?.summary).toBe(
      'Full-stack engineer handling 2.5M daily transactions. Second sentence here.',
    );
  });

  it('finds unused achievements by strength', () => {
    const unused = collectUnusedAchievements(career, trace);
    expect(unused).toHaveLength(1);
    expect(unused[0]?.achievement.id).toBe('example-docs');
  });

  it('skips a fill achievement the role already covers', () => {
    const draft: Resume = {
      work: [
        {
          name: 'Example Co',
          highlights: [
            'Implemented Jest and Cypress testing suites, including real-time browser tests, to improve feature reliability and UI performance across staging and production.',
          ],
        },
      ],
    };
    const draftTrace: Trace = {
      bullets: [
        { path: 'work[0].highlights[0]', evidence: ['example-delivery'] },
      ],
    };
    const role = career.roles[0]!;

    expect(
      appendAchievement(draft, draftTrace, {
        role,
        achievement: {
          id: 'example-cypress',
          text: 'Wrote real-time browser tests using Cypress, ensuring end-to-end application stability',
        },
      }),
    ).toBeNull();
    expect(draft.work![0]!.highlights).toHaveLength(1);

    expect(
      appendAchievement(draft, draftTrace, {
        role,
        achievement: {
          id: 'example-docs',
          text: 'Produced maintenance guides and troubleshooting documentation for support handoffs',
        },
      }),
    ).toEqual({ index: 0, path: 'work[0].highlights[1]' });
    expect(draft.work![0]!.highlights).toHaveLength(2);
  });
});

describe('tailored resume verification', () => {
  it('finds a tailored resume by slug', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dossier-resume-'));
    try {
      writeFileSync(join(dir, 'resume-acme.json'), JSON.stringify(resume));
      writeFileSync(join(dir, 'resume-acme.trace.json'), JSON.stringify(trace));
      const found = findTailoredResume('acme', dir);
      expect(found?.resume.basics?.name).toBe('Ryan W.');
      expect(found?.trace?.bullets).toHaveLength(2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('accepts a schema-valid, grounded resume and trace', async () => {
    const result = await verifyTailoredResume({
      resume,
      trace,
      career,
    });
    expect(result.errors).toEqual([]);
  });

  it('warns about repeated verb families on the final pass', async () => {
    const result = await verifyTailoredResume({
      resume,
      trace,
      career,
    });
    expect(result.warnings).toContain(
      'repeated verb family "build" appears 3 times; use a different verb or wording',
    );
  });

  it('can skip style warnings on the first draft pass', async () => {
    const result = await verifyTailoredResume({
      resume,
      trace,
      career,
      checkStyle: false,
    });
    expect(result.errors).toEqual([]);
    expect(
      result.warnings.some((warning) => warning.includes('repeated verb family')),
    ).toBe(false);
  });

  it('rejects a company that is not in the fact bank', async () => {
    const result = await verifyTailoredResume({
      resume: {
        ...resume,
        work: [{ ...resume.work![0]!, name: 'Fake Co' }],
      },
      trace,
      career,
    });
    expect(result.errors).toContain(
      'work[0] company "Fake Co" is not in the career fact bank',
    );
  });

  it('rejects a highlight without a trace bullet', async () => {
    const result = await verifyTailoredResume({
      resume,
      trace: { ...trace, bullets: [] },
      career,
    });
    expect(result.errors).toContain(
      'work[0].highlights[0] has no trace bullet',
    );
  });

  it('accepts a project name in summary evidence', async () => {
    const result = await verifyTailoredResume({
      resume: {
        ...resume,
        basics: {
          ...resume.basics,
          summary: 'Built authentication and real-time shared data.',
        },
      },
      trace: { ...trace, summary_evidence: ['Meal Planner'] },
      career,
    });
    expect(result.errors).toEqual([]);
  });

  it('accepts user-confirmed evidence in a resume', async () => {
    const withConfirmed = CareerSchema.parse({
      ...career,
      confirmed: [
        {
          id: 'python',
          text: 'Python',
          skills: ['python'],
        },
      ],
    });
    const result = await verifyTailoredResume({
      resume: {
        ...resume,
        basics: {
          ...resume.basics,
          summary: 'Used Python for automation.',
        },
        work: [
          {
            ...resume.work![0]!,
            highlights: ['Used Python for automation.'],
          },
        ],
      },
      trace: {
        ...trace,
        summary_evidence: ['user:python'],
        bullets: [
          { path: 'work[0].highlights[0]', evidence: ['user:python'] },
          trace.bullets![1]!,
        ],
      },
      career: withConfirmed,
    });
    expect(result.errors).toEqual([]);
  });

  it('rejects a role-targeted fact used in the wrong role', async () => {
    const withTarget = CareerSchema.parse({
      ...career,
      confirmed: [
        {
          id: 'python',
          text: 'Python',
          skills: ['python'],
          target: 'role:other',
        },
      ],
    });
    const result = await verifyTailoredResume({
      resume: {
        ...resume,
        work: [
          {
            ...resume.work![0]!,
            highlights: ['Used Python for automation.'],
          },
        ],
      },
      trace: {
        ...trace,
        bullets: [
          { path: 'work[0].highlights[0]', evidence: ['user:python'] },
          trace.bullets![1]!,
        ],
      },
      career: withTarget,
    });
    expect(result.errors).toContain(
      'work[0].highlights[0] cites user-confirmed fact "python" targeted at role:other, not role:example',
    );
  });

  it('accepts total years of experience implied by the role dates', async () => {
    const result = await verifyTailoredResume({
      resume: {
        ...resume,
        basics: {
          ...resume.basics,
          summary:
            'Software engineer with 4+ years delivering production systems.',
        },
      },
      trace,
      career,
    });
    expect(result.errors).toEqual([]);
  });

  it('rejects a duration longer than the role dates support', async () => {
    const result = await verifyTailoredResume({
      resume: {
        ...resume,
        basics: {
          ...resume.basics,
          summary:
            'Software engineer with 5+ years delivering production systems.',
        },
      },
      trace,
      career,
    });
    expect(result.errors).toContain(
      'basics.summary claims 5 years of experience, but the role dates round to 4 years',
    );
  });

  it('rounds derived experience to the nearest whole year', () => {
    const datedCareer = (startDate: string, endDate: string) =>
      CareerSchema.parse({
        roles: [{ id: 'example', startDate, endDate, achievements: [] }],
      });

    expect(buildExperienceYears(datedCareer('2021-08', '2026-01'))).toBe(5);
    expect(buildExperienceYears(datedCareer('2022-01', '2026-01'))).toBe(4);
  });
});
