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
import type { AddUserDialogProps } from '../../types';

/* The rules the backend states in dto/users.py, so a name it would refuse never leaves the dialog. */
const USERNAME_MIN = 3;
const USERNAME_MAX = 64;
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 128;
const USERNAME_PATTERN = /^[A-Za-z0-9_.-]+$/;

function AddUserDialog({ open, onOpenChange, onSave }: AddUserDialogProps) {
	const [username, setUsername] = useState('');
	const [password, setPassword] = useState('');

	const unusable = username.length > 0 && !USERNAME_PATTERN.test(username);
	const complete = username.length >= USERNAME_MIN && !unusable && password.length >= PASSWORD_MIN;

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
						onChange={(event) => setPassword(event.target.value)}
					/>

					{unusable && (
						<p className="text-meta text-danger">letters, numbers, dot, dash and underscore only.</p>
					)}
				</div>

				<DialogFooter>
					<DialogClose asChild>
						<Button variant="outline" type="button">cancel</Button>
					</DialogClose>

					<Button type="button" disabled={!complete} onClick={() => onSave(username, password)}>
						add user
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

export default AddUserDialog;
