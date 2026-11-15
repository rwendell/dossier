import { describe, expect, it } from 'vitest';
import { CareerSchema } from '../src/career/schema.js';
import type { Job } from '../src/job/types.js';
import { buildProposalPrompt } from '../src/proposal/prompt.js';
import {
  buildBulletPrompt,
  buildGapPrompt,
  buildTailorPrompt,
} from '../src/resume/prompt.js';
import {
  buildProposalSettings,
  FreelanceConfigSchema,
} from '../src/upwork/settings.js';

const career = CareerSchema.parse({
  roles: [
    {
      id: 'example',
      company: 'Example Co',
      position: 'Engineer',
      achievements: [{ id: 'example-delivery', text: 'Built a system.' }],
    },
  ],
});

const job: Job = {
  title: 'Engineer',
  company: 'Acme',
  url: '',
  body: 'Build a TypeScript system.',
  source: 'test',
  details: {},
};

const settings = buildProposalSettings(
  FreelanceConfigSchema.parse({}),
  {},
  null,
);

describe('proposal prompt', () => {
  it('includes a tailored resume and trace when present', () => {
    const prompt = buildProposalPrompt({
      career,
      job,
      slug: 'acme-engineer',
      candidates: [],
      profile: null,
      client: '',
      hint: '',
      settings,
      questions: [],
      requiredOpening: '',
      resume: { basics: { name: 'Ryan W.' } },
      trace: { bullets: [] },
    });
    expect(prompt).toContain('<tailored_resume>');
    expect(prompt).toContain('<resume_trace>');
  });

  it('omits resume sections when no tailored resume exists', () => {
    const prompt = buildProposalPrompt({
      career,
      job,
      slug: 'acme-engineer',
      candidates: [],
      profile: null,
      client: '',
      hint: '',
      settings,
      questions: [],
      requiredOpening: '',
    });
    expect(prompt).not.toContain('</tailored_resume>');
    expect(prompt).not.toContain('</resume_trace>');
  });
});

describe('gap prompt', () => {
  it('asks for requirements and gaps without resume content', () => {
    const prompt = buildGapPrompt({
      career,
      job,
      slug: 'acme-engineer',
      candidates: [],
    });
    expect(prompt).toContain('<job_description>');
    expect(prompt).toContain('<career>');
    expect(prompt).toContain('requirements');
    expect(prompt).not.toContain('<tailored_resume>');
  });
});

describe('bullet prompt', () => {
  it('uses the user description and target context', () => {
    const prompt = buildBulletPrompt({
      career,
      job,
      items: [
        {
          index: 0,
          requirement: 'Familiarity with Selenium',
          target: 'role:example',
          description: 'Used Selenium to check the login flow',
          context: { company: 'Example Co' },
        },
      ],
    });
    expect(prompt).toContain('<items>');
    expect(prompt).toContain('Used Selenium to check the login flow');
    expect(prompt).toContain('not wording to copy');
    expect(prompt).not.toContain('<tailored_resume>');
  });
});

describe('tailor prompt', () => {
  it('surfaces the manual project ranking', () => {
    const preferred = CareerSchema.parse({
      ...career,
      preferredProjects: ['meal-planner'],
    });
    const prompt = buildTailorPrompt({
      career: preferred,
      job,
      slug: 'acme-engineer',
      candidates: [],
    });
    expect(prompt).toContain('<project_preferences>');
    expect(prompt).toContain('meal-planner');
  });

  it('includes confirmed facts and user evidence instructions', () => {
    const confirmed = CareerSchema.parse({
      ...career,
      confirmed: [
        {
          id: 'python',
          text: 'Python',
          skills: ['python'],
        },
      ],
    });
    const prompt = buildTailorPrompt({
      career: confirmed,
      job,
      slug: 'acme-engineer',
      candidates: [],
    });
    expect(prompt).toContain('<confirmed_facts>');
    expect(prompt).toContain('user:');
    expect(prompt).toContain('id: python');
    expect(prompt).toContain('target: skills');
  });

  it('omits facts already merged into the fact bank', () => {
    const merged = CareerSchema.parse({
      ...career,
      confirmed: [
        {
          id: 'oauth',
          text: 'Implemented OAuth2',
          merged: true,
        },
      ],
    });
    const prompt = buildTailorPrompt({
      career: merged,
      job,
      slug: 'acme-engineer',
      candidates: [],
    });
    expect(prompt).not.toContain('<confirmed_facts>');
    expect(prompt).not.toContain('Implemented OAuth2');
  });

  it('omits acknowledged gaps from the prompt', () => {
    const acknowledged = CareerSchema.parse({
      ...career,
      confirmed: [
        {
          id: 'web-development',
          text: 'Understanding of web development principles',
          target: 'acknowledged',
        },
      ],
    });
    const prompt = buildTailorPrompt({
      career: acknowledged,
      job,
      slug: 'acme-engineer',
      candidates: [],
    });
    expect(prompt).not.toContain('<confirmed_facts>');
    expect(prompt).not.toContain('Understanding of web development principles');
  });

  it('tells the tailor not to report gaps for a generic resume', () => {
    const prompt = buildTailorPrompt({
      career,
      job: {
        ...job,
        title: 'Software Engineer',
        company: '',
        body: 'Build a general-purpose resume.',
        source: 'generic',
      },
      slug: 'generic',
      candidates: [],
    });
    expect(prompt).toContain(
      'Do not analyze job requirements or report gaps',
    );
  });
});
