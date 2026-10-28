import { Loader2 } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { toast } from 'sonner';

import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ApiError } from '@/lib/api';
import { TITLE_MAX, TITLE_TAKEN, readCount, titleFault, titleKey } from '../../rules';
import type { EditSeriesDialogProps, Series } from '../../types';
import CountStepper from '../CountStepper/CountStepper';

const AUTOSAVE_MS = 500;

type Counts = {
	season: string;
	episode: string;
};

function message(error: unknown): string {
	return error instanceof ApiError ? error.message : 'something went wrong';
}

function EditSeriesDialog({ series, tracked, open, onOpenChange, onPatch, onDelete }: EditSeriesDialogProps) {
	// What the api last answered: the fields are compared against it, and fall back to it.
	const [saved, setSaved] = useState(series);
	const savedRef = useRef(series);
	const [season, setSeason] = useState(String(series?.season ?? 1));
	const [episode, setEpisode] = useState(String(series?.episode ?? 1));
	const [title, setTitle] = useState(series?.title ?? '');
	const [confirm, setConfirm] = useState<'rename' | 'completed' | 'delete' | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [refused, setRefused] = useState<{ title: string; message: string } | null>(null);

	const timer = useRef<number | undefined>(undefined);
	const pending = useRef<Counts | null>(null);
	// Every save waits for the one before it, so an older answer can never land last and roll the row back.
	const queue = useRef<Promise<void>>(Promise.resolve());

	const titleId = useId();
	const completedId = useId();

	const trimmed = title.trim();
	const owner = tracked.get(titleKey(title));
	const fault = saved !== null && title !== saved.title
		? titleFault(title) ?? (owner !== undefined && owner !== saved.id ? TITLE_TAKEN : null)
		: null;
	const titleError = fault ?? (refused !== null && refused.title === trimmed ? refused.message : null);
	const renaming = saved !== null && trimmed !== saved.title && fault === null;

	function keep(next: Series) {
		savedRef.current = next;
		setSaved(next);
	}

	function enqueue(work: () => Promise<void>): Promise<void> {
		const next = queue.current.then(work);
		queue.current = next.catch(() => undefined);

		return next;
	}

	function sendCounts(next: Counts) {
		void enqueue(async () => {
			const current = savedRef.current;

			if (current === null) return;

			// A field left empty keeps its saved count, so the other one still goes through.
			const nextSeason = readCount(next.season) ?? current.season;
			const nextEpisode = readCount(next.episode) ?? current.episode;

			if (nextSeason === current.season && nextEpisode === current.episode) return;

			try {
				keep(await onPatch({ season: nextSeason, episode: nextEpisode }));
			} catch (cause: unknown) {
				toast.error(message(cause));

				// Only when nothing newer is waiting: reverting then would throw away what was typed since.
				if (pending.current === null) {
					setSeason(String(current.season));
					setEpisode(String(current.episode));
				}
			}
		});
	}

	function flush() {
		window.clearTimeout(timer.current);

		const next = pending.current;
		pending.current = null;

		if (next !== null) sendCounts(next);
	}

	function changeCounts(nextSeason: string, nextEpisode: string) {
		setSeason(nextSeason);
		setEpisode(nextEpisode);

		pending.current = { season: nextSeason, episode: nextEpisode };
		window.clearTimeout(timer.current);
		timer.current = window.setTimeout(flush, AUTOSAVE_MS);
	}

	// A field left empty or at 0 would otherwise sit there looking saved.
	function settle(field: keyof Counts) {
		const current = savedRef.current;

		if (current === null) return;

		if (field === 'season' && readCount(season) === null) setSeason(String(current.season));
		if (field === 'episode' && readCount(episode) === null) setEpisode(String(current.episode));
	}

	function handleOpenChange(next: boolean) {
		if (!next) flush();

		onOpenChange(next);
	}

	async function run(work: () => Promise<void>, onError: (message: string) => void = setError) {
		setConfirm(null);
		setBusy(true);
		setError(null);
		setRefused(null);

		try {
			await enqueue(work);
		} catch (cause: unknown) {
			onError(message(cause));
		} finally {
			setBusy(false);
		}
	}

	function rename() {
		const asked = trimmed;

		void run(async () => {
			const next = await onPatch({ title: asked });

			keep(next);
			setTitle(next.title);
		}, (text) => setRefused({ title: asked, message: text }));
	}

	function toggleCompleted() {
		void run(async () => {
			const current = savedRef.current;

			if (current !== null) keep(await onPatch({ completed: !current.completed }));
		});
	}

	function remove() {
		// Nothing typed into a row about to go is worth sending.
		window.clearTimeout(timer.current);
		pending.current = null;

		void run(onDelete);
	}

	return (
		<>
			<Dialog open={open} onOpenChange={handleOpenChange}>
				<DialogContent
					className="sm:max-w-sm"
					onOpenAutoFocus={(event) => {
						event.preventDefault();
						(event.currentTarget as HTMLElement | null)?.focus();
					}}
				>
					<DialogHeader>
						<DialogTitle className="truncate">{saved?.title}</DialogTitle>
						<DialogDescription>
							season and episode save as they change. a new title, completed and delete each ask first.
						</DialogDescription>
					</DialogHeader>

					<div className="flex flex-col gap-3">
						<div className="grid grid-cols-2 gap-3">
							<CountStepper
								label="season"
								value={season}
								onChange={(value) => changeCounts(value, episode)}
								onBlur={() => settle('season')}
							/>

							<CountStepper
								label="episode"
								value={episode}
								onChange={(value) => changeCounts(season, value)}
								onBlur={() => settle('episode')}
							/>
						</div>

						<div className="flex flex-col gap-1">
							<label className="text-meta text-ink-muted" htmlFor={titleId}>title</label>

							<div className="flex gap-2">
								<Input
									id={titleId}
									type="text"
									autoComplete="off"
									maxLength={TITLE_MAX}
									value={title}
									disabled={busy}
									onChange={(event) => setTitle(event.target.value)}
									onKeyDown={(event) => {
										if (event.key === 'Enter' && renaming) setConfirm('rename');
									}}
								/>

								<Button
									variant="outline"
									type="button"
									disabled={!renaming || busy}
									onClick={() => setConfirm('rename')}
								>
									rename
								</Button>
							</div>
						</div>

						{titleError !== null && <p className="text-meta text-danger">{titleError}</p>}

						<div className="flex items-center gap-2">
							<Checkbox
								id={completedId}
								checked={saved?.completed ?? false}
								disabled={busy}
								onCheckedChange={() => setConfirm('completed')}
							/>

							<label className="cursor-pointer text-control text-ink" htmlFor={completedId}>completed</label>
						</div>
					</div>

					<DialogFooter>
						{error !== null && <p className="mr-auto self-center text-meta text-danger">{error}</p>}

						<Button
							className="text-danger transition-[border-color,color] hover:border-danger"
							variant="outline"
							type="button"
							disabled={busy}
							onClick={() => setConfirm('delete')}
						>
							delete
						</Button>

						<Button type="button" onClick={() => handleOpenChange(false)}>
							{busy
								? <Loader2 className="animate-spinner" size={16} strokeWidth={1.5} />
								: 'done'}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{/* Siblings of the dialog rather than children: closing both in one tick from inside would unmount two focus scopes at once. */}
			<AlertDialog open={confirm === 'rename'} onOpenChange={(next) => !next && setConfirm(null)}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>rename series</AlertDialogTitle>
						<AlertDialogDescription>
							<span className="text-ink underline underline-offset-2">{saved?.title}</span>
							{' '}becomes{' '}
							<span className="text-ink underline underline-offset-2">{trimmed}</span>.
						</AlertDialogDescription>
					</AlertDialogHeader>

					<AlertDialogFooter>
						<AlertDialogCancel>cancel</AlertDialogCancel>
						<AlertDialogAction onClick={rename}>rename</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>

			<AlertDialog open={confirm === 'completed'} onOpenChange={(next) => !next && setConfirm(null)}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>{saved?.completed ? 'mark not completed' : 'mark completed'}</AlertDialogTitle>
						<AlertDialogDescription>
							<span className="text-ink underline underline-offset-2">{saved?.title}</span>
							{saved?.completed ? ' is being watched again.' : ' is done.'}
						</AlertDialogDescription>
					</AlertDialogHeader>

					<AlertDialogFooter>
						<AlertDialogCancel>cancel</AlertDialogCancel>
						<AlertDialogAction onClick={toggleCompleted}>
							{saved?.completed ? 'mark not completed' : 'mark completed'}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>

			<AlertDialog open={confirm === 'delete'} onOpenChange={(next) => !next && setConfirm(null)}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>delete this series</AlertDialogTitle>
						<AlertDialogDescription>
							<span className="text-ink underline underline-offset-2">{saved?.title}</span>
							{' '}goes for good. there is no undo.
						</AlertDialogDescription>
					</AlertDialogHeader>

					<AlertDialogFooter>
						<AlertDialogCancel>cancel</AlertDialogCancel>
						<AlertDialogAction variant="destructive" onClick={remove}>delete series</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}

export default EditSeriesDialog;
