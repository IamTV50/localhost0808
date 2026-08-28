import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router'
import './index.css'

import Home from './pages/Home/Home.tsx'
import Login from './pages/Login/Login.tsx'
import NotFound from './pages/NotFound/NotFound.tsx'

createRoot(document.getElementById('root')!).render(
	<BrowserRouter>
		<Routes>
			<Route index element={<Home />} />

			<Route path="/login" element={<Login />} />

			<Route path="*" element={<NotFound />} />
		</Routes>
	</BrowserRouter>,
)
