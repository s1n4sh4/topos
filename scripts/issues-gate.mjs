#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import process from 'node:process';

const issuesPath = argValue('--issues') ?? 'ISSUES.md';
const manifestPath = argValue('--manifest') ?? 'BROWSER_SMOKE_MANIFEST.json';
const phaseIntegrationPath = argValue('--phase-integration') ?? 'PHASE_INTEGRATION.md';

const failures = [];
const passes = [];

const issuesText = readText(issuesPath);
const phaseIntegrationText = readText(phaseIntegrationPath);
const manifest = readJson(manifestPath);
const issues = parseIssues(issuesText);
const scenarios = flattenScenarios(manifest);

validateIssues();
validatePhaseIntegrationCandidates();

if (failures.length > 0) {
  console.error('Topos issue registry gate failed');
  for (const failure of failures) console.error(`fail ${failure}`);
  process.exit(1);
}

console.log('Topos issue registry gate passed');
for (const passMessage of passes) console.log(`ok ${passMessage}`);

function validateIssues() {
  if (issues.length === 0) {
    fail(`${issuesPath} must contain at least one TESS issue`);
    return;
  }

  const seen = new Set();
  const linkedDoneIssueIds = new Set();

  for (const scenario of scenarios) {
    for (const issueId of scenario.issues) {
      const issue = issues.find((candidate) => candidate.id === issueId);
      if (!issue) {
        fail(`browser smoke scenario references missing issue: ${scenario.id} -> ${issueId}`);
        continue;
      }
      if (issue.status !== 'done') {
        fail(`browser smoke scenario references non-done issue: ${scenario.id} -> ${issueId}`);
        continue;
      }
      linkedDoneIssueIds.add(issueId);
      pass(`browser smoke scenario links done issue: ${scenario.id} -> ${issueId}`);
    }
  }

  for (const issue of issues) {
    if (seen.has(issue.id)) fail(`duplicate issue id: ${issue.id}`);
    else seen.add(issue.id);

    requireField(issue, 'status');
    requireField(issue, 'phase');
    requireField(issue, 'source');
    requireField(issue, 'summary');
    requireField(issue, 'expected');

    if (!['open', 'in-progress', 'done', 'deferred'].includes(issue.status)) {
      fail(`${issue.id} has invalid status: ${issue.status}`);
    }

    if (issue.section === 'Done' && issue.status !== 'done') {
      fail(`${issue.id} is in Done but status is ${issue.status}`);
    }
    if (issue.section === 'Open' && issue.status === 'done') {
      fail(`${issue.id} is in Open but status is done`);
    }

    for (const branch of issue.branchRefs) {
      if (phaseIntegrationText.includes(branch)) {
        pass(`${issue.id} branch registered: ${branch}`);
      } else {
        fail(`${issue.id} references branch not found in ${phaseIntegrationPath}: ${branch}`);
      }
    }

    if (issue.status === 'done') validateDoneIssue(issue, linkedDoneIssueIds);
    else pass(`${issue.id} remains ${issue.status}`);
  }
}

function validateDoneIssue(issue, linkedDoneIssueIds) {
  requireField(issue, 'fix');
  requireField(issue, 'verification');

  if (issue.phase === 'Phase 2') {
    if (issue.currentReverification.length === 0) {
      fail(`${issue.id} done Phase 2 issue must include Current re-verification`);
    }
    if (linkedDoneIssueIds.has(issue.id)) {
      pass(`${issue.id} covered by browser smoke manifest`);
    } else {
      fail(`${issue.id} done Phase 2 issue missing browser smoke scenario`);
    }
  }
}

function validatePhaseIntegrationCandidates() {
  const marker = '## Next Candidate Slices';
  const markerIndex = phaseIntegrationText.indexOf(marker);
  if (markerIndex === -1) {
    fail(`${phaseIntegrationPath} missing ${marker}`);
    return;
  }

  const registeredText = phaseIntegrationText.slice(0, markerIndex);
  const candidateText = phaseIntegrationText.slice(markerIndex);
  const registeredBranches = new Set(registeredBranchRefsIn(registeredText));
  const seenCandidates = new Set();
  const candidateBranches = branchRefsIn(candidateText);

  if (candidateBranches.length === 0) {
    fail(`${phaseIntegrationPath} Next Candidate Slices must include at least one concrete codex/* branch`);
    return;
  }

  for (const branch of candidateBranches) {
    if (seenCandidates.has(branch)) {
      fail(`duplicate next candidate branch: ${branch}`);
      continue;
    }
    seenCandidates.add(branch);

    if (registeredBranches.has(branch)) {
      fail(`next candidate branch is already registered before Next Candidate Slices: ${branch}`);
    } else {
      pass(`next candidate branch not already registered: ${branch}`);
    }
  }
}

function parseIssues(text) {
  const entries = [];
  const headingPattern = /^### (TESS-\d{3})\s+(.+)$/gm;
  const matches = [...text.matchAll(headingPattern)];

  for (const [index, match] of matches.entries()) {
    const id = match[1];
    const title = match[2];
    const start = match.index ?? 0;
    const end = matches[index + 1]?.index ?? text.length;
    const body = text.slice(start, end);
    entries.push({
      id,
      title,
      section: sectionFor(text, start),
      body,
      status: fieldValue(body, 'Status'),
      phase: fieldValue(body, 'Phase'),
      source: fieldValue(body, 'Source'),
      summary: fieldValue(body, 'Summary'),
      expected: fieldValue(body, 'Expected'),
      fix: fieldValue(body, 'Fix'),
      verification: fieldValue(body, 'Verification'),
      currentReverification: fieldValue(body, 'Current re-verification'),
      branchRefs: branchRefsIn(body),
    });
  }

  return entries;
}

function branchRefsIn(text) {
  return [...text.matchAll(/`(codex\/[^`]+)`/g)].map((branchMatch) => branchMatch[1]);
}

function registeredBranchRefsIn(text) {
  const refs = [];

  for (const line of text.split('\n')) {
    const trimmed = line.trimStart();
    if (trimmed.startsWith('|')) {
      const firstCell = trimmed.split('|')[1] ?? '';
      refs.push(...branchRefsIn(firstCell));
      continue;
    }

    if (/^\s*-\s/.test(line) || /^`codex\/[^`]+`$/.test(line.trim())) {
      refs.push(...branchRefsIn(line));
    }
  }

  return refs;
}

function sectionFor(text, issueIndex) {
  const before = text.slice(0, issueIndex);
  const sections = [...before.matchAll(/^## (.+)$/gm)];
  return sections.at(-1)?.[1] ?? '';
}

function fieldValue(body, label) {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = body.match(new RegExp(`^- ${escaped}:\\s*(.*)$`, 'm'));
  return match?.[1]?.trim() ?? '';
}

function flattenScenarios(manifestObject) {
  if (!manifestObject || !Array.isArray(manifestObject.suites)) return [];
  return manifestObject.suites.flatMap((suite) =>
    Array.isArray(suite.scenarios)
      ? suite.scenarios.map((scenario) => ({
          id: String(scenario.id ?? ''),
          issues: Array.isArray(scenario.issues) ? scenario.issues.filter((item) => typeof item === 'string') : [],
        }))
      : [],
  );
}

function requireField(issue, field) {
  if (issue[field].length > 0) pass(`${issue.id} has ${field}`);
  else fail(`${issue.id} missing required field: ${field}`);
}

function readText(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    fail(`${path} could not be read: ${formatError(error)}`);
    return '';
  }
}

function readJson(path) {
  try {
    return JSON.parse(readText(path));
  } catch (error) {
    fail(`${path} is not valid JSON: ${formatError(error)}`);
    return null;
  }
}

function argValue(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return null;
  return process.argv[index + 1] ?? null;
}

function pass(message) {
  passes.push(message);
}

function fail(message) {
  failures.push(message);
}

function formatError(error) {
  return error instanceof Error ? error.message : String(error);
}
