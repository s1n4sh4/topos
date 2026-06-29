#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import process from 'node:process';

const manifestPath = getArgValue('--manifest') ?? 'BROWSER_SMOKE_MANIFEST.json';
const resultPath = getArgValue('--result');
const templatePath = getArgValue('--write-template');
const shouldListRequired = process.argv.includes('--list-required');
const shouldPrintTemplate = process.argv.includes('--print-template');
const failures = [];
const passes = [];

function getArgValue(flag) {
  const index = process.argv.indexOf(flag);
  if (index === -1) return null;
  return process.argv[index + 1] ?? null;
}

function pass(message) {
  passes.push(message);
}

function fail(message) {
  failures.push(message);
}

function fileExists(path) {
  return existsSync(path) && statSync(path).isFile();
}

function readText(path) {
  return readFileSync(path, 'utf8');
}

function readJson(path) {
  if (!fileExists(path)) {
    fail(`File missing: ${path}`);
    return null;
  }

  try {
    return JSON.parse(readText(path));
  } catch (error) {
    fail(`${path} is not valid JSON: ${formatError(error)}`);
    return null;
  }
}

function formatError(error) {
  return error instanceof Error ? error.message : String(error);
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value) {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function normalizeEvidenceText(text) {
  return text.replace(/\s+/g, ' ').trim();
}

function containsEvidenceToken(evidenceText, token) {
  return evidenceText.includes(token) || normalizeEvidenceText(evidenceText).includes(normalizeEvidenceText(token));
}

function flattenScenarios(manifest) {
  if (!manifest || !Array.isArray(manifest.suites)) {
    fail(`${manifestPath} must contain suites`);
    return [];
  }

  const scenarios = [];
  for (const [suiteIndex, suite] of manifest.suites.entries()) {
    const suiteLabel = `manifest.suites[${suiteIndex}]`;
    if (!isRecord(suite)) {
      fail(`${suiteLabel} must be an object`);
      continue;
    }

    requireString(suite.id, `${suiteLabel}.id`);
    requireString(suite.phase, `${suiteLabel}.phase`);
    requireString(suite.sourceDocument, `${suiteLabel}.sourceDocument`);

    if (!Array.isArray(suite.scenarios) || suite.scenarios.length === 0) {
      fail(`${suiteLabel}.scenarios must be a non-empty array`);
      continue;
    }

    for (const [scenarioIndex, scenario] of suite.scenarios.entries()) {
      const scenarioLabel = `${suiteLabel}.scenarios[${scenarioIndex}]`;
      if (!isRecord(scenario)) {
        fail(`${scenarioLabel} must be an object`);
        continue;
      }

      const valid = [
        requireString(scenario.id, `${scenarioLabel}.id`),
        requireString(scenario.title, `${scenarioLabel}.title`),
        requireStringArray(scenario.assertions, `${scenarioLabel}.assertions`),
        requireStringArray(scenario.requiredEvidenceTokens, `${scenarioLabel}.requiredEvidenceTokens`),
      ].every(Boolean);
      if (!valid) continue;

      scenarios.push({
        id: scenario.id,
        suiteId: suite.id,
        phase: suite.phase,
        sourceDocument: suite.sourceDocument,
        title: scenario.title,
        assertions: scenario.assertions,
        requiredEvidenceTokens: scenario.requiredEvidenceTokens,
      });
    }
  }

  return scenarios;
}

function getDisplayName(manifest) {
  return typeof manifest?.displayName === 'string' && manifest.displayName.length > 0
    ? manifest.displayName
    : 'Topos browser smoke';
}

function getTemplateWriteLabel(manifest) {
  return typeof manifest?.displayName === 'string' && manifest.displayName.length > 0
    ? `${manifest.displayName} result template`
    : 'browser smoke result template';
}

function validateManifestRuntime(manifest) {
  if (!isRecord(manifest?.runtime)) {
    fail(`${manifestPath} must contain runtime metadata`);
    return;
  }

  requireString(manifest.runtime.devServerUrl, 'manifest.runtime.devServerUrl');

  if (
    manifest.runtime.runnerMode !== undefined &&
    !requireString(manifest.runtime.runnerMode, 'manifest.runtime.runnerMode')
  ) {
    return;
  }
}

function expectedDevServerUrl(manifest) {
  return isRecord(manifest?.runtime) && typeof manifest.runtime.devServerUrl === 'string'
    ? manifest.runtime.devServerUrl
    : null;
}

function expectedRunnerMode(manifest) {
  return isRecord(manifest?.runtime) && typeof manifest.runtime.runnerMode === 'string'
    ? manifest.runtime.runnerMode
    : null;
}

function templateRunnerMode(manifest) {
  return expectedRunnerMode(manifest) ?? 'manual';
}

function validateResultEnvelope(result, manifest) {
  if (!result) return;

  if (result.schemaVersion === 1) {
    pass('result schemaVersion: 1');
  } else {
    fail('result schemaVersion must be 1');
  }

  if (isRecord(result.runner)) {
    pass('result runner metadata present');
    requireString(result.runner.name, 'runner.name');
    requireString(result.runner.mode, 'runner.mode');
    requireString(result.runner.devServerUrl, 'runner.devServerUrl');
    requireString(result.runner.commit, 'runner.commit');
    validateRunnerManifestContract(result.runner, manifest);
  } else {
    fail('result.runner must be an object');
  }

  if (Array.isArray(result.results)) {
    pass('result entries present');
  } else {
    fail('result.results must be an array');
  }
}

function validateRunnerManifestContract(runner, manifest) {
  const devServerUrl = expectedDevServerUrl(manifest);
  if (devServerUrl) {
    if (runner.devServerUrl === devServerUrl) {
      pass(`runner devServerUrl matched manifest: ${devServerUrl}`);
    } else {
      fail(`runner.devServerUrl must match manifest runtime.devServerUrl: ${devServerUrl}`);
    }
  }

  const runnerMode = expectedRunnerMode(manifest);
  if (runnerMode) {
    if (runner.mode === runnerMode) {
      pass(`runner mode matched manifest: ${runnerMode}`);
    } else {
      fail(`runner.mode must match manifest runtime.runnerMode: ${runnerMode}`);
    }
  }
}

function requireString(value, label) {
  if (typeof value === 'string' && value.length > 0) {
    return true;
  }

  fail(`${label} must be a non-empty string`);
  return false;
}

function requireStringArray(value, label) {
  if (isStringArray(value) && value.length > 0) {
    return true;
  }

  fail(`${label} must be a non-empty string array`);
  return false;
}

function validateScenarioCoverage(requiredScenarios, result) {
  if (!result || !Array.isArray(result.results)) return;

  const requiredById = new Map(requiredScenarios.map((scenario) => [scenario.id, scenario]));
  const sourceTextByDocument = new Map();
  const seen = new Set();

  for (const entry of result.results) {
    if (!isRecord(entry)) {
      fail('Each result entry must be an object');
      continue;
    }

    if (!requireString(entry.id, 'result.id')) {
      continue;
    }

    if (seen.has(entry.id)) {
      fail(`Duplicate smoke result: ${entry.id}`);
      continue;
    }
    seen.add(entry.id);

    const required = requiredById.get(entry.id);
    if (!required) {
      fail(`Unknown smoke result: ${entry.id}`);
      continue;
    }

    if (entry.sourceDocument === required.sourceDocument) {
      pass(`source document matched: ${entry.id}`);
    } else {
      fail(`Smoke result sourceDocument must be ${required.sourceDocument}: ${entry.id}`);
    }

    if (entry.status === 'passed') {
      pass(`smoke passed: ${entry.id}`);
    } else {
      fail(`Smoke scenario failed: ${entry.id}`);
    }

    if (isStringArray(entry.assertions) && coversAssertions(required.assertions, entry.assertions)) {
      pass(`assertions covered: ${entry.id}`);
    } else {
      fail(`Smoke result must cover all manifest assertions: ${entry.id}`);
    }

    if (isStringArray(entry.evidence) && entry.evidence.length > 0) {
      pass(`evidence present: ${entry.id}`);
    } else {
      fail(`Smoke result must include evidence: ${entry.id}`);
    }

    if (isStringArray(entry.evidence) && coversEvidenceTokens(required.requiredEvidenceTokens, entry.evidence)) {
      pass(`evidence tokens covered: ${entry.id}`);
    } else {
      fail(`Smoke result evidence must include manifest evidence tokens: ${entry.id}`);
    }

    validateSourceEvidenceTokens(required, sourceTextByDocument);
  }

  for (const required of requiredScenarios) {
    if (!seen.has(required.id)) {
      fail(`Missing smoke result: ${required.id}`);
    }
  }
}

function validateRequiredScenarioSourceEvidence(requiredScenarios) {
  const sourceTextByDocument = new Map();
  for (const required of requiredScenarios) {
    validateSourceEvidenceTokens(required, sourceTextByDocument);
  }
}

function validateSourceEvidenceTokens(required, sourceTextByDocument) {
  if (!requireString(required.sourceDocument, `manifest sourceDocument for ${required.id}`)) return;
  let sourceText = sourceTextByDocument.get(required.sourceDocument);

  if (sourceText === undefined && !fileExists(required.sourceDocument)) {
    fail(`Smoke result source document missing: ${required.sourceDocument}`);
    return;
  }

  if (sourceText === undefined) {
    sourceText = readText(required.sourceDocument);
    sourceTextByDocument.set(required.sourceDocument, sourceText);
  }

  if (coversEvidenceTokens(required.requiredEvidenceTokens, [sourceText])) {
    pass(`source evidence tokens covered: ${required.id}`);
  } else {
    fail(`Smoke result source document must include manifest evidence tokens: ${required.id}`);
  }
}

function coversAssertions(requiredAssertions, actualAssertions) {
  if (!isStringArray(requiredAssertions) || requiredAssertions.length === 0) return false;
  const actual = new Set(actualAssertions);
  return requiredAssertions.every((assertion) => actual.has(assertion));
}

function coversEvidenceTokens(requiredTokens, actualEvidence) {
  if (!isStringArray(requiredTokens) || requiredTokens.length === 0) return false;
  const evidenceText = actualEvidence.join('\n');
  return requiredTokens.every((token) => containsEvidenceToken(evidenceText, token));
}

function createResultTemplate(manifest, requiredScenarios) {
  const devServerUrl =
    isRecord(manifest?.runtime) && typeof manifest.runtime.devServerUrl === 'string'
      ? manifest.runtime.devServerUrl
      : 'http://127.0.0.1:5173/';

  return {
    schemaVersion: 1,
    runner: {
      name: 'manual-or-automation-runner',
      mode: templateRunnerMode(manifest),
      devServerUrl,
      commit: '<git commit sha>',
    },
    results: requiredScenarios.map((scenario) => ({
      id: scenario.id,
      status: 'pending',
      sourceDocument: typeof scenario.sourceDocument === 'string' ? scenario.sourceDocument : '<source document>',
      assertions: isStringArray(scenario.assertions) ? scenario.assertions : [],
      requiredEvidenceTokens: isStringArray(scenario.requiredEvidenceTokens) ? scenario.requiredEvidenceTokens : [],
      evidence: ['TODO replace with observed browser evidence before setting status to passed'],
    })),
  };
}

function writeTemplate(path, template) {
  const directory = dirname(path);
  if (directory && directory !== '.') {
    mkdirSync(directory, { recursive: true });
  }

  writeFileSync(path, `${JSON.stringify(template, null, 2)}\n`);
}

function printUsage() {
  console.error('Usage: npm run browser:smoke:results -- --result <path-to-result.json>');
  console.error('       node scripts/browser-smoke-results.mjs --list-required');
  console.error('       node scripts/browser-smoke-results.mjs --print-template');
  console.error('       node scripts/browser-smoke-results.mjs --write-template <path-to-template.json>');
}

function printResults(manifest) {
  console.log(`${getDisplayName(manifest)} results`);
  console.log(`manifest: ${manifestPath}`);
  if (resultPath) console.log(`result: ${resultPath}`);

  for (const message of passes) {
    console.log(`ok  ${message}`);
  }

  for (const message of failures) {
    console.error(`fail ${message}`);
  }
}

const manifest = readJson(manifestPath);
const requiredScenarios = flattenScenarios(manifest);
validateManifestRuntime(manifest);

if ((shouldListRequired || shouldPrintTemplate || templatePath) && failures.length === 0) {
  validateRequiredScenarioSourceEvidence(requiredScenarios);
}

if (shouldListRequired && failures.length === 0) {
  console.log(JSON.stringify(requiredScenarios, null, 2));
  process.exit(0);
}

if ((shouldPrintTemplate || templatePath) && failures.length === 0) {
  const template = createResultTemplate(manifest, requiredScenarios);

  if (shouldPrintTemplate) {
    console.log(JSON.stringify(template, null, 2));
  }

  if (templatePath) {
    writeTemplate(templatePath, template);
    console.log(`Wrote ${getTemplateWriteLabel(manifest)}: ${templatePath}`);
  }

  process.exit(0);
}

if ((shouldListRequired || shouldPrintTemplate || templatePath) && failures.length > 0) {
  printResults(manifest);
  process.exit(1);
}

if (!resultPath) {
  printUsage();
  process.exit(1);
}

const result = readJson(resultPath);
validateResultEnvelope(result, manifest);
validateScenarioCoverage(requiredScenarios, result);
printResults(manifest);

if (failures.length > 0) {
  process.exit(1);
}
