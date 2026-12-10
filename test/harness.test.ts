import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  getHarnessAdapter,
  resolveHarness,
  setCliHarness,
} from '../src/llm/harness.js';

const originalHarness = process.env.DOSSIER_HARNESS;

beforeEach(() => {
  setCliHarness(undefined);
  delete process.env.DOSSIER_HARNESS;
});

afterEach(() => {
  setCliHarness(undefined);
  if (originalHarness === undefined) delete process.env.DOSSIER_HARNESS;
  else process.env.DOSSIER_HARNESS = originalHarness;
});

describe('harness selection', () => {
  it('defaults to direct', () => {
    expect(resolveHarness()).toBe('direct');
  });

  it('reads DOSSIER_HARNESS', () => {
    process.env.DOSSIER_HARNESS = 'pi';
    expect(resolveHarness()).toBe('pi');
  });

  it('lets the CLI selection win over the environment', () => {
    process.env.DOSSIER_HARNESS = 'pi';
    setCliHarness('opencode');
    expect(resolveHarness()).toBe('opencode');
  });

  it('accepts explicit values and aliases', () => {
    expect(resolveHarness('direct')).toBe('direct');
    expect(resolveHarness('api')).toBe('direct');
    expect(resolveHarness('pi')).toBe('pi');
    expect(resolveHarness('oc')).toBe('opencode');
    expect(resolveHarness('opencode')).toBe('opencode');
  });

  it('rejects unknown harnesses', () => {
    expect(() => resolveHarness('claude')).toThrow(/Unknown harness/);
  });

  it('exposes one adapter per harness', () => {
    expect(getHarnessAdapter('direct').name).toBe('direct');
    expect(getHarnessAdapter('opencode').name).toBe('opencode');
    expect(getHarnessAdapter('pi').name).toBe('pi');
  });
});
