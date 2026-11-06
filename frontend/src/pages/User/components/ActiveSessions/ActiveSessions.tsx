import { Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { useAuth } from '@/auth/useAuth';
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { api, ApiError, unwrap } from '@/lib/api';
import { formatStamp } from '@/lib/utils';
import { describeAgent } from '../../agent';
import type { ActiveSessionsProps, LoadedSessions, RevokeScope } from '../../types';

function message(error: unknown): string {
	return error instanceof ApiError ? error.message : 'something went wrong';
}

function ActiveSessions({ userId }: ActiveSessionsProps) {
	const { logout } = useAuth();

	const [loaded, setLoaded] = useState<LoadedSessions | null>(null);
	const [busy, setBusy] = useState<string | null>(null);
	const [confirming, setConfirming] = useState<RevokeScope | null>(null);

	useEffect(() => {
		let cancelled = false;

		unwrap(api.GET('/api/users/{user_id}/sessions', { params: { path: { user_id: userId } } }))
			.then((sessions) => {
				if (!cancelled) setLoaded({ userId, sessions, error: null });
			})
			.catch((cause: unknown) => {
				if (!cancelled) setLoaded({ userId, sessions: [], error: message(cause) });
			});

		return () => {
			cancelled = true;
		};
	}, [userId]);

	async function revokeOne(sessionId: string) {
		setBusy(sessionId);

		try {
			await unwrap(api.DELETE('/api/users/{user_id}/sessions/{session_id}', {
				params: { path: { user_id: userId, session_id: sessionId } },
			}));

			setLoaded((current) => current === null
				? current
				: { ...current, sessions: current.sessions.filter((one) => one.id !== sessionId) });
			toast.success('session revoked.');
		} catch (cause: unknown) {
			toast.error(message(cause));
		} finally {
			setBusy(null);
		}
	}

	async function revokeAll(scope: RevokeScope) {
		setConfirming(null);
		setBusy(scope);

		try {
			await unwrap(api.DELETE('/api/users/{user_id}/sessions', {
				params: { path: { user_id: userId }, query: { keep_current: scope === 'others' } },
			}));
		} catch (cause: unknown) {
			toast.error(message(cause));
			setBusy(null);

			return;
		}

		setBusy(null);

		// This session is among them, so the server has already let go of it; this drops it here too.
		if (scope === 'all') {
			logout();

			return;
		}

		setLoaded((current) => current === null
			? current
			: { ...current, sessions: current.sessions.filter((one) => one.current) });
		toast.success('other sessions revoked.');
	}

	if (loaded === null || loaded.userId !== userId) {
		return <Loader2 className="animate-spinner text-ink-muted" size={20} strokeWidth={1.5} />;
	}

	const others = loaded.sessions.filter((one) => !one.current).length;

	return (
		<section className="flex w-full max-w-[max(20rem,80%)] flex-col gap-3" aria-label="active sessions">
			<h2 className="text-body text-ink">active sessions</h2>

			{loaded.error !== null && <p className="text-meta text-danger">{loaded.error}</p>}

			<ul className="divide-y divide-line border border-line">
				{loaded.sessions.map((one) => (
					<li key={one.id} className="flex flex-col gap-2 px-3 py-3">
						<div className="flex items-center justify-between gap-3">
							<p className="min-w-0 break-words text-ink">{describeAgent(one.user_agent)}</p>

							{one.current
								? <Badge variant="outline">this session</Badge>
								: (
									<Button
										variant="destructive-outline"
										type="button"
										disabled={busy !== null}
										onClick={() => void revokeOne(one.id)}
										aria-label={`revoke ${describeAgent(one.user_agent)}, last active ${formatStamp(one.date_last_used)}`}
									>
										{busy === one.id
											? <Loader2 className="animate-spinner" size={16} strokeWidth={1.5} />
											: 'revoke'}
									</Button>
								)}
						</div>

						<div className="flex flex-wrap gap-x-4 text-meta text-ink-faint">
							<p>{one.ip ?? 'no address'}</p>
							<p>last active {formatStamp(one.date_last_used)}</p>
							<p>signed in {formatStamp(one.date_created)}</p>
							{one.remember && <p>remembered until {formatStamp(one.date_expires)}</p>}
						</div>
					</li>
				))}
			</ul>

			<div className="mt-3 flex flex-wrap justify-center gap-3">
				<Button
					variant="destructive-outline"
					type="button"
					disabled={busy !== null || others === 0}
					onClick={() => setConfirming('others')}
				>
					{busy === 'others'
						? <Loader2 className="animate-spinner" size={16} strokeWidth={1.5} />
						: 'revoke all others'}
				</Button>

				<Tooltip>
					<TooltipTrigger asChild>
						<Button
							variant="destructive-outline"
							type="button"
							disabled={busy !== null}
							onClick={() => setConfirming('all')}
						>
							{busy === 'all'
								? <Loader2 className="animate-spinner" size={16} strokeWidth={1.5} />
								: 'revoke all'}
						</Button>
					</TooltipTrigger>

					<TooltipContent>revoke all sessions, including current one</TooltipContent>
				</Tooltip>
			</div>

			<AlertDialog open={confirming !== null} onOpenChange={(open) => !open && setConfirming(null)}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>{confirming === 'all' ? 'revoke all sessions' : 'revoke all others'}</AlertDialogTitle>
						<AlertDialogDescription>
							{confirming === 'all'
								? 'every session signed in as you ends, this one included. you log in again.'
								: 'every session signed in as you ends except this one.'}
						</AlertDialogDescription>
					</AlertDialogHeader>

					<AlertDialogFooter>
						<AlertDialogCancel>cancel</AlertDialogCancel>

						<AlertDialogAction
							variant="destructive"
							onClick={() => {
								if (confirming !== null) void revokeAll(confirming);
							}}
						>
							revoke
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</section>
	);
}

export default ActiveSessions;
