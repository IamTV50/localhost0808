import { Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { NavLink, useParams } from 'react-router';
import { toast } from 'sonner';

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
import { Input } from '@/components/ui/input';
import { api, ApiError, unwrap } from '@/lib/api';
import { formatStamp } from '@/lib/utils';
import type { UserSummary } from '@/types';
import {
	PASSWORD_MAX,
	PASSWORD_MIN,
	USERNAME_MAX,
	USERNAME_MIN,
	passwordFault,
	passwordLengthFault,
	usernameFault,
} from '@/validation';
import ActiveSessions from './components/ActiveSessions/ActiveSessions';
import type { LoadedUser } from './types';

function message(error: unknown): string {
	return error instanceof ApiError ? error.message : 'something went wrong';
}

function User() {
	// The route cannot match without it; the default is only what the types need.
	const { userId = '' } = useParams();
	const { updateUser, logout } = useAuth();

	// One state rather than three: it carries which id it answers for, so a different id in the url reads as loading again.
	const [loaded, setLoaded] = useState<LoadedUser | null>(null);

	const [username, setUsername] = useState('');
	const [current, setCurrent] = useState('');
	const [password, setPassword] = useState('');
	const [repeated, setRepeated] = useState('');

	const [confirmUsername, setConfirmUsername] = useState(false);
	const [confirmPassword, setConfirmPassword] = useState(false);

	const [saving, setSaving] = useState<'username' | 'password' | null>(null);
	const [usernameError, setUsernameError] = useState<string | null>(null);
	const [passwordError, setPasswordError] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;

		unwrap(api.GET('/api/users/{user_id}', { params: { path: { user_id: userId } } }))
			.then((found) => {
				if (cancelled) return;

				setLoaded({ userId, user: found, error: null, missing: false });
				setUsername(found.username);
			})
			.catch((cause: unknown) => {
				if (cancelled) return;

				// A 422 is an id that is not a uuid at all, which is as missing as any other.
				const missing = cause instanceof ApiError && (cause.status === 404 || cause.status === 422);

				setLoaded({ userId, user: null, error: message(cause), missing });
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

	// The api answers somebody else's account exactly as it answers a missing one, so this page cannot tell them apart either.
	if (user === null && loaded.missing) {
		return (
			<div className="flex h-full flex-col items-center justify-center p-6 text-center">
				<h1 className="mb-5 text-[clamp(2.75rem,12vw,4rem)] leading-none font-medium">404</h1>

				<p className="mb-[0.4rem] text-[clamp(1.125rem,5vw,1.375rem)] leading-[1.45]">there is no such user.</p>

				<p className="mb-10 text-body text-ink-muted">or there is, and it is not yours.</p>

				<Button asChild size="wide">
					<NavLink to="/home">cd /</NavLink>
				</Button>
			</div>
		);
	}

	if (user === null) {
		return (
			<div className="mx-auto max-w-80 px-6 pt-10 pb-6">
				<p className="text-danger">{loaded.error ?? 'something went wrong'}</p>
			</div>
		);
	}

	const trimmed = username.trim();
	const nameFault = trimmed.length === 0 ? null : usernameFault(trimmed);
	const newFault = password.length === 0 ? null : passwordFault(password);
	const mismatched = repeated.length > 0 && password !== repeated;

	const renameable = saving === null
		&& nameFault === null
		&& trimmed.length > 0
		&& trimmed !== user.username;

	const changeable = saving === null
		&& passwordLengthFault(current) === null
		&& newFault === null
		&& password.length > 0
		&& password === repeated;

	// The narrowed `user` is not narrowed inside a hoisted declaration, so the account it answers for is passed in.
	async function saveUsername(account: UserSummary) {
		setConfirmUsername(false);
		setSaving('username');
		setUsernameError(null);

		try {
			const saved = await unwrap(api.PATCH('/api/users/{user_id}', {
				params: { path: { user_id: userId } },
				body: { username: trimmed },
			}));

			setLoaded({ userId, user: { ...account, username: saved.username }, error: null, missing: false });
			setUsername(saved.username);
			// The api only ever answers with your own account, so the identity behind the session is always the one that just changed.
			updateUser(saved);
			toast.success('username saved.');
		} catch (error: unknown) {
			setUsernameError(message(error));
		} finally {
			setSaving(null);
		}
	}

	async function savePassword() {
		setConfirmPassword(false);
		setSaving('password');
		setPasswordError(null);

		try {
			await unwrap(api.PATCH('/api/users/{user_id}/password', {
				params: { path: { user_id: userId } },
				body: { current_password: current, new_password: password },
			}));
		} catch (error: unknown) {
			setPasswordError(message(error));
			setSaving(null);

			return;
		}

		// The change ended every session of yours, this one included, so the server has already let go of it. No toast: the toaster lives in the shell, which login is outside of.
		logout();
	}

	return (
		<div className="flex flex-col items-center gap-8 px-6 pt-10 pb-6">
			<div className="flex w-full max-w-80 flex-col gap-8">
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
						maxLength={USERNAME_MAX}
						value={username}
						disabled={saving !== null}
						onChange={(event) => setUsername(event.target.value)}
					/>

					{nameFault !== null && <p className="text-meta text-danger">{nameFault}</p>}

					{usernameError !== null && <p className="text-meta text-danger">{usernameError}</p>}

					<Button
						className="mt-3 w-full"
						type="button"
						disabled={!renameable}
						onClick={() => setConfirmUsername(true)}
					>
						{saving === 'username'
							? <Loader2 className="animate-spinner" size={16} strokeWidth={1.5} />
							: 'save new username'}
					</Button>
				</div>

				<div className="flex flex-col gap-3">
					<Input
						type="password"
						name="current-password"
						placeholder="current password"
						autoComplete="current-password"
						minLength={PASSWORD_MIN}
						maxLength={PASSWORD_MAX}
						value={current}
						disabled={saving !== null}
						onChange={(event) => setCurrent(event.target.value)}
					/>

					<Input
						type="password"
						name="new-password"
						placeholder="new password"
						autoComplete="new-password"
						minLength={PASSWORD_MIN}
						maxLength={PASSWORD_MAX}
						value={password}
						disabled={saving !== null}
						onChange={(event) => setPassword(event.target.value)}
					/>

					<Input
						type="password"
						name="repeat-password"
						placeholder="repeat new password"
						autoComplete="new-password"
						minLength={PASSWORD_MIN}
						maxLength={PASSWORD_MAX}
						value={repeated}
						disabled={saving !== null}
						onChange={(event) => setRepeated(event.target.value)}
					/>

					{newFault !== null && <p className="text-meta text-danger">{newFault}</p>}

					{mismatched && <p className="text-meta text-danger">the two passwords are not the same.</p>}

					{passwordError !== null && <p className="text-meta text-danger">{passwordError}</p>}

					<Button
						className="mt-3 w-full"
						type="button"
						disabled={!changeable}
						onClick={() => setConfirmPassword(true)}
					>
						{saving === 'password'
							? <Loader2 className="animate-spinner" size={16} strokeWidth={1.5} />
							: 'change password'}
					</Button>
				</div>
			</div>

			<ActiveSessions userId={userId} />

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

						<AlertDialogAction onClick={() => void saveUsername(user)}>save</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>

			<AlertDialog open={confirmPassword} onOpenChange={setConfirmPassword}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>change password</AlertDialogTitle>
						<AlertDialogDescription>
							the old password stops working the moment this one takes, and every session signed in as
							you ends, this one included. you log in again with the new one.
						</AlertDialogDescription>
					</AlertDialogHeader>

					<AlertDialogFooter>
						<AlertDialogCancel>cancel</AlertDialogCancel>

						<AlertDialogAction onClick={() => void savePassword()}>confirm</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	);
}

export default User;
