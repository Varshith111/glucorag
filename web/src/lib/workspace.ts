export type Workspace = 'personal' | 'demo';
const KEY = 'glucorag.workspace';

/** A display preference only. The server independently enforces dataset ownership. */
export function currentWorkspace(): Workspace {
  try { return sessionStorage.getItem(KEY) === 'demo' ? 'demo' : 'personal'; }
  catch { return 'personal'; }
}

export function selectWorkspace(workspace: Workspace): void {
  sessionStorage.setItem(KEY, workspace);
}

/** Reload discards every cached query and pending page mutation across datasets. */
export function openWorkspace(workspace: Workspace): void {
  selectWorkspace(workspace);
  window.location.assign('/ui/');
}
