import type { FormEvent } from 'react';
import BackButton from './components/BackButton/BackButton';
import './Login.css';

function Login() {
	function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		console.log('todo: submit login credentials to the backend');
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
					autoFocus
				/>

				<input
					className="login-input"
					type="password"
					name="password"
					placeholder="password"
					autoComplete="current-password"
				/>

				<button className="login-submit" type="submit">log in</button>
			</form>
		</main>
	);
}

export default Login;
