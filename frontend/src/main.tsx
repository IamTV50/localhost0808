import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import './index.css'

import AuthProvider from '@/auth/AuthProvider.tsx'
import RequireAdmin from '@/auth/RequireAdmin.tsx'
import RequireAuth from '@/auth/RequireAuth.tsx'
import AppShell from '@/components/AppShell/AppShell.tsx'
import Links from './pages/FileShare/Links/Links.tsx'
import Upload from './pages/FileShare/Upload/Upload.tsx'
import Home from './pages/Home/Home.tsx'
import Index from './pages/Index/Index.tsx'
import Login from './pages/Login/Login.tsx'
import MoviesSeriesTracker from './pages/MoviesSeriesTracker/MoviesSeriesTracker.tsx'
import Series from './pages/MoviesSeriesTracker/Series/Series.tsx'
import NotFound from './pages/NotFound/NotFound.tsx'
import Notes from './pages/Notes/Notes.tsx'
import PrivateFile from './pages/PrivateFile/PrivateFile.tsx'
import User from './pages/User/User.tsx'
import AdminUsers from './pages/Admin/Users/Users.tsx'

createRoot(document.getElementById('root')!).render(
	<BrowserRouter>
		<AuthProvider>
			<Routes>
				<Route index element={<Index />} />

				<Route path="/login" element={<Login />} />

				<Route element={<RequireAuth />}>
					<Route element={<AppShell />}>
						<Route path="/home" element={<Home />} />
						<Route path="/notes" element={<Notes />} />

						<Route path="/movies-series-tracker">
							<Route index element={<MoviesSeriesTracker />} />
							<Route path="series" element={<Series />} />
						</Route>

						<Route path="/file-share">
							<Route index element={<Navigate to="/file-share/upload" replace />} />
							<Route path="upload" element={<Upload />} />
							<Route path="links" element={<Links />} />
						</Route>

						<Route path="/f-private" element={<Navigate to="/file-share/links" replace />} />
						<Route path="/f-private/:shareId" element={<PrivateFile />} />

						{/* Neither parent is a page: /user needs an id to mean anything, and /admin is only the group the nav draws. */}
						<Route path="/user" element={<Navigate to="/home" replace />} />
						<Route path="/user/:userId" element={<User />} />

						<Route element={<RequireAdmin />}>
							<Route path="/admin" element={<Navigate to="/home" replace />} />
							<Route path="/admin/users" element={<AdminUsers />} />
						</Route>
					</Route>
				</Route>

				<Route path="*" element={<NotFound />} />
			</Routes>
		</AuthProvider>
	</BrowserRouter>,
)
