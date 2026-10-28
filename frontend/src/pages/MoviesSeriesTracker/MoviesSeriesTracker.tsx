import { Link } from 'react-router';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';

function MoviesSeriesTracker() {
	return (
		<div className="mx-auto max-w-5xl px-6 pt-10 pb-6">
			<h1 className="mb-6 text-body text-ink">movies and series tracker</h1>

			<div className="grid max-w-sm grid-cols-2 gap-3">
				<Button variant="outline" type="button" onClick={() => toast('movies are coming soon.')}>
					movies
				</Button>

				<Button variant="outline" asChild>
					<Link to="/movies-series-tracker/series">series</Link>
				</Button>
			</div>
		</div>
	);
}

export default MoviesSeriesTracker;
