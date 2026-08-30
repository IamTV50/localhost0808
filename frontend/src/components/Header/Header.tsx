import { useNavigate } from 'react-router';
import { useAuth } from '../../auth/useAuth';
import { Button } from '../ui/button';

function Header() {
	const { status, logout } = useAuth();
	const navigate = useNavigate();

	function handleLogout() {
		logout();
		void navigate('/', { replace: true });
	}

	return (
		/* min-h holds the height while auth resolves, so the page below does not jump when the button appears. */
		<header className="flex min-h-[62px] items-center justify-end gap-3 border-b border-line px-6 py-3">
			{status === 'authed' && (
				/* The palette hovers filled controls with opacity, not a new fill; logging out is worth the exception. */
				<Button
					className="transition-[background-color,border-color] hover:border-danger hover:bg-danger hover:opacity-100"
					type="button"
					onClick={handleLogout}
				>
					log out
				</Button>
			)}
		</header>
	);
}

export default Header;
