import { onTokenCleared } from '@/lib/tokenStore';
import type { NoteSummary } from '@/types';
import type { Note } from './types';

// Notes is a leaf route, so it unmounts on every trip to another page and its list, cursor and scroll go with it.
// This outlives the component so coming back is free. Memory only, never storage: notes are editable, so a reload
// is the refresh. Nothing here is written that the api did not just return, and every edit writes through.
type NoteList = {
	notes: NoteSummary[];
	cursor: string | null;
};

let list: NoteList | null = null;
const contents = new Map<string, Note>();

export function readList(): NoteList | null {
	return list;
}

export function writeList(notes: NoteSummary[], cursor: string | null): void {
	list = { notes, cursor };
}

// The grid holds summaries, so a note's body is fetched on open; opening the same note twice should not ask twice.
export function readContent(id: string): Note | undefined {
	return contents.get(id);
}

export function writeContent(note: Note): void {
	contents.set(note.id, note);
}

export function forgetContent(id: string): void {
	contents.delete(id);
}

// One tab, next user: without this, the login after a logout opens on the previous account's notes.
onTokenCleared(() => {
	list = null;
	contents.clear();
});
