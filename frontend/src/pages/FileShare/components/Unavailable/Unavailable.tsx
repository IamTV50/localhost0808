import { TriangleAlert } from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

function Unavailable() {
	return (
		<Alert>
			<TriangleAlert size={16} strokeWidth={1.5} />
			<AlertTitle>file sharing is not available.</AlertTitle>
			<AlertDescription>this server has no storage set up.</AlertDescription>
		</Alert>
	);
}

export default Unavailable;
