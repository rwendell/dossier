import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getProjectsDir } from '../src/config/paths.js';

describe('XDG projects directory', () => {
  it('prefers $XDG_PROJECTS_DIR', () => {
    expect(
      getProjectsDir({ XDG_PROJECTS_DIR: '/work/projects' }, '/home/test'),
    ).toBe('/work/projects');
  });

  it('reads user-dirs.dirs and expands $HOME', () => {
    const home = mkdtempSync(join(tmpdir(), 'dossier-projects-'));
    try {
      mkdirSync(join(home, '.config'));
      writeFileSync(
        join(home, '.config', 'user-dirs.dirs'),
        'XDG_PROJECTS_DIR="$HOME/Code"\n',
      );
      expect(getProjectsDir({}, home)).toBe(join(home, 'Code'));
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it('falls back to ~/Projects, keeping legacy ~/projects if that is all that exists', () => {
    const home = mkdtempSync(join(tmpdir(), 'dossier-projects-'));
    try {
      mkdirSync(join(home, 'projects'));
      expect(getProjectsDir({}, home)).toBe(join(home, 'projects'));
      mkdirSync(join(home, 'Projects'));
      expect(getProjectsDir({}, home)).toBe(join(home, 'Projects'));
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});
