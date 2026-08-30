import Header from '../../components/Header/Header';

function ProtectedTest() {
	return (
		<>
			<Header />

			<main className="mx-auto max-w-2xl px-6 pt-10 pb-6">
				<p className="max-w-[34rem]">
					Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor
					incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud
					exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute
					irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla
					pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia
					deserunt mollit anim id est laborum.
				</p>
			</main>
		</>
	);
}

export default ProtectedTest;
