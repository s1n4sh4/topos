import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';

function read(path: string): string {
  return readFileSync(path, 'utf8');
}

test('app exposes Doc and Canvas workspace entries without changing the scene graph contract', () => {
  const appSource = read('src/ui/App.tsx');
  const toolbarSource = read('src/ui/Toolbar.tsx');
  const sessionSource = read('src/model/documentRepository.ts');
  const cssSource = read('src/index.css');

  assert.ok(appSource.includes('WorkspaceEntry'));
  assert.ok(appSource.includes("onNewDoc={() => startNewDocument('doc')}"));
  assert.ok(appSource.includes("onNewCanvas={() => startNewDocument('canvas')}"));
  assert.ok(appSource.includes('documentSession.newUntitled(workspaceMode, createEmptySnapshot())'));
  assert.ok(appSource.includes('documentState.workspaceMode === \'doc\''));
  assert.ok(appSource.includes('className="doc-page-guide"'));

  assert.ok(toolbarSource.includes('label="New Doc"'));
  assert.ok(toolbarSource.includes('label="New Canvas"'));
  assert.ok(toolbarSource.includes('workspaceModeLabel(documentState.workspaceMode)'));
  assert.ok(toolbarSource.includes('canStartNewDocument'));

  assert.ok(sessionSource.includes('workspaceMode: WorkspaceMode'));
  assert.ok(sessionSource.includes('newUntitled(workspaceMode: WorkspaceMode, snapshot: Snapshot)'));
  assert.ok(sessionSource.includes('this.dispatcher.clearHistory()'));

  assert.ok(cssSource.includes('.workspace-entry'));
  assert.ok(cssSource.includes('.doc-page-guide'));
  assert.ok(cssSource.includes('.viewport.doc-mode'));
});
