import { Loader2 } from 'lucide-react';
import { useState } from 'react';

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
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
	PASSWORD_MAX,
	PASSWORD_MIN,
	USERNAME_MAX,
	USERNAME_MIN,
	passwordFault,
	usernameFault,
} from '@/validation';
import type { EditUserDialogProps } from '../../types';

function EditUserDialog({ user, mine, roles, open, saving, error, onOpenChange, onSave, onRevokeSessions }: EditUserDialogProps) {
	const [username, setUsername] = useState(user?.username ?? '');
	const [password, setPassword] = useState('');
	// A string because radix's select only holds strings; it becomes the id again on the way out.
	const [roleId, setRoleId] = useState(user === null ? '' : String(user.role.id));
	const [confirming, setConfirming] = useState(false);
	const [revoking, setRevoking] = useState(false);

	const trimmed = username.trim();
	const nameFault = trimmed.length === 0 ? null : usernameFault(trimmed);
	const wordFault = password.length === 0 ? null : passwordFault(password);
	const renaming = trimmed.length > 0 && trimmed !== user?.username;
	const resetting = password.length > 0;
	// Your own role is never offered: the api refuses it, which is also what keeps an admin alive.
	const reroling = !mine && roleId !== '' && Number(roleId) !== user?.role.id;
	const newRole = roles.find((role) => role.id === Number(roleId))?.name.toLowerCase();
	const complete = (renaming || resetting || reroling) && nameFault === null && wordFault === null;

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-sm">
				<DialogHeader>
					<DialogTitle>edit user</DialogTitle>
					<DialogDescription>
						a new username, role or password. the password is a reset: no current one is asked
						for, so hand the new one over and changing it is on them.
					</DialogDescription>
				</DialogHeader>

				<div className="flex flex-col gap-3">
					<Input
						type="text"
						name="username"
						placeholder="username"
						autoComplete="off"
						minLength={USERNAME_MIN}
						maxLength={USERNAME_MAX}
						value={username}
						disabled={saving}
						onChange={(event) => setUsername(event.target.value)}
					/>

					<Select value={roleId} onValueChange={setRoleId} disabled={saving || mine}>
						<SelectTrigger aria-label="role">
							<SelectValue placeholder="role" />
						</SelectTrigger>

						<SelectContent>
							{roles.map((role) => (
								<SelectItem key={role.id} value={String(role.id)}>
									{role.name.toLowerCase()}
								</SelectItem>
							))}
						</SelectContent>
					</Select>

					{mine && <p className="text-meta text-ink-muted">your own role is not yours to change.</p>}

					<Input
						type="password"
						name="new-password"
						placeholder="new password, or leave it empty"
						autoComplete="new-password"
						minLength={PASSWORD_MIN}
						maxLength={PASSWORD_MAX}
						value={password}
						disabled={saving}
						onChange={(event) => setPassword(event.target.value)}
					/>

					{nameFault !== null && <p className="text-meta text-danger">{nameFault}</p>}

					{wordFault !== null && <p className="text-meta text-danger">{wordFault}</p>}

					<Button
						className="mt-3 self-center"
						variant="destructive-outline"
						type="button"
						disabled={saving}
						onClick={() => setRevoking(true)}
					>
						revoke all sessions
					</Button>
				</div>

				<DialogFooter>
					{error !== null && <p className="mr-auto self-center text-meta text-danger">{error}</p>}

					<DialogClose asChild>
						<Button variant="outline" type="button" disabled={saving}>cancel</Button>
					</DialogClose>

					<Button
						type="button"
						disabled={!complete || saving}
						onClick={() => setConfirming(true)}
					>
						{saving
							? <Loader2 className="animate-spinner" size={16} strokeWidth={1.5} />
							: 'save'}
					</Button>
				</DialogFooter>
			</DialogContent>

			<AlertDialog open={confirming} onOpenChange={setConfirming}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>save changes</AlertDialogTitle>
						<AlertDialogDescription>
							{renaming && (
								<>
									<span className="text-ink underline underline-offset-2">{user?.username}</span>
									{' '}becomes{' '}
									<span className="text-ink underline underline-offset-2">{trimmed}</span>.{' '}
								</>
							)}
							{reroling && (
								<>
									the role{' '}
									<span className="text-ink underline underline-offset-2">{user?.role.name.toLowerCase()}</span>
									{' '}becomes{' '}
									<span className="text-ink underline underline-offset-2">{newRole}</span>.{' '}
								</>
							)}
							{resetting && (mine
								? 'the old password stops working the moment this one takes, and every session of yours ends, this one included. '
								: 'the old password stops working the moment this one takes, and every session signed in as them ends. '
							)}
							{mine && (
								<span className="text-danger">
									this is your own account: you are changing your own
									{renaming && resetting ? ' username and password' : renaming ? ' username' : ' password'}.
								</span>
							)}
						</AlertDialogDescription>
					</AlertDialogHeader>

					<AlertDialogFooter>
						<AlertDialogCancel>cancel</AlertDialogCancel>

						<AlertDialogAction
							onClick={() => onSave({
								username: renaming ? trimmed : null,
								password: resetting ? password : null,
								roleId: reroling ? Number(roleId) : null,
							})}
						>
							save
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>

			<AlertDialog open={revoking} onOpenChange={setRevoking}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>revoke all sessions</AlertDialogTitle>
						<AlertDialogDescription>
							{mine
								? 'every other session of yours ends. this one stays.'
								: <>
									every session signed in as{' '}
									<span className="text-ink underline underline-offset-2">{user?.username}</span>
									{' '}ends. they log in again.
								</>}
						</AlertDialogDescription>
					</AlertDialogHeader>

					<AlertDialogFooter>
						<AlertDialogCancel>cancel</AlertDialogCancel>

						<AlertDialogAction
							variant="destructive"
							onClick={() => {
								setRevoking(false);
								onRevokeSessions();
							}}
						>
							revoke
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</Dialog>
	);
}

export default EditUserDialog;
