import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router'
import './index.css'

import AuthProvider from './auth/AuthProvider.tsx'
import RequireAuth from './auth/RequireAuth.tsx'
import AppShell from './components/AppShell/AppShell.tsx'
import Home from './pages/Home/Home.tsx'
import Index from './pages/Index/Index.tsx'
import Login from './pages/Login/Login.tsx'
import NotFound from './pages/NotFound/NotFound.tsx'
import Notes from './pages/Notes/Notes.tsx'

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
					</Route>
				</Route>

				<Route path="*" element={<NotFound />} />
			</Routes>
		</AuthProvider>
	</BrowserRouter>,
)
