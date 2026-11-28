import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router'
import './index.css'
import { HttpRelayApi } from './api/http'
import { MockRelayApi } from './api/mock'
import { AppProvider } from './app/AppContext'
import { Shell } from './app/Shell'
import { EvaluationsPage } from './features/evals/EvaluationsPage'
import { PersonalAgentPage } from './features/delegate/PersonalAgentPage'
import { RunsPage } from './features/runs/RunsPage'
import { WorkspacePage } from './features/workspace/WorkspacePage'

const api = import.meta.env.VITE_RELAY_ADAPTER === 'mock' ? new MockRelayApi() : new HttpRelayApi()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider api={api}>
      <BrowserRouter>
        <Routes>
          <Route element={<Shell />}>
            <Route index element={<WorkspacePage />} />
            <Route path="runs" element={<RunsPage />} />
            <Route path="evaluations" element={<EvaluationsPage />} />
            <Route path="personal-agent" element={<PersonalAgentPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AppProvider>
  </StrictMode>,
)
