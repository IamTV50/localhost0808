import { NavLink } from 'react-router';
import LocalhostLink from '../../components/LocalhostLink/LocalhostLink';
import './Home.css';

/* TODO: read the visitor's address from the backend once it exists. */
const VISITOR_IP = '203.0.113.44';

function Home() {
	return (
		<main className="home">
			<h1 className="home-url">
				Did you mean <span className="home-host">localhost</span><span className="home-port">:8080</span>?
			</h1>

			<p className="home-sub">you're not local anymore</p>

			<NavLink className="home-login" to="/login">log in</NavLink>

			<p className="home-meta">
				you are <span className="home-ip">{VISITOR_IP}</span> &nbsp;·&nbsp; that is not 127.0.0.1
			</p>

			<LocalhostLink />
		</main>
	);
}

export default Home;
