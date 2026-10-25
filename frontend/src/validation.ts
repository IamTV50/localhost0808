/* The rules backend/app/dto/users.py states, mirrored so a value the api would refuse never leaves the form. */
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 64;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

const USERNAME_PATTERN = /^[A-Za-z0-9_.-]+$/;
const PASSWORD_DIGITS = '0123456789';
const PASSWORD_SPECIALS = '`,.!-#@><?:;*&$%_+=~^/\\|()[]{}\'"';

/** What is wrong with this username, or null when nothing is. */
export function usernameFault(username: string): string | null {
	if (username.length < USERNAME_MIN) return `a username is at least ${USERNAME_MIN} characters.`;
	if (username.length > USERNAME_MAX) return `a username is at most ${USERNAME_MAX} characters.`;
	if (!USERNAME_PATTERN.test(username)) return 'letters, numbers, dot, dash and underscore only.';

	return null;
}

/** What is wrong with a password already in use, which may predate the number and special character rule. */
export function passwordLengthFault(password: string): string | null {
	if (password.length < PASSWORD_MIN) return `a password is at least ${PASSWORD_MIN} characters.`;
	if (password.length > PASSWORD_MAX) return `a password is at most ${PASSWORD_MAX} characters.`;

	return null;
}

/** What is wrong with this new password, or null when nothing is. */
export function passwordFault(password: string): string | null {
	const lengthFault = passwordLengthFault(password);
	if (lengthFault !== null) return lengthFault;
	if (![...password].some((character) => PASSWORD_DIGITS.includes(character))) return 'a password needs a number.';
	if (![...password].some((character) => PASSWORD_SPECIALS.includes(character))) {
		return `a password needs one of ${[...PASSWORD_SPECIALS].join(' ')}`;
	}

	return null;
}
