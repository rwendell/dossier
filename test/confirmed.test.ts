import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CareerSchema } from '../src/career/schema.js';
import {
  addConfirmedGaps,
  applyConfirmedTargets,
  attachConfirmedFacts,
  confirmedGapResolved,
  filterUnresolvedGaps,
  loadConfirmedFacts,
} from '../src/evidence/confirmed.js';
import { ensureConfirmedSkills } from '../src/resume/skills.js';
import { buildEvidenceMap } from '../src/evidence/verify.js';
import { activeConfirmedFacts } from '../src/prompt/shared.js';

describe('confirmed facts', () => {
  it('saves selected gaps, deduplicates, and loads them again', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dossier-confirmed-'));
    const path = join(dir, 'confirmed-facts.json');
    try {
      const first = addConfirmedGaps(
        [
          { text: 'Python', target: 'skills' },
          {
            text: 'AI assistants such as Gemini and Windsurf',
            target: 'role:northern-trust',
          },
        ],
        { path, job: 'acme-engineer', now: new Date('2026-11-13T00:00:00Z') },
      );
      expect(first.added).toHaveLength(2);
      expect(first.added[0]?.id).toBe('python');
      expect(first.added[0]?.skills).toContain('python');
      expect(first.added[0]?.target).toBe('skills');
      expect(first.added[0]?.requirement).toBe('Python');
      expect(first.added[1]?.target).toBe('role:northern-trust');
      expect(first.added[0]?.job).toBe('acme-engineer');

      const second = addConfirmedGaps(['Python', 'Windsurf'], {
        path,
        job: 'other-role',
        now: new Date('2026-11-14T00:00:00Z'),
      });
      expect(second.added).toHaveLength(1);
      expect(second.facts).toHaveLength(3);
      expect(loadConfirmedFacts(path)).toHaveLength(3);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('stores a rewritten claim separately from the job requirement', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dossier-confirmed-'));
    const path = join(dir, 'confirmed-facts.json');
    try {
      const result = addConfirmedGaps(
        [
          {
            text: 'Drove ambiguous integration work forward and made the call on scope.',
            requirement:
              'High agency: sets direction, makes judgment calls, and drives projects forward without perfect clarity',
            description:
              'Led an integration with an unclear owner and made the scope call myself.',
            target: 'role:northern-trust',
          },
        ],
        { path },
      );
      expect(result.added[0]?.text).toBe(
        'Drove ambiguous integration work forward and made the call on scope.',
      );
      expect(result.added[0]?.requirement).toContain('High agency:');
      expect(result.added[0]?.description).toContain('unclear owner');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('treats an internal note as an acknowledgement', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dossier-confirmed-'));
    const path = join(dir, 'confirmed-facts.json');
    try {
      const result = addConfirmedGaps(
        [
          {
            text: 'I want this under the summary section',
            requirement: 'Strong communication skills',
            target: 'role:northern-trust',
          },
        ],
        { path },
      );
      expect(result.added[0]?.target).toBe('acknowledged');
      expect(result.added[0]?.text).toBe('Strong communication skills');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('records a skip answer as an acknowledgement, not a claim', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dossier-confirmed-'));
    const path = join(dir, 'confirmed-facts.json');
    try {
      const result = addConfirmedGaps(
        [
          {
            text: 'It was a frontend dev role, we can skip adding this one as an actual bullet',
            requirement:
              'Understanding of web development principles and basic web infrastructure (HTTP/HTTPS, headers, cookies, DNS)',
            description:
              'It was a frontend dev role, we can skip adding this one as an actual bullet',
            target: 'role:blubracket',
          },
        ],
        { path },
      );
      expect(result.added[0]?.target).toBe('acknowledged');
      expect(result.added[0]?.text).toContain('Understanding of web development');
      expect(result.added[0]?.skills).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps a stored note out of role bullets and prompts', () => {
    const career = CareerSchema.parse({
      roles: [{ id: 'blubracket', company: 'BluBracket' }],
    });
    attachConfirmedFacts(career, [
      {
        id: 'frontend-role',
        text: 'I want this under the summary section',
        requirement:
          'Understanding of web development principles and basic web infrastructure',
        description:
          'It was a frontend dev role, we can skip adding this one as an actual bullet',
        skills: ['frontend'],
        target: 'role:blubracket',
        source: 'user-confirmed',
      },
    ]);
    applyConfirmedTargets(career);

    expect(career.roles[0]?.achievements).toEqual([]);
    expect(activeConfirmedFacts(career)).toEqual([]);
    expect(
      confirmedGapResolved(
        'Understanding of web development principles and basic web infrastructure',
        career.confirmed,
      ),
    ).toBe(true);
  });

  it('keeps plural-voice claims as claims', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dossier-confirmed-'));
    const path = join(dir, 'confirmed-facts.json');
    try {
      const result = addConfirmedGaps(
        [
          {
            text: 'We migrated the platform to Azure',
            target: 'role:northern-trust',
          },
        ],
        { path },
      );
      expect(result.added[0]?.target).toBe('role:northern-trust');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('stores a justification for acknowledged proposal gaps', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dossier-confirmed-'));
    const path = join(dir, 'confirmed-facts.json');
    try {
      const result = addConfirmedGaps(
        [
          {
            text: 'Next.js with the App Router',
            target: 'acknowledged',
            justification:
              'React experience is documented, but App Router is adjacent rather than direct.',
          },
        ],
        { path, job: 'nextjs-supabase' },
      );
      expect(result.added[0]?.target).toBe('acknowledged');
      expect(result.added[0]?.justification).toContain('App Router');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('uses the skill keywords supplied by the picker', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dossier-confirmed-'));
    const path = join(dir, 'confirmed-facts.json');
    try {
      const result = addConfirmedGaps(
        [
          {
            text: 'Microsoft Office (Word, Excel, PowerPoint) proficiency',
            target: 'skills',
            skills: ['Microsoft Office', 'Excel', 'PowerPoint'],
          },
        ],
        { path },
      );
      expect(result.added[0]?.skills).toEqual([
        'Microsoft Office',
        'Excel',
        'PowerPoint',
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('filters gaps already covered by confirmed facts', () => {
    const facts = [
      {
        id: 'python',
        text: 'Python',
        skills: ['python'],
        target: 'skills',
        source: 'user-confirmed' as const,
      },
      {
        id: 'ai-assistants',
        text: 'AI assistants such as Gemini and Windsurf',
        skills: ['gemini', 'windsurf', 'assistants'],
        target: 'skills',
        source: 'user-confirmed' as const,
      },
    ];

    expect(confirmedGapResolved('Python', facts)).toBe(true);
    expect(
      confirmedGapResolved('AI assistants such as Gemini and Windsurf', facts),
    ).toBe(true);
    expect(filterUnresolvedGaps(['Python', 'AWS', 'Google Cloud'], facts)).toEqual(
      ['AWS', 'Google Cloud'],
    );
    expect(
      filterUnresolvedGaps(
        ['Experience building developer tools', 'Distributed systems', 'AWS'],
        facts,
        [{ terms: ['Developer Tools', 'Distributed Systems'] }],
      ),
    ).toEqual(['AWS']);
  });

  it('filters acknowledged gaps without turning them into claims', () => {
    const facts = [
      {
        id: 'web-development',
        text: 'Understanding of web development principles and basic web infrastructure',
        skills: [],
        target: 'acknowledged',
        source: 'user-confirmed' as const,
      },
    ];

    expect(
      filterUnresolvedGaps(
        [
          'Understanding of web development principles and basic web infrastructure',
          'SparkSQL and Databricks experience',
        ],
        facts,
      ),
    ).toEqual(['SparkSQL and Databricks experience']);
    expect(buildEvidenceMap(CareerSchema.parse({ confirmed: facts })).has('user:web-development')).toBe(false);
  });

  it('merges confirmed facts into the career fact bank as user evidence', () => {
    const career = CareerSchema.parse({});
    attachConfirmedFacts(career, [
      {
        id: 'python',
        text: 'Python',
        skills: ['python'],
        target: 'skills',
        source: 'user-confirmed',
      },
    ]);

    expect(career.confirmed).toHaveLength(1);
    expect(buildEvidenceMap(career).get('user:python')).toContain('Python');
  });

  it('injects role and project targets into the fact bank', () => {
    const career = CareerSchema.parse({
      roles: [
        {
          id: 'northern-trust',
          company: 'Northern Trust',
          startDate: '2022-01',
        },
      ],
      projects: [{ id: 'meal-planner', name: 'Meal Planner' }],
    });
    attachConfirmedFacts(career, [
      {
        id: 'gemini',
        text: 'Used Gemini for debugging',
        skills: ['gemini'],
        target: 'role:northern-trust',
        source: 'user-confirmed',
      },
      {
        id: 'docs',
        text: 'Automated document generation',
        skills: ['automation'],
        target: 'project:meal-planner',
        source: 'user-confirmed',
      },
    ]);

    applyConfirmedTargets(career);

    expect(career.roles[0]?.achievements[0]?.id).toBe('confirmed:gemini');
    expect(career.projects[0]?.highlights[0]?.id).toBe('confirmed:docs');
  });

  it('does not inject facts already merged into the fact bank', () => {
    const career = CareerSchema.parse({
      projects: [{ id: 'meal-planner', name: 'Meal Planner' }],
    });
    attachConfirmedFacts(career, [
      {
        id: 'oauth',
        text: 'Implemented OAuth2',
        skills: [],
        target: 'project:meal-planner',
        merged: true,
        source: 'user-confirmed',
      },
    ]);

    applyConfirmedTargets(career);

    expect(career.projects[0]?.highlights).toEqual([]);
  });

  it('adds confirmed skills to the resume skill groups', () => {
    const career = CareerSchema.parse({
      confirmed: [
        {
          id: 'gemini',
          text: 'AI assistants such as Gemini and Windsurf',
          skills: ['gemini', 'windsurf'],
          target: 'skills',
        },
      ],
    });
    const resume = {
      skills: [{ name: 'Tools & Practices', keywords: ['Git'] }],
    };

    const added = ensureConfirmedSkills(resume, career);
    expect(added).toEqual(['Gemini', 'Windsurf']);
    expect(resume.skills[0]?.keywords).toEqual(['Git', 'Gemini', 'Windsurf']);
  });

  it('does not add confirmed skills that are excluded', () => {
    const career = CareerSchema.parse({
      skillExclude: ['python'],
      confirmed: [
        {
          id: 'python',
          text: 'Python',
          skills: ['python'],
          target: 'skills',
        },
      ],
    });
    const resume = {
      skills: [{ name: 'Languages & Frameworks', keywords: ['TypeScript'] }],
    };

    expect(ensureConfirmedSkills(resume, career)).toEqual([]);
    expect(resume.skills[0]?.keywords).toEqual(['TypeScript']);
  });
});
