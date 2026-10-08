import { Navigate, Outlet } from 'react-router';
import { isAdmin } from './roles';
import { useAuth } from './useAuth';

// Like RequireAuth, a convenience: the admin endpoints refuse a guest whether or not this stands in the way.
function RequireAdmin() {
	const { status, user } = useAuth();

	if (status === 'loading') return null;

	if (!isAdmin(user)) return <Navigate to="/home" replace />;

	return <Outlet />;
}

export default RequireAdmin;
