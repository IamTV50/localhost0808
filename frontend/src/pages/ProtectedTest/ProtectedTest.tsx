import { useNavigate } from 'react-router';
import { useAuth } from '../../auth/useAuth';
import './ProtectedTest.css';

function ProtectedTest() {
	const { logout } = useAuth();
	const navigate = useNavigate();

	function handleLogout() {
		logout();
		void navigate('/', { replace: true });
	}

	return (
		<main className="protected-test">
			<button className="protected-test-logout" type="button" onClick={handleLogout}>
				log out
			</button>

			<p className="protected-test-body">
				Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor
				incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud
				exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute
				irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla
				pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia
				deserunt mollit anim id est laborum.
			</p>
		</main>
	);
}

export default ProtectedTest;
