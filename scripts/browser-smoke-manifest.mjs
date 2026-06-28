#!/usr/bin/env node
import { existsSync, readFileSync, statSync } from 'node:fs';
import process from 'node:process';

const manifestPath = getArgValue('--file') ?? 'BROWSER_SMOKE_MANIFEST.json';
const issueDocumentPath = getArgValue('--issues') ?? 'ISSUES.md';
const shouldList = process.argv.includes('--list');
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

function readText(path) {
  return readFileSync(path, 'utf8');
}

function readJson(path) {
  try {
    return JSON.parse(readText(path));
  } catch (error) {
    fail(`${path} is not valid JSON: ${formatError(error)}`);
    return null;
  }
}

function fileExists(path) {
  return existsSync(path) && statSync(path).isFile();
}

function formatError(error) {
  return error instanceof Error ? error.message : String(error);
}

function isStringArray(value) {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function normalizeEvidenceText(text) {
  return text.replace(/\s+/g, ' ').trim();
}

function containsEvidenceToken(sourceText, token) {
  return sourceText.includes(token) || normalizeEvidenceText(sourceText).includes(normalizeEvidenceText(token));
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

function flattenScenarios(manifest) {
  return manifest.suites.flatMap((suite) =>
    suite.scenarios.map((scenario) => ({
      suiteId: suite.id,
      phase: suite.phase,
      sourceDocument: suite.sourceDocument,
      id: scenario.id,
      title: scenario.title,
      issues: scenario.issues ?? [],
      assertions: scenario.assertions,
      requiredEvidenceTokens: scenario.requiredEvidenceTokens,
    })),
  );
}

function getDisplayName(manifest) {
  return typeof manifest?.displayName === 'string' && manifest.displayName.length > 0
    ? manifest.displayName
    : 'Tessera browser smoke';
}

function validateManifest(manifest) {
  if (!manifest) return;

  if (manifest.schemaVersion === 1) {
    pass('schemaVersion: 1');
  } else {
    fail('schemaVersion must be 1');
  }

  requireString(manifest.runtime?.devServerUrl, 'runtime.devServerUrl');
  requireString(manifest.runtime?.resetState, 'runtime.resetState');

  if (!Array.isArray(manifest.suites) || manifest.suites.length === 0) {
    fail('suites must be a non-empty array');
    return;
  }

  const suiteIds = new Set();
  const scenarioIds = new Set();
  const issueDocument = fileExists(issueDocumentPath) ? readText(issueDocumentPath) : '';
  if (issueDocument.length === 0) {
    fail(`Issue document missing: ${issueDocumentPath}`);
  }

  for (const [suiteIndex, suite] of manifest.suites.entries()) {
    const suiteLabel = `suites[${suiteIndex}]`;
    if (requireString(suite.id, `${suiteLabel}.id`)) {
      checkUnique(suiteIds, suite.id, 'suite id');
    }
    requireString(suite.phase, `${suiteLabel}.phase`);
    validateSourceDocument(suite, suiteLabel);

    if (!Array.isArray(suite.scenarios) || suite.scenarios.length === 0) {
      fail(`${suiteLabel}.scenarios must be a non-empty array`);
      continue;
    }

    const sourceText = fileExists(suite.sourceDocument) ? readText(suite.sourceDocument) : '';
    for (const [scenarioIndex, scenario] of suite.scenarios.entries()) {
      validateScenario({
        scenario,
        scenarioLabel: `${suiteLabel}.scenarios[${scenarioIndex}]`,
        sourceText,
        scenarioIds,
        issueDocument,
      });
    }
  }
}

function validateSourceDocument(suite, suiteLabel) {
  if (!requireString(suite.sourceDocument, `${suiteLabel}.sourceDocument`)) {
    return;
  }

  if (fileExists(suite.sourceDocument)) {
    pass(`source document: ${suite.sourceDocument}`);
  } else {
    fail(`source document missing: ${suite.sourceDocument}`);
  }
}

function validateScenario({ scenario, scenarioLabel, sourceText, scenarioIds, issueDocument }) {
  if (requireString(scenario.id, `${scenarioLabel}.id`)) {
    checkUnique(scenarioIds, scenario.id, 'scenario id');
  }
  requireString(scenario.title, `${scenarioLabel}.title`);
  requireStringArray(scenario.requiredEvidenceTokens, `${scenarioLabel}.requiredEvidenceTokens`);
  requireStringArray(scenario.assertions, `${scenarioLabel}.assertions`);

  if (scenario.issues !== undefined) {
    if (!isStringArray(scenario.issues)) {
      fail(`${scenarioLabel}.issues must be a string array when present`);
    } else {
      for (const issue of scenario.issues) {
        if (!/^TESS-\d{3}$/.test(issue)) {
          fail(`${scenarioLabel}.issues contains invalid issue id: ${issue}`);
        } else if (issueDocument.includes(issue)) {
          pass(`issue linked: ${issue}`);
        } else {
          fail(`${scenarioLabel}.issues references missing issue: ${issue}`);
        }
      }
    }
  }

  if (isStringArray(scenario.requiredEvidenceTokens)) {
    for (const token of scenario.requiredEvidenceTokens) {
      if (containsEvidenceToken(sourceText, token)) {
        pass(`${scenario.id} evidence token: ${token}`);
      } else {
        fail(`${scenario.id} missing evidence token in source document: ${token}`);
      }
    }
  }
}

function checkUnique(seen, id, label) {
  if (seen.has(id)) {
    fail(`Duplicate ${label}: ${id}`);
  } else {
    seen.add(id);
    pass(`${label}: ${id}`);
  }
}

function printResults(manifest) {
  console.log(`${getDisplayName(manifest)} manifest`);
  console.log(`manifest: ${manifestPath}`);

  for (const message of passes) {
    console.log(`ok  ${message}`);
  }

  for (const message of failures) {
    console.error(`fail ${message}`);
  }
}

const manifest = readJson(manifestPath);
validateManifest(manifest);

if (shouldList && manifest && failures.length === 0) {
  console.log(JSON.stringify(flattenScenarios(manifest), null, 2));
} else {
  printResults(manifest);
}

if (failures.length > 0) {
  process.exit(1);
}
