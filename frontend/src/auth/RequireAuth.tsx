import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from './useAuth';

// A convenience, not a security boundary: deleting this would make the app worse to use and no less safe.
function RequireAuth() {
	const { status } = useAuth();
	const location = useLocation();

	// Still asking the backend. A flash of the login page for someone signed in reads worse than a blank frame.
	if (status === 'loading') return null;

	if (status === 'anon') {
		return <Navigate to="/login" replace state={{ from: location.pathname }} />;
	}

	return <Outlet />;
}

export default RequireAuth;
