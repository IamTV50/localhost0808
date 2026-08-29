import { useState } from 'react';
import type { FormEvent } from 'react';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../../auth/useAuth';
import { ApiError } from '../../lib/api';
import BackButton from './components/BackButton/BackButton';
import type { LoginLocationState } from './types';
import './Login.css';

const LANDING = '/protectedtest';

function Login() {
	const { status, login } = useAuth();
	const navigate = useNavigate();
	const location = useLocation();

	const [username, setUsername] = useState('');
	const [password, setPassword] = useState('');
	const [showPassword, setShowPassword] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	if (status === 'authed') return <Navigate to={LANDING} replace />;

	const complete = username.length >= 3 && password.length >= 8;

	async function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();

		setError(null);
		setSubmitting(true);

		try {
			await login(username, password);

			const state = location.state as LoginLocationState | null;
			await navigate(state?.from ?? LANDING, { replace: true });
		} catch (cause) {
			// The backend's message is already the one to show; anything else never reached it.
			setError(cause instanceof ApiError ? cause.message : 'server error');
			setSubmitting(false);
		}
	}

	return (
		<main className="login">
			<BackButton to="/" />

			<form className="login-form" onSubmit={handleSubmit}>
				<input
					className="login-input"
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

				<div className="login-field">
					<input
						className="login-input login-input-password"
						type={showPassword ? 'text' : 'password'}
						name="password"
						placeholder="password"
						autoComplete="current-password"
						minLength={8}
						value={password}
						onChange={(event) => setPassword(event.target.value)}
						disabled={submitting}
					/>

					<button
						className="login-reveal"
						type="button"
						onClick={() => setShowPassword((shown) => !shown)}
						aria-label={showPassword ? 'hide password' : 'show password'}
						aria-pressed={showPassword}
					>
						{showPassword
							? <EyeOff size={16} strokeWidth={1.5} />
							: <Eye size={16} strokeWidth={1.5} />}
					</button>
				</div>

				{error !== null && <p className="login-error">{error}</p>}

				<button className="login-submit" type="submit" disabled={submitting || !complete}>
					{submitting
						? <Loader2 className="login-spinner" size={16} strokeWidth={1.5} />
						: 'log in'}
				</button>
			</form>
		</main>
	);
}

export default Login;
