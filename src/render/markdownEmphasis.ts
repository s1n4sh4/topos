export type MarkdownEmphasisKind = 'strong' | 'em';
export type MarkdownEmphasisDelimiter = '**' | '*';

export interface MarkdownEmphasisRun {
  from: number;
  to: number;
  innerFrom: number;
  innerTo: number;
  delimiter: MarkdownEmphasisDelimiter;
  kind: MarkdownEmphasisKind;
}

export function findMarkdownEmphasisRuns(text: string): MarkdownEmphasisRun[] {
  const runs: MarkdownEmphasisRun[] = [];
  let cursor = 0;

  while (cursor < text.length) {
    const marker = text.indexOf('*', cursor);
    if (marker === -1) break;

    const delimiter: MarkdownEmphasisDelimiter = text.startsWith('**', marker) ? '**' : '*';
    const innerFrom = marker + delimiter.length;
    const close = text.indexOf(delimiter, innerFrom);

    if (close === -1 || close === innerFrom) {
      cursor = innerFrom;
      continue;
    }

    runs.push({
      from: marker,
      to: close + delimiter.length,
      innerFrom,
      innerTo: close,
      delimiter,
      kind: delimiter === '**' ? 'strong' : 'em',
    });
    cursor = close + delimiter.length;
  }

  return runs;
}
