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
import {
	PASSWORD_MAX,
	PASSWORD_MIN,
	USERNAME_MAX,
	USERNAME_MIN,
	passwordFault,
	usernameFault,
} from '@/validation';
import type { EditUserDialogProps } from '../../types';

function EditUserDialog({ user, mine, open, saving, error, onOpenChange, onSave }: EditUserDialogProps) {
	const [username, setUsername] = useState(user?.username ?? '');
	const [password, setPassword] = useState('');
	const [confirming, setConfirming] = useState(false);

	const trimmed = username.trim();
	const nameFault = trimmed.length === 0 ? null : usernameFault(trimmed);
	const wordFault = password.length === 0 ? null : passwordFault(password);
	const renaming = trimmed.length > 0 && trimmed !== user?.username;
	const resetting = password.length > 0;
	const complete = (renaming || resetting) && nameFault === null && wordFault === null;

	// The confirmation replaces the dialog rather than stacking on it: two modal layers at once left the page unclickable. The fields live here, so cancelling brings them back as typed.
	return (
		<>
			<Dialog open={open && !confirming} onOpenChange={onOpenChange}>
				<DialogContent className="sm:max-w-sm">
					<DialogHeader>
						<DialogTitle>edit user</DialogTitle>
						<DialogDescription>
							a new username, a new password, or both. the password is a reset: no current one is
							asked for, so hand the new one over and changing it is on them.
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
			</Dialog>

			<AlertDialog open={open && confirming} onOpenChange={setConfirming}>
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
							{resetting && (
								'the old password stops working the moment this one takes. a session already signed in keeps running until its token expires. '
							)}
							{mine && (
								<span className="text-ink">
									this is your own account: you are changing your own
									{renaming && resetting ? ' username and password' : renaming ? ' username' : ' password'}.
								</span>
							)}
						</AlertDialogDescription>
					</AlertDialogHeader>

					<AlertDialogFooter>
						<AlertDialogCancel>cancel</AlertDialogCancel>

						<AlertDialogAction
							onClick={() => onSave(renaming ? trimmed : null, resetting ? password : null)}
						>
							save
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}

export default EditUserDialog;
