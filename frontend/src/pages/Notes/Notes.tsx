import { Loader2, Plus } from 'lucide-react';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { Button } from '@/components/ui/button';
import { api, ApiError, unwrap } from '@/lib/api';
import { forgetContent, readContent, readList, writeContent, writeList } from './cache';
import NoteCard from './components/NoteCard/NoteCard';
import NoteDialog from './components/NoteDialog/NoteDialog';
import './Notes.css';
import type { NotesLocationState, NoteSummary } from '@/types';
import type { Note } from './types';

function summarise(note: Note): NoteSummary {
	return {
		id: note.id,
		title: note.title,
		date_created: note.date_created,
		date_last_updated: note.date_last_updated,
		favorite: note.favorite,
	};
}

function byRecency(notes: NoteSummary[]): NoteSummary[] {
	return [...notes].sort((a, b) => b.date_last_updated.localeCompare(a.date_last_updated));
}

// Deduped by id because the observer can fire twice for one sentinel, and a repeated key is a react warning at best.
function merge(current: NoteSummary[], incoming: NoteSummary[]): NoteSummary[] {
	const byId = new Map(current.map((note) => [note.id, note]));

	for (const note of incoming) byId.set(note.id, note);

	return byRecency([...byId.values()]);
}

const PAGE_SIZE = 25;

function message(error: unknown): string {
	return error instanceof ApiError ? error.message : 'something went wrong';
}

function Notes() {
	const cached = readList();
	const location = useLocation();
	const navigate = useNavigate();
	const requested = (location.state as NotesLocationState | null)?.open ?? null;

	const [notes, setNotes] = useState<NoteSummary[]>(() => cached?.notes ?? []);
	const [listing, setListing] = useState(cached === null);
	const [listError, setListError] = useState<string | null>(null);

	const [cursor, setCursor] = useState<string | null>(() => cached?.cursor ?? null);
	const [loadingMore, setLoadingMore] = useState(false);
	const [moreError, setMoreError] = useState<string | null>(null);
	const sentinelRef = useRef<HTMLDivElement>(null);

	const [open, setOpen] = useState(false);
	const [session, setSession] = useState(0);
	const [editing, setEditing] = useState<Note | null>(null);
	const [opening, setOpening] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const [deleting, setDeleting] = useState(false);
	const [dialogError, setDialogError] = useState<string | null>(null);

	useEffect(() => {
		if (readList() !== null) return;

		let cancelled = false;

		unwrap(api.GET('/api/notes', { params: { query: { limit: PAGE_SIZE } } }))
			.then((page) => {
				if (cancelled) return;

				setNotes(byRecency(page.items));
				setCursor(page.next_cursor);
				setListing(false);
			})
			.catch((error: unknown) => {
				if (cancelled) return;

				setListError(message(error));
				setListing(false);
			});

		return () => {
			cancelled = true;
		};
	}, []);

	// One place to write through, so the cache cannot drift from what the page is showing however the list changed.
	useEffect(() => {
		if (listing || listError !== null) return;

		writeList(notes, cursor);
	}, [notes, cursor, listing, listError]);

	const loadMore = useCallback(async () => {
		if (cursor === null || loadingMore) return;

		setLoadingMore(true);
		setMoreError(null);

		try {
			const page = await unwrap(api.GET('/api/notes', { params: { query: { limit: PAGE_SIZE, cursor } } }));

			setNotes((current) => merge(current, page.items));
			setCursor(page.next_cursor);
		} catch (error: unknown) {
			setMoreError(message(error));
		} finally {
			setLoadingMore(false);
		}
	}, [cursor, loadingMore]);

	// The scroll container is the shell's <main>, which fills the viewport, so the default root sees the sentinel arrive.
	useEffect(() => {
		const sentinel = sentinelRef.current;

		if (sentinel === null || cursor === null || moreError !== null) return;

		const observer = new IntersectionObserver((entries) => {
			if (entries.some((entry) => entry.isIntersecting)) void loadMore();
		});

		observer.observe(sentinel);

		return () => observer.disconnect();
	}, [cursor, moreError, loadMore]);

	const openRequested = useEffectEvent((note: NoteSummary) => void openNote(note));

	// Dropping the state at once keeps a refresh, or a trip back to this entry, from opening the note a second time.
	useEffect(() => {
		if (requested === null) return;

		void navigate(location.pathname, { replace: true, state: null });
		openRequested(requested);
	}, [requested, navigate, location.pathname]);

	function start(note: Note | null) {
		setEditing(note);
		setDialogError(null);
		setSession((count) => count + 1);
		setOpen(true);
	}

	// The grid only holds summaries, so the content is fetched before the dialog opens rather than inside an empty one.
	async function openNote(summary: NoteSummary) {
		const known = readContent(summary.id);

		if (known !== undefined) {
			start(known);

			return;
		}

		setOpening(summary.id);

		try {
			const note = await unwrap(api.GET('/api/notes/{note_id}', { params: { path: { note_id: summary.id } } }));

			writeContent(note);
			start(note);
		} catch (error: unknown) {
			setListError(message(error));
		} finally {
			setOpening(null);
		}
	}

	async function save(title: string, content: string): Promise<Note | null> {
		setSaving(true);
		setDialogError(null);

		try {
			const saved = editing === null
				? await unwrap(api.POST('/api/notes', { body: { title, content } }))
				: await unwrap(api.PATCH('/api/notes/{note_id}', {
					params: { path: { note_id: editing.id } },
					body: { title, content },
				}));

			writeContent(saved);

			// The response carries everything a summary needs, so the list reorders without asking for it again.
			setNotes((current) => byRecency([
				...current.filter((note) => note.id !== saved.id),
				summarise(saved),
			]));
			setEditing(saved);

			return saved;
		} catch (error: unknown) {
			setDialogError(message(error));

			return null;
		} finally {
			setSaving(false);
		}
	}

	async function remove() {
		if (editing === null) return;

		setDeleting(true);
		setDialogError(null);

		try {
			await unwrap(api.DELETE('/api/notes/{note_id}', { params: { path: { note_id: editing.id } } }));

			forgetContent(editing.id);
			setNotes((current) => current.filter((note) => note.id !== editing.id));
			setOpen(false);
		} catch (error: unknown) {
			setDialogError(message(error));
		} finally {
			setDeleting(false);
		}
	}

	return (
		<div className="mx-auto max-w-5xl px-6 pt-10 pb-6">
			<div className="mb-6 flex items-center justify-between gap-4">
				<h1 className="text-body text-ink">notes</h1>

				<Button type="button" onClick={() => start(null)}>
					<Plus size={16} strokeWidth={1.5} />
					new note
				</Button>
			</div>

			{listing && <Loader2 className="animate-spinner text-ink-muted" size={20} strokeWidth={1.5} />}

			{listError !== null && <p className="text-danger">{listError}</p>}

			{!listing && listError === null && notes.length === 0 && (
				<p className="text-ink-muted">no notes yet.</p>
			)}

			{notes.length > 0 && (
				<div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-4">
					{notes.map((note) => (
						<NoteCard key={note.id} note={note} busy={opening === note.id} onOpen={openNote} />
					))}
				</div>
			)}

			{/* Absent once the cursor runs out: a list that has ended says so by ending. */}
			{(cursor !== null || loadingMore || moreError !== null) && (
				<div className="flex justify-center pt-6" ref={sentinelRef}>
					{loadingMore && <Loader2 className="animate-spinner text-ink-muted" size={20} strokeWidth={1.5} />}

					{moreError !== null && (
						<div className="flex items-center gap-3">
							<p className="text-meta text-danger">{moreError}</p>

							<Button variant="outline" type="button" onClick={() => void loadMore()}>
								try again
							</Button>
						</div>
					)}
				</div>
			)}

			<NoteDialog
				key={session}
				open={open}
				note={editing}
				saving={saving}
				deleting={deleting}
				error={dialogError}
				onOpenChange={setOpen}
				onSave={save}
				onDelete={remove}
			/>
		</div>
	);
}

export default Notes;
