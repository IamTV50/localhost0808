import { useState } from 'react';
import type { FormEvent } from 'react';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { Navigate, useLocation } from 'react-router';
import { useAuth } from '@/auth/useAuth';
import ThemeToggle from '@/components/ThemeToggle/ThemeToggle';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { ApiError } from '@/lib/api';
import BackButton from './components/BackButton/BackButton';
import type { LoginLocationState } from './types';

const LANDING = '/home';

function Login() {
	const { status, login } = useAuth();
	const location = useLocation();

	const [username, setUsername] = useState('');
	const [password, setPassword] = useState('');
	const [showPassword, setShowPassword] = useState(false);
	const [remember, setRemember] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	// The only redirect after a login: a navigate() in handleSubmit raced this one, and whichever ran first decided where you landed.
	if (status === 'authed') return <Navigate to={(location.state as LoginLocationState | null)?.from ?? LANDING} replace />;

	const complete = username.length >= 3 && password.length >= 8;

	async function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();

		setError(null);
		setSubmitting(true);

		try {
			await login(username, password, remember);
		} catch (cause) {
			// The backend's message is already the one to show; anything else never reached it.
			setError(cause instanceof ApiError ? cause.message : 'server error');
			// Only a 401 says the credentials were wrong; anything else keeps what was typed for another try.
			if (cause instanceof ApiError && cause.status === 401) setPassword('');
			setSubmitting(false);
		}
	}

	return (
		<main className="relative flex h-full items-center justify-center p-6">
			<BackButton to="/" />
			<ThemeToggle className="absolute top-6 right-6" />

			<form className="flex w-full max-w-80 flex-col gap-3" onSubmit={handleSubmit}>
				<Input
					type="text"
					name="username"
					placeholder="username"
					autoComplete="username"
					minLength={3}
					value={username}
					onChange={(event) => setUsername(event.target.value)}
					disabled={submitting}
					autoFocus
				/>

				<div className="relative flex">
					<Input
						className="pr-10"
						type={showPassword ? 'text' : 'password'}
						name="password"
						placeholder="password"
						autoComplete="current-password"
						minLength={8}
						value={password}
						onChange={(event) => setPassword(event.target.value)}
						disabled={submitting}
					/>

					<Button
						className="absolute top-0 right-0 h-full w-[34px] border-0 p-0"
						variant="ghost"
						size="icon"
						type="button"
						onClick={() => setShowPassword((shown) => !shown)}
						aria-label={showPassword ? 'hide password' : 'show password'}
						aria-pressed={showPassword}
					>
						{showPassword
							? <EyeOff size={16} strokeWidth={1.5} />
							: <Eye size={16} strokeWidth={1.5} />}
					</Button>
				</div>

				<label className="flex cursor-pointer items-center gap-2 text-meta text-ink-muted">
					<Checkbox
						name="remember"
						checked={remember}
						onCheckedChange={(checked) => setRemember(checked === true)}
						disabled={submitting}
					/>
					remember me for 30 days
				</label>

				{error !== null && <p className="text-meta text-danger">{error}</p>}

				<Button className="mt-3 h-10 w-full" type="submit" disabled={submitting || !complete}>
					{submitting
						? <Loader2 className="animate-spinner" size={16} strokeWidth={1.5} />
						: 'log in'}
				</Button>
			</form>
		</main>
	);
}

export default Login;
