import { CircleCheck, Info, Loader2, OctagonX, TriangleAlert } from 'lucide-react';
import { Toaster as Sonner } from 'sonner';
import type { ToasterProps } from 'sonner';

/* Adapted from shadcn's generated sonner: next-themes is dropped - the app has no theme provider,
   the dark tokens do it - and the toast is the ordinary raised surface with a line-strong border. */
function Toaster({ ...props }: ToasterProps) {
	return (
		<Sonner
			className="toaster group"
			icons={{
				success: <CircleCheck size={16} strokeWidth={1.5} />,
				info: <Info size={16} strokeWidth={1.5} />,
				warning: <TriangleAlert size={16} strokeWidth={1.5} />,
				error: <OctagonX size={16} strokeWidth={1.5} />,
				loading: <Loader2 className="animate-spinner" size={16} strokeWidth={1.5} />,
			}}
			toastOptions={{
				classNames: {
					toast: 'rounded-none! border! border-line-strong! bg-paper-raised! font-mono! text-control! text-ink! shadow-none!',
					description: 'text-ink-muted!',
				},
			}}
			{...props}
		/>
	);
}

export { Toaster };
