import { Loader2, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Button } from '../../components/ui/button';
import { ApiError, apiFetch } from '../../lib/api';
import NoteCard from './components/NoteCard/NoteCard';
import NoteDialog from './components/NoteDialog/NoteDialog';
import './Notes.css';
import type { Note, NoteSummary } from './types';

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

function message(error: unknown): string {
	return error instanceof ApiError ? error.message : 'something went wrong';
}

function Notes() {
	const [notes, setNotes] = useState<NoteSummary[]>([]);
	const [listing, setListing] = useState(true);
	const [listError, setListError] = useState<string | null>(null);

	const [open, setOpen] = useState(false);
	const [session, setSession] = useState(0);
	const [editing, setEditing] = useState<Note | null>(null);
	const [opening, setOpening] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const [deleting, setDeleting] = useState(false);
	const [dialogError, setDialogError] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;

		apiFetch<NoteSummary[]>('/notes', { auth: true })
			.then((loaded) => {
				if (cancelled) return;

				setNotes(byRecency(loaded));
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

	function start(note: Note | null) {
		setEditing(note);
		setDialogError(null);
		setSession((count) => count + 1);
		setOpen(true);
	}

	// The grid only holds summaries, so the content is fetched before the dialog opens rather than inside an empty one.
	async function openNote(summary: NoteSummary) {
		setOpening(summary.id);

		try {
			start(await apiFetch<Note>(`/notes/${summary.id}`, { auth: true }));
		} catch (error: unknown) {
			setListError(message(error));
		} finally {
			setOpening(null);
		}
	}

	async function save(title: string, content: string) {
		setSaving(true);
		setDialogError(null);

		try {
			const saved = editing === null
				? await apiFetch<Note>('/notes', { method: 'POST', body: { title, content }, auth: true })
				: await apiFetch<Note>(`/notes/${editing.id}`, {
					method: 'PATCH',
					body: { title, content },
					auth: true,
				});

			// The response carries everything a summary needs, so the list reorders without asking for it again.
			setNotes((current) => byRecency([
				...current.filter((note) => note.id !== saved.id),
				summarise(saved),
			]));
			setOpen(false);
		} catch (error: unknown) {
			setDialogError(message(error));
		} finally {
			setSaving(false);
		}
	}

	async function remove() {
		if (editing === null) return;

		setDeleting(true);
		setDialogError(null);

		try {
			await apiFetch<void>(`/notes/${editing.id}`, { method: 'DELETE', auth: true });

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
