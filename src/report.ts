import { roundTrip, validateEncoding, type LossyCharacter } from './encoding.ts';

/**
 * Most places reported for one document. One more problem says how many were left out. VS Code
 * shows at most 1000 diagnostics for each file and drops the rest, so the count must stay below that.
 */
export const MAX_PROBLEMS = 500;

export type ProblemCode = 'lossy-characters' | 'too-many-problems' | 'unsupported-encoding';

export interface Problem {
  readonly start: number;
  readonly end: number;
  readonly code: ProblemCode;
  readonly message: string;
}

export interface Span {
  readonly start: number;
  readonly end: number;
}

/** Join characters that touch into one span, so a run such as an emoji sequence is one problem. */
export function mergeAdjacent(characters: readonly LossyCharacter[]): Span[] {
  const spans: { start: number; end: number }[] = [];
  for (const { start, end } of characters) {
    const last = spans.at(-1);
    if (last !== undefined && last.end === start) {
      last.end = end;
    } else {
      spans.push({ start, end });
    }
  }
  return spans;
}

/** List the places in the text that a save in the encoding changes, with a message for each. */
export function findProblems(text: string, encoding: string): Problem[] {
  const result = validateEncoding(text, encoding);
  if (result.kind === 'unsupported') {
    return [{ start: 0, end: 0, code: 'unsupported-encoding', message: `Cannot validate the document encoding "${encoding}".` }];
  }

  const spans = mergeAdjacent(result.characters);
  const problems: Problem[] = spans.slice(0, MAX_PROBLEMS).map(({ start, end }) => {
    const original = text.slice(start, end);
    return { start, end, code: 'lossy-characters', message: describeLoss(original, roundTrip(original, encoding), encoding) };
  });
  const next = spans[MAX_PROBLEMS];
  if (next !== undefined) {
    const omitted = spans.length - MAX_PROBLEMS;
    problems.push({
      start: next.start,
      end: next.end,
      code: 'too-many-problems',
      message: `${omitted} more ${omitted === 1 ? 'place' : 'places'} cannot be saved unchanged in ${encoding}. Only the first ${MAX_PROBLEMS} are shown.`,
    });
  }
  return problems;
}

const SHOWN_CHARACTERS = 16;
const LISTED_CODE_POINTS = 8;
const INVISIBLE = /^[\p{Cc}\p{Cf}\p{Cs}\p{Z}]$/u;
const MARK = /^\p{M}$/u;

function codePoint(character: string): string {
  return `U+${character.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`;
}

/**
 * Quote text for a message. Characters that would not show are written as code points, and so is
 * a combining mark at the start, which would join the quotation mark.
 */
export function quote(text: string): string {
  const characters = [...text];
  const shown = characters.slice(0, SHOWN_CHARACTERS)
    .map((character, index) => (character !== ' ' && INVISIBLE.test(character)) || (index === 0 && MARK.test(character))
      ? `<${codePoint(character)}>`
      : character)
    .join('');
  return `"${shown}${characters.length > SHOWN_CHARACTERS ? '…' : ''}"`;
}

function listCodePoints(text: string): string {
  const characters = [...text];
  const listed = characters.slice(0, LISTED_CODE_POINTS).map(codePoint).join(' ');
  return characters.length > LISTED_CODE_POINTS ? `${listed} …` : listed;
}

/** Describe what a save does to text, for example `"¥" (U+00A5) is saved as "\" in shiftjis.` */
export function describeLoss(original: string, saved: string, encoding: string): string {
  const subject = `${quote(original)} (${listCodePoints(original)})`;
  return saved === ''
    ? `${subject} is removed when saved in ${encoding}.`
    : `${subject} is saved as ${quote(saved)} in ${encoding}.`;
}

/** Describe how a save changes the bytes of a file. */
export function describeByteChange(
  change: { readonly originalLength: number; readonly savedLength: number; readonly changedBytes: number },
  encoding: string,
): string {
  const bytes = (count: number) => `${count} ${count === 1 ? 'byte' : 'bytes'}`;
  const effect = change.originalLength === change.savedLength
    ? `changes ${change.changedBytes} of its ${bytes(change.originalLength)}`
    : `changes its size from ${bytes(change.originalLength)} to ${bytes(change.savedLength)}`;
  return `Saving this file in ${encoding} ${effect}. The file may be open with the wrong encoding.`;
}
