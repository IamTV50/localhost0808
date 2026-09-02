import { Loader2 } from 'lucide-react';
import { useState } from 'react';

import { Button } from '../../../../../components/ui/button';
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '../../../../../components/ui/dialog';
import { Input } from '../../../../../components/ui/input';
import {
	PASSWORD_MAX,
	PASSWORD_MIN,
	USERNAME_MAX,
	USERNAME_MIN,
	passwordFault,
	usernameFault,
} from '../../../../../validation';
import type { AddUserDialogProps } from '../../types';

function AddUserDialog({ open, saving, error, onOpenChange, onSave }: AddUserDialogProps) {
	const [username, setUsername] = useState('');
	const [password, setPassword] = useState('');

	const nameFault = username.length === 0 ? null : usernameFault(username);
	const wordFault = password.length === 0 ? null : passwordFault(password);
	const complete = username.length > 0 && password.length > 0 && nameFault === null && wordFault === null;

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-sm">
				<DialogHeader>
					<DialogTitle>add user</DialogTitle>
					<DialogDescription>
						a username and a password. there are no roles, so the new user can do everything you can.
					</DialogDescription>
				</DialogHeader>

				<div className="flex flex-col gap-3">
					<Input
						type="text"
						name="username"
						placeholder="username"
						autoComplete="off"
						minLength={USERNAME_MIN}
						maxLength={USERNAME_MAX}
						value={username}
						disabled={saving}
						onChange={(event) => setUsername(event.target.value)}
						autoFocus
					/>

					<Input
						type="password"
						name="new-password"
						placeholder="password"
						autoComplete="new-password"
						minLength={PASSWORD_MIN}
						maxLength={PASSWORD_MAX}
						value={password}
						disabled={saving}
						onChange={(event) => setPassword(event.target.value)}
					/>

					{nameFault !== null && <p className="text-meta text-danger">{nameFault}</p>}

					{wordFault !== null && <p className="text-meta text-danger">{wordFault}</p>}
				</div>

				<DialogFooter>
					{error !== null && <p className="mr-auto self-center text-meta text-danger">{error}</p>}

					<DialogClose asChild>
						<Button variant="outline" type="button" disabled={saving}>cancel</Button>
					</DialogClose>

					<Button
						type="button"
						disabled={!complete || saving}
						onClick={() => onSave(username, password)}
					>
						{saving
							? <Loader2 className="animate-spinner" size={16} strokeWidth={1.5} />
							: 'add user'}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

export default AddUserDialog;
