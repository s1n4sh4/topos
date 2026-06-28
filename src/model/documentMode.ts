export type WorkspaceMode = 'doc' | 'canvas';

export const DEFAULT_WORKSPACE_MODE: WorkspaceMode = 'canvas';

export function workspaceModeLabel(mode: WorkspaceMode): string {
  return mode === 'doc' ? 'Doc' : 'Canvas';
}
