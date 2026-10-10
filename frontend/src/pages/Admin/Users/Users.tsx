import { ChevronLeft, ChevronRight, EllipsisVertical, Loader2, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import type { AuthUser } from '@/auth/types';
import { useAuth } from '@/auth/useAuth';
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
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { ApiError, apiFetch } from '@/lib/api';
import { formatStamp } from '@/lib/utils';
import type { Role, UserSummary } from '@/types';
import AddUserDialog from './components/AddUserDialog/AddUserDialog';
import EditUserDialog from './components/EditUserDialog/EditUserDialog';
import RoleMenu from './components/RoleMenu/RoleMenu';
import type { UserPage } from './types';

const PAGE_SIZE = 20;

function message(error: unknown): string {
	return error instanceof ApiError ? error.message : 'something went wrong';
}

function Users() {
	const { user: me, updateUser } = useAuth();

	// Every cursor walked so far, the first page included as null: a keyset list only knows how to go forward, so going back is remembering.
	const [cursors, setCursors] = useState<(string | null)[]>([null]);
	const [index, setIndex] = useState(0);
	const [nextCursor, setNextCursor] = useState<string | null>(null);
	// Bumped to ask for the same page again, which a cursor alone cannot say.
	const [reload, setReload] = useState(0);

	const [users, setUsers] = useState<UserSummary[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

	const [roles, setRoles] = useState<Role[]>([]);
	// The user whose role is being changed, so only that row's menu spins.
	const [changing, setChanging] = useState<string | null>(null);

	const [selected, setSelected] = useState<string[]>([]);
	const [pending, setPending] = useState<string[] | null>(null);
	const [deleting, setDeleting] = useState(false);

	const [adding, setAdding] = useState(false);
	const [addSaving, setAddSaving] = useState(false);
	const [addError, setAddError] = useState<string | null>(null);
	// The dialog keeps what was typed in it; remounting on each opening is what empties the fields.
	const [addSession, setAddSession] = useState(0);

	// The row stays set after the dialog closes, so its content does not empty while it animates out.
	const [editing, setEditing] = useState<UserSummary | null>(null);
	const [editOpen, setEditOpen] = useState(false);
	const [editSaving, setEditSaving] = useState(false);
	const [editError, setEditError] = useState<string | null>(null);
	const [editSession, setEditSession] = useState(0);

	const cursor = cursors[index];

	useEffect(() => {
		let cancelled = false;

		const query = cursor === null
			? `?limit=${PAGE_SIZE}`
			: `?limit=${PAGE_SIZE}&cursor=${encodeURIComponent(cursor)}`;

		apiFetch<UserPage>(`/users${query}`, { auth: true })
			.then((page) => {
				if (cancelled) return;

				setUsers(page.items);
				setNextCursor(page.next_cursor);
				setLoading(false);
			})
			.catch((cause: unknown) => {
				if (cancelled) return;

				setError(message(cause));
				setLoading(false);
			});

		return () => {
			cancelled = true;
		};
	}, [cursor, reload]);

	useEffect(() => {
		let cancelled = false;

		apiFetch<Role[]>('/roles', { auth: true })
			.then((found) => {
				if (!cancelled) setRoles(found);
			})
			.catch((cause: unknown) => {
				if (!cancelled) toast.error(message(cause));
			});

		return () => {
			cancelled = true;
		};
	}, []);

	function toggle(id: string, checked: boolean) {
		setSelected((current) => (checked ? [...current, id] : current.filter((one) => one !== id)));
	}

	function toggleAll(checked: boolean) {
		const onPage = users.filter((user) => user.id !== me?.id).map((user) => user.id);

		setSelected((current) => (checked
			? [...current, ...onPage.filter((id) => !current.includes(id))]
			: current.filter((id) => !onPage.includes(id))));
	}

	// Both pagers put the page into its loading state themselves: the effect that fetches may not set state as it runs.
	function forward() {
		if (nextCursor === null) return;

		// A page already walked has its cursor already remembered; only a new one appends.
		setCursors((current) => (index + 1 < current.length ? current : [...current, nextCursor]));
		setIndex((current) => current + 1);
		setLoading(true);
		setError(null);
	}

	function back() {
		setIndex((current) => current - 1);
		setLoading(true);
		setError(null);
	}

	// Rows the list no longer holds make every remembered cursor a guess, so a write starts the walk again from the top.
	function restart() {
		setCursors([null]);
		setIndex(0);
		setReload((count) => count + 1);
		setLoading(true);
		setError(null);
	}

	async function addUser(username: string, password: string, roleId: number) {
		setAddSaving(true);
		setAddError(null);

		try {
			await apiFetch<AuthUser>('/users/register', {
				method: 'POST',
				body: { username, password, role_id: roleId },
				auth: true,
			});

			setAdding(false);
			toast.success('user added.');
			restart();
		} catch (cause: unknown) {
			// A taken username belongs beside the field that holds it, not in a toast that outlives the dialog.
			setAddError(message(cause));
		} finally {
			setAddSaving(false);
		}
	}

	// Swapped in place rather than restarted: the row keeps its spot in the list, so every remembered cursor still holds.
	async function changeRole(userId: string, roleId: number) {
		setChanging(userId);

		try {
			const changed = await apiFetch<UserSummary>(`/users/${userId}/role`, {
				method: 'PATCH',
				body: { role_id: roleId },
				auth: true,
			});

			setUsers((current) => current.map((user) => (user.id === changed.id ? changed : user)));
			toast.success('role changed.');
		} catch (cause: unknown) {
			toast.error(message(cause));
		} finally {
			setChanging(null);
		}
	}

	// The rename and the reset are two requests; a rename that lands before a failed reset is already in the row, and in what the dialog compares against.
	async function editUser(user: UserSummary, username: string | null, password: string | null) {
		setEditSaving(true);
		setEditError(null);

		try {
			if (username !== null) {
				const saved = await apiFetch<AuthUser>(`/users/${user.id}`, {
					method: 'PATCH',
					body: { username },
					auth: true,
				});

				const renamed = { ...user, username: saved.username };

				setUsers((current) => current.map((one) => (one.id === saved.id ? renamed : one)));
				setEditing(renamed);
				if (saved.id === me?.id) updateUser(saved);
			}

			if (password !== null) {
				await apiFetch<void>(`/users/${user.id}/password/reset`, {
					method: 'PATCH',
					body: { new_password: password },
					auth: true,
				});
			}

			setEditOpen(false);
			toast.success('user saved.');
		} catch (cause: unknown) {
			setEditError(message(cause));
		} finally {
			setEditSaving(false);
		}
	}

	async function removeUsers(ids: string[]) {
		setPending(null);
		setDeleting(true);

		try {
			await apiFetch<void>('/users', { method: 'DELETE', body: { ids }, auth: true });

			setSelected((current) => current.filter((id) => !ids.includes(id)));
			toast.success(ids.length === 1 ? 'user deleted.' : `${ids.length} users deleted.`);
			restart();
		} catch (cause: unknown) {
			toast.error(message(cause));
		} finally {
			setDeleting(false);
		}
	}

	// Deleting yourself is refused by the api, so you cannot be picked for it here either.
	const selectable = users.filter((user) => user.id !== me?.id);
	const selectedHere = selectable.filter((user) => selected.includes(user.id)).length;
	const first = users.length === 0 ? 0 : index * PAGE_SIZE + 1;
	const last = index * PAGE_SIZE + users.length;
	const pendingName = pending?.length === 1
		? users.find((user) => user.id === pending[0])?.username
		: undefined;

	return (
		<div className="mx-auto max-w-5xl px-6 pt-10 pb-6">
			<div className="mb-6 flex items-center justify-between gap-4">
				<h1 className="text-body text-ink">users</h1>

				<div className="flex items-center gap-3">
					<Tooltip>
						<TooltipTrigger asChild>
							<Button
								className="text-danger transition-[border-color,color] hover:border-danger"
								variant="outline"
								size="icon"
								type="button"
								aria-label="delete selected users"
								disabled={selected.length === 0 || deleting}
								onClick={() => setPending(selected)}
							>
								{deleting
									? <Loader2 className="animate-spinner" size={16} strokeWidth={1.5} />
									: <Trash2 size={16} strokeWidth={1.5} />}
							</Button>
						</TooltipTrigger>

						<TooltipContent>delete selected</TooltipContent>
					</Tooltip>

					<Tooltip>
						<TooltipTrigger asChild>
							<Button
								variant="outline"
								size="icon"
								type="button"
								aria-label="add user"
								onClick={() => {
									setAddError(null);
									setAddSession((count) => count + 1);
									setAdding(true);
								}}
							>
								<Plus size={16} strokeWidth={1.5} />
							</Button>
						</TooltipTrigger>

						<TooltipContent>add user</TooltipContent>
					</Tooltip>
				</div>
			</div>

			{loading && <Loader2 className="animate-spinner text-ink-muted" size={20} strokeWidth={1.5} />}

			{error !== null && <p className="text-danger">{error}</p>}

			{!loading && error === null && (
				<>
					<Table className="border border-line">
						<TableHeader>
							<TableRow>
								<TableHead className="w-[1%]">
									<Checkbox
										checked={selectable.length > 0 && selectedHere === selectable.length}
										onCheckedChange={(checked) => toggleAll(checked === true)}
										aria-label="select every user on this page"
									/>
								</TableHead>
								<TableHead>username</TableHead>
								<TableHead>role</TableHead>
								<TableHead>date created</TableHead>
								<TableHead className="w-[1%]">
									<span className="sr-only">more</span>
								</TableHead>
							</TableRow>
						</TableHeader>

						<TableBody>
							{users.map((user) => (
								<TableRow
									key={user.id}
									data-state={selected.includes(user.id) ? 'selected' : undefined}
								>
									<TableCell className="w-[1%]">
										<Checkbox
											checked={selected.includes(user.id)}
											disabled={user.id === me?.id}
											onCheckedChange={(checked) => toggle(user.id, checked === true)}
											aria-label={user.id === me?.id
												? 'you cannot select yourself'
												: `select ${user.username}`}
										/>
									</TableCell>

									<TableCell className="text-ink">{user.username}</TableCell>

									<TableCell>
										<RoleMenu
											user={user}
											roles={roles}
											mine={user.id === me?.id}
											changing={changing === user.id}
											onChange={(roleId) => void changeRole(user.id, roleId)}
										/>
									</TableCell>

									<TableCell className="text-ink-muted">{formatStamp(user.date_created)}</TableCell>

									<TableCell className="w-[1%]">
										<DropdownMenu>
											<DropdownMenuTrigger asChild>
												<Button
													variant="ghost"
													size="icon"
													type="button"
													aria-label={`more for ${user.username}`}
												>
													<EllipsisVertical size={16} strokeWidth={1.5} />
												</Button>
											</DropdownMenuTrigger>

											<DropdownMenuContent align="end">
												<DropdownMenuItem
													onSelect={() => {
														setEditing(user);
														setEditError(null);
														setEditSession((count) => count + 1);
														setEditOpen(true);
													}}
												>
													edit
												</DropdownMenuItem>

												<DropdownMenuItem
													variant="destructive"
													disabled={user.id === me?.id}
													onSelect={() => setPending([user.id])}
												>
													delete
												</DropdownMenuItem>
											</DropdownMenuContent>
										</DropdownMenu>
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>

					{users.length === 0 && <p className="mt-4 text-ink-muted">no users.</p>}

					<div className="mt-4 flex items-center justify-end gap-3">
						<Button
							variant="outline"
							size="icon"
							type="button"
							aria-label="previous page"
							disabled={index === 0}
							onClick={back}
						>
							<ChevronLeft size={16} strokeWidth={1.5} />
						</Button>

						<p className="text-meta text-ink-muted">{first} - {last}</p>

						<Button
							variant="outline"
							size="icon"
							type="button"
							aria-label="next page"
							disabled={nextCursor === null}
							onClick={forward}
						>
							<ChevronRight size={16} strokeWidth={1.5} />
						</Button>
					</div>
				</>
			)}

			<AlertDialog open={pending !== null} onOpenChange={(open) => !open && setPending(null)}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>
							{pendingName === undefined
								? `delete ${pending?.length ?? 0} selected users`
								: 'delete this user'}
						</AlertDialogTitle>
						<AlertDialogDescription>
							{pendingName === undefined
								? `are you sure you want to delete ${pending?.length ?? 0} selected users? they go for good, notes and all.`
								: (
									<>
										<span className="text-ink underline underline-offset-2">{pendingName}</span>
										{' '}goes for good, notes and all.
									</>
								)}
							{' '}there is no undo.
						</AlertDialogDescription>
					</AlertDialogHeader>

					<AlertDialogFooter>
						<AlertDialogCancel>cancel</AlertDialogCancel>

						<AlertDialogAction
							variant="destructive"
							onClick={() => void removeUsers(pending ?? [])}
						>
							delete
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>

			<AddUserDialog
				key={`add-${addSession}`}
				open={adding}
				saving={addSaving}
				error={addError}
				roles={roles}
				onOpenChange={setAdding}
				onSave={(username, password, roleId) => void addUser(username, password, roleId)}
			/>

			<EditUserDialog
				key={`edit-${editSession}`}
				user={editing}
				mine={editing !== null && editing.id === me?.id}
				open={editOpen}
				saving={editSaving}
				error={editError}
				onOpenChange={setEditOpen}
				onSave={(username, password) => {
					if (editing !== null) void editUser(editing, username, password);
				}}
			/>
		</div>
	);
}

export default Users;
