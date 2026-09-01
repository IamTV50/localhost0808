import { Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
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
} from '../../components/ui/alert-dialog';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { ApiError, apiFetch } from '../../lib/api';
import { formatStamp } from '../../lib/utils';
import type { UserSummary } from '../../types';
import type { LoadedUser } from './types';

const USERNAME_MIN = 3;
const PASSWORD_MIN = 8;

function User() {
	// The route cannot match without it; the default is only what the types need.
	const { userId = '' } = useParams();

	// One state rather than three: it carries which id it answers for, so a different id in the url reads as loading again.
	const [loaded, setLoaded] = useState<LoadedUser | null>(null);

	const [username, setUsername] = useState('');
	const [password, setPassword] = useState('');
	const [repeated, setRepeated] = useState('');

	const [confirmUsername, setConfirmUsername] = useState(false);
	const [confirmPassword, setConfirmPassword] = useState(false);

	useEffect(() => {
		let cancelled = false;

		apiFetch<UserSummary>(`/users/${userId}`, { auth: true })
			.then((found) => {
				if (cancelled) return;

				setLoaded({ userId, user: found, error: null });
				setUsername(found.username);
			})
			.catch((cause: unknown) => {
				if (cancelled) return;

				setLoaded({
					userId,
					user: null,
					error: cause instanceof ApiError ? cause.message : 'something went wrong',
				});
			});

		return () => {
			cancelled = true;
		};
	}, [userId]);

	if (loaded === null || loaded.userId !== userId) {
		return (
			<div className="mx-auto max-w-80 px-6 pt-10 pb-6">
				<Loader2 className="animate-spinner text-ink-muted" size={20} strokeWidth={1.5} />
			</div>
		);
	}

	const user = loaded.user;

	if (user === null) {
		return (
			<div className="mx-auto max-w-80 px-6 pt-10 pb-6">
				<p className="text-danger">{loaded.error ?? 'user not found'}</p>
			</div>
		);
	}

	const trimmed = username.trim();
	const renameable = trimmed.length >= USERNAME_MIN && trimmed !== user.username;
	const mismatched = repeated.length > 0 && password !== repeated;
	const changeable = password.length >= PASSWORD_MIN && password === repeated;

	return (
		<div className="mx-auto flex max-w-80 flex-col gap-8 px-6 pt-10 pb-6">
			<div>
				<h1 className="text-body text-ink">{user.username}</h1>
				<p className="text-meta text-ink-faint">created {formatStamp(user.date_created)}</p>
			</div>

			<div className="flex flex-col gap-3">
				<Input
					type="text"
					name="username"
					placeholder="username"
					autoComplete="username"
					minLength={USERNAME_MIN}
					value={username}
					onChange={(event) => setUsername(event.target.value)}
				/>

				<Button
					className="mt-3 w-full"
					type="button"
					disabled={!renameable}
					onClick={() => setConfirmUsername(true)}
				>
					save new username
				</Button>
			</div>

			<div className="flex flex-col gap-3">
				<Input
					type="password"
					name="new-password"
					placeholder="new password"
					autoComplete="new-password"
					minLength={PASSWORD_MIN}
					value={password}
					onChange={(event) => setPassword(event.target.value)}
				/>

				<Input
					type="password"
					name="repeat-password"
					placeholder="repeat new password"
					autoComplete="new-password"
					minLength={PASSWORD_MIN}
					value={repeated}
					onChange={(event) => setRepeated(event.target.value)}
				/>

				{mismatched && <p className="text-meta text-danger">the two passwords are not the same.</p>}

				<Button
					className="mt-3 w-full"
					type="button"
					disabled={!changeable}
					onClick={() => setConfirmPassword(true)}
				>
					change password
				</Button>
			</div>

			<AlertDialog open={confirmUsername} onOpenChange={setConfirmUsername}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>save new username</AlertDialogTitle>
						<AlertDialogDescription>
							<span className="text-ink underline underline-offset-2">{user.username}</span>
							{' '}becomes{' '}
							<span className="text-ink underline underline-offset-2">{trimmed}</span>.
						</AlertDialogDescription>
					</AlertDialogHeader>

					<AlertDialogFooter>
						<AlertDialogCancel>cancel</AlertDialogCancel>

						<AlertDialogAction onClick={() => toast('changing a username is not implemented yet.')}>
							save
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>

			<AlertDialog open={confirmPassword} onOpenChange={setConfirmPassword}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>change password</AlertDialogTitle>
						<AlertDialogDescription>
							the old password stops working the moment this one takes.
						</AlertDialogDescription>
					</AlertDialogHeader>

					<AlertDialogFooter>
						<AlertDialogCancel>cancel</AlertDialogCancel>

						<AlertDialogAction onClick={() => toast('changing a password is not implemented yet.')}>
							confirm
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	);
}

export default User;
