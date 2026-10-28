import { Bookmark, Loader2, Plus, Search } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { ApiError, apiFetch } from '@/lib/api';
import { cn } from '@/lib/utils';
import AddSeriesDialog from './components/AddSeriesDialog/AddSeriesDialog';
import EditSeriesDialog from './components/EditSeriesDialog/EditSeriesDialog';
import { TITLE_MAX, titleKey } from './rules';
import type { Series as SeriesRow, SeriesChanges, SeriesPage, TrackedTitles } from './types';

const PAGE_SIZE = 25;
const SEARCH_DELAY_MS = 250;

function message(error: unknown): string {
	return error instanceof ApiError ? error.message : 'something went wrong';
}

function listPath(query: string, cursor: string | null): string {
	const params = new URLSearchParams({ limit: String(PAGE_SIZE) });

	if (query !== '') params.set('q', query);
	if (cursor !== null) params.set('cursor', cursor);

	return `/series?${params.toString()}`;
}

// The api's order, kept locally so a saved row moves to where a refetch would put it.
function inOrder(rows: SeriesRow[]): SeriesRow[] {
	return [...rows].sort((a, b) => Number(b.bookmarked) - Number(a.bookmarked)
		|| b.date_last_updated.localeCompare(a.date_last_updated)
		|| b.id.localeCompare(a.id));
}

// Deduped by id: a row saved to the top can come round again on a later page.
function merge(current: SeriesRow[], incoming: SeriesRow[]): SeriesRow[] {
	const byId = new Map(current.map((row) => [row.id, row]));

	for (const row of incoming) byId.set(row.id, row);

	return inOrder([...byId.values()]);
}

function Series() {
	const [rows, setRows] = useState<SeriesRow[]>([]);
	const [listing, setListing] = useState(true);
	const [listError, setListError] = useState<string | null>(null);

	const [search, setSearch] = useState('');
	const [query, setQuery] = useState('');
	// The query the list on screen answers; a page that arrives for an older one is dropped.
	const shownQuery = useRef('');

	const [cursor, setCursor] = useState<string | null>(null);
	const [loadingMore, setLoadingMore] = useState(false);
	const [moreError, setMoreError] = useState<string | null>(null);
	const sentinelRef = useRef<HTMLDivElement>(null);

	const [bookmarking, setBookmarking] = useState<string[]>([]);

	const [adding, setAdding] = useState(false);
	const [addSaving, setAddSaving] = useState(false);
	const [addError, setAddError] = useState<string | null>(null);
	// The dialog keeps what was typed in it; remounting on each opening is what empties the fields.
	const [addSession, setAddSession] = useState(0);

	// The row stays set after the dialog closes, so its content does not empty while it animates out.
	const [editing, setEditing] = useState<SeriesRow | null>(null);
	const [editOpen, setEditOpen] = useState(false);
	const [editSession, setEditSession] = useState(0);

	useEffect(() => {
		const trimmed = search.trim();

		if (trimmed === query) return;

		const timer = window.setTimeout(() => {
			setQuery(trimmed);
			setListing(true);
			setListError(null);
			setMoreError(null);
		}, SEARCH_DELAY_MS);

		return () => window.clearTimeout(timer);
	}, [search, query]);

	useEffect(() => {
		let cancelled = false;

		apiFetch<SeriesPage>(listPath(query, null), { auth: true })
			.then((page) => {
				if (cancelled) return;

				shownQuery.current = query;
				setRows(inOrder(page.items));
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
	}, [query]);

	const loadMore = useCallback(async () => {
		if (cursor === null || loadingMore || listing) return;

		const asked = shownQuery.current;

		setLoadingMore(true);
		setMoreError(null);

		try {
			const page = await apiFetch<SeriesPage>(listPath(asked, cursor), { auth: true });

			if (shownQuery.current !== asked) return;

			setRows((current) => merge(current, page.items));
			setCursor(page.next_cursor);
		} catch (error: unknown) {
			setMoreError(message(error));
		} finally {
			setLoadingMore(false);
		}
	}, [cursor, loadingMore, listing]);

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

	function keep(saved: SeriesRow) {
		setRows((current) => merge(current, [saved]));
	}

	async function patch(id: string, changes: SeriesChanges): Promise<SeriesRow> {
		const saved = await apiFetch<SeriesRow>(`/series/${id}`, { method: 'PATCH', body: changes, auth: true });

		keep(saved);

		return saved;
	}

	async function toggleBookmark(row: SeriesRow) {
		setBookmarking((current) => [...current, row.id]);

		try {
			await patch(row.id, { bookmarked: !row.bookmarked });
		} catch (error: unknown) {
			toast.error(message(error));
		} finally {
			setBookmarking((current) => current.filter((id) => id !== row.id));
		}
	}

	async function add(title: string, season: number, episode: number) {
		setAddSaving(true);
		setAddError(null);

		try {
			keep(await apiFetch<SeriesRow>('/series', {
				method: 'POST',
				body: { title, season, episode },
				auth: true,
			}));
			setAdding(false);
			toast.success('series added.');
		} catch (error: unknown) {
			// A taken title belongs beside the field that holds it, not in a toast that outlives the dialog.
			setAddError(message(error));
		} finally {
			setAddSaving(false);
		}
	}

	async function remove(id: string) {
		await apiFetch<void>(`/series/${id}`, { method: 'DELETE', auth: true });

		setRows((current) => current.filter((row) => row.id !== id));
		setEditOpen(false);
		toast.success('series deleted.');
	}

	// Asked of the dialogs before they send, so a duplicate already on screen never becomes a 409 in the console.
	const tracked: TrackedTitles = new Map(rows.map((row) => [titleKey(row.title), row.id]));

	function open(row: SeriesRow) {
		setEditing(row);
		setEditSession((count) => count + 1);
		setEditOpen(true);
	}

	return (
		<div className="mx-auto max-w-5xl px-6 pt-10 pb-6">
			<div className="mb-6 flex items-center justify-between gap-4">
				<h1 className="text-body text-ink">series</h1>

				<Tooltip>
					<TooltipTrigger asChild>
						<Button
							variant="outline"
							size="icon"
							type="button"
							aria-label="add series"
							onClick={() => {
								setAddError(null);
								setAddSession((count) => count + 1);
								setAdding(true);
							}}
						>
							<Plus size={16} strokeWidth={1.5} />
						</Button>
					</TooltipTrigger>

					<TooltipContent>add series</TooltipContent>
				</Tooltip>
			</div>

			<div className="relative mb-4">
				<Search
					className="pointer-events-none absolute top-1/2 left-[13px] -translate-y-1/2 text-ink-muted"
					size={16}
					strokeWidth={1.5}
				/>

				<Input
					className="pr-[42px] pl-[42px]"
					type="text"
					placeholder="search"
					aria-label="search series"
					autoComplete="off"
					maxLength={TITLE_MAX}
					value={search}
					onChange={(event) => setSearch(event.target.value)}
				/>

				{listing && rows.length > 0 && (
					<Loader2
						className="absolute top-1/2 right-[13px] -translate-y-1/2 animate-spinner text-ink-muted"
						size={16}
						strokeWidth={1.5}
					/>
				)}
			</div>

			{listing && rows.length === 0 && (
				<Loader2 className="animate-spinner text-ink-muted" size={20} strokeWidth={1.5} />
			)}

			{listError !== null && <p className="text-danger">{listError}</p>}

			{!listing && listError === null && rows.length === 0 && (
				<p className="text-ink-muted">{query === '' ? 'no series yet.' : 'nothing matches.'}</p>
			)}

			{listError === null && rows.length > 0 && (
				<Table className="table-fixed border border-line">
					<TableHeader>
						<TableRow>
							<TableHead>title</TableHead>
							<TableHead className="w-[132px]">last watched</TableHead>
							<TableHead className="w-[58px]">
								<span className="sr-only">bookmarked</span>
							</TableHead>
						</TableRow>
					</TableHeader>

					<TableBody>
						{rows.map((row) => (
							<TableRow
								key={row.id}
								className="cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-accent-blue"
								tabIndex={0}
								aria-label={`open ${row.title}`}
								onClick={() => open(row)}
								onKeyDown={(event) => {
									if (event.target !== event.currentTarget) return;
									if (event.key !== 'Enter' && event.key !== ' ') return;

									event.preventDefault();
									open(row);
								}}
							>
								<TableCell>
									<div className="flex min-w-0 items-center gap-2">
										<Tooltip>
											<TooltipTrigger asChild>
												<span className="truncate text-ink">{row.title}</span>
											</TooltipTrigger>

											<TooltipContent>{row.title}</TooltipContent>
										</Tooltip>

										{row.completed && <Badge variant="outline">completed</Badge>}
									</div>
								</TableCell>

								{/* 500 is the only weight above body the font loads; where you are in a series is what the page is for, so it reads at full ink. */}
								<TableCell className="font-medium text-ink tabular-nums">
									S{row.season}E{row.episode}
								</TableCell>

								<TableCell>
									<Button
										variant="ghost"
										size="icon"
										type="button"
										aria-label={row.bookmarked ? `unbookmark ${row.title}` : `bookmark ${row.title}`}
										aria-pressed={row.bookmarked}
										disabled={bookmarking.includes(row.id)}
										onClick={(event) => {
											event.stopPropagation();
											void toggleBookmark(row);
										}}
										onKeyDown={(event) => event.stopPropagation()}
									>
										<Bookmark
											className={cn(row.bookmarked && 'text-ink')}
											size={16}
											strokeWidth={1.5}
											fill={row.bookmarked ? 'currentColor' : 'none'}
										/>
									</Button>
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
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

			<AddSeriesDialog
				key={`add-${addSession}`}
				tracked={tracked}
				open={adding}
				saving={addSaving}
				error={addError}
				onOpenChange={setAdding}
				onSave={(title, season, episode) => void add(title, season, episode)}
			/>

			<EditSeriesDialog
				key={`edit-${editSession}`}
				series={editing}
				tracked={tracked}
				open={editOpen}
				onOpenChange={setEditOpen}
				onPatch={(changes) => (editing === null ? Promise.reject(new Error('no series')) : patch(editing.id, changes))}
				onDelete={() => (editing === null ? Promise.resolve() : remove(editing.id))}
			/>
		</div>
	);
}

export default Series;
