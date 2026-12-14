import { describe, expect, test } from 'vitest';

import { type GateFile, namesDeployJob, productionSha, summarize } from '../src/post-deploy-gate.js';

const SHA = 'a'.repeat(40);

describe('productionSha: only a production deploy that went through is checked', () => {
  test('a successful production job gives its commit', () => {
    expect(productionSha([{ name: 'plan', conclusion: 'success' }, { name: `Deploy production (${SHA})`, conclusion: 'success' }])).toBe(SHA);
  });
  test.each([
    ['a failed production deploy', { name: `Deploy production (${SHA})`, conclusion: 'failure' }],
    ['a skipped deploy (the plan found nothing to deploy)', { name: 'Deploy  ()', conclusion: 'skipped' }],
    ['the develop preview', { name: `Deploy develop (${SHA})`, conclusion: 'success' }],
    ['a pull request preview', { name: `Deploy preview (${SHA})`, conclusion: 'success' }],
    ['a name without a full commit', { name: 'Deploy production (abc123)', conclusion: 'success' }],
    ['a cancelled production deploy', { name: `Deploy production (${SHA})`, conclusion: 'cancelled' }],
  ])('%s gives nothing', (_, job) => {
    expect(productionSha([job])).toBe('');
  });
  test('no jobs give nothing', () => {
    expect(productionSha([])).toBe('');
  });
});

const gate = (pass: boolean): GateFile => ({
  target: 'https://x/play/',
  renderer: 'SwiftShader',
  minMatch: 0.3,
  minLeadEach: 0,
  minLeadMean: 0.15,
  meanLead: pass ? 0.5 : 0.1,
  pass,
  rows: [
    { still: 'wake', units: ['0,0', '0,1'], painted: 0.8, turned: 0.28, pass: true },
    { still: 'unit-1-0', units: ['1,0'], painted: pass ? 0.65 : 0.1, turned: pass ? -0.03 : 0.52, pass },
  ],
});

describe('summarize: a run that could not judge is never worded as a pass', () => {
  test('0 is a pass with the numbers', () => {
    const t = summarize(0, gate(true), 'https://x/play/', SHA);
    expect(t).toContain('Painted gate: PASS at aaaaaaaaa');
    expect(t).toContain('| unit-1-0 | 1,0 | 0.65 | -0.03 | pass |');
  });
  test('1 is a fail and names the failing still', () => {
    const t = summarize(1, gate(false), 'https://x/play/');
    expect(t).toContain('Painted gate: FAIL');
    expect(t).toContain('| unit-1-0 | 1,0 | 0.10 | 0.52 | **FAIL** |');
    expect(t).toContain('0.3 or more');
    expect(t).toContain('the stills together by 0.15 or more (the mean lead was 0.10)');
  });
  test('2 says it could not run and holds no pass wording', () => {
    const t = summarize(2, null, 'https://x/play/');
    expect(t).toContain('COULD NOT RUN (this is not a pass)');
    expect(t).not.toContain('PASS');
    expect(t).not.toContain('matches the painted ground');
  });
});

describe('namesDeployJob: a renamed deploy job is noticed, not skipped in silence', () => {
  test('a production, a develop or a skipped deploy job is the name deploy.yml gives', () => {
    expect(namesDeployJob([{ name: 'plan' }, { name: `Deploy production (${SHA})` }])).toBe(true);
    expect(namesDeployJob([{ name: 'plan' }, { name: 'Deploy  ()', conclusion: 'skipped' }])).toBe(true);
  });
  test('the old bare name "deploy" is not it', () => {
    expect(namesDeployJob([{ name: 'plan' }, { name: 'deploy', conclusion: 'skipped' }])).toBe(false);
  });
});
