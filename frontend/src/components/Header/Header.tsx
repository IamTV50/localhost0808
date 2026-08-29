import { useNavigate } from 'react-router';
import { useAuth } from '../../auth/useAuth';
import './Header.css';

function Header() {
	const { status, logout } = useAuth();
	const navigate = useNavigate();

	function handleLogout() {
		logout();
		void navigate('/', { replace: true });
	}

	return (
		<header className="header">
			{status === 'authed' && (
				<button className="header-logout" type="button" onClick={handleLogout}>
					log out
				</button>
			)}
		</header>
	);
}

export default Header;
