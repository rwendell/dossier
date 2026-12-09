import type { Resume, Trace } from './types.js';

export interface AuditFinding {
  path?: string;
  severity?: string;
  issue?: string;
  fix?: string;
}

export interface AuditDraft {
  findings?: AuditFinding[];
  resume?: Resume;
  trace?: Trace;
}

const SECTION =
  /^(work|projects|skills|education)\[(\d+)\](?:\.(\w+))?(?:\[(\d+)\])?$/;

/** Human-readable location for a finding path, e.g. "BluBracket · highlight 1". */
export function findingLocation(
  path: string | undefined,
  resume: Resume,
): string {
  const value = String(path ?? '').trim();
  if (!value) return '';
  if (value === 'basics.summary') return 'Summary';
  if (value === 'basics.label') return 'Headline';
  if (value.startsWith('basics.')) return 'Header';

  const trace = /^resume_trace\.requirements\[(\d+)\]$/.exec(value);
  if (trace) return `Evidence map · requirement ${Number(trace[1]) + 1}`;
  if (value.startsWith('resume_trace')) return 'Evidence map';

  const match = SECTION.exec(value);
  if (!match) return value;
  const [, section, indexText, field, itemText] = match;
  const index = Number(indexText);

  let name: string;
  switch (section) {
    case 'work':
      name = resume.work?.[index]?.name ?? `Role ${index + 1}`;
      break;
    case 'projects':
      name = resume.projects?.[index]?.name ?? `Project ${index + 1}`;
      break;
    case 'skills':
      name = resume.skills?.[index]?.name ?? `Skill group ${index + 1}`;
      break;
    default:
      name = resume.education?.[index]?.institution ?? `Education ${index + 1}`;
  }

  let label = field ?? '';
  if (field === 'highlights') label = `highlight ${Number(itemText) + 1}`;
  else if (field === 'keywords') label = 'skills';
  else if (field === 'label') label = 'headline';
  return label ? `${name} · ${label}` : name;
}
