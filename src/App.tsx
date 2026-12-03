import { useCallback, useEffect, useState } from 'react';
import { Layout } from './components/Layout';
import { fetchHealth } from './lib/api';
import { AnalysisPage } from './pages/AnalysisPage';
import { HistoryPage } from './pages/HistoryPage';
import { MlDashboardPage } from './pages/MlDashboardPage';
import { OverviewPage } from './pages/OverviewPage';
import { ResultsDashboardPage } from './pages/ResultsDashboardPage';
import { UploadPage } from './pages/UploadPage';
import { VerifyPage } from './pages/VerifyPage';
import type { DatasetSummary, HealthState, PageId } from './types/api';

export default function App() {
  const [currentPage, setCurrentPage] = useState<PageId>('overview');
  const [health, setHealth] = useState<HealthState | null>(null);
  const [activeSummary, setActiveSummary] = useState<DatasetSummary | null>(null);

  const refreshState = useCallback(async () => {
    try {
      const h = await fetchHealth();
      setHealth(h);
      setActiveSummary(h.dataset_summary);
    } catch {
      // Backend might be warming up during dev boot; handled gracefully
    }
  }, []);

  useEffect(() => {
    refreshState();
  }, [refreshState]);

  const handleUploadSuccess = async (summary: DatasetSummary) => {
    setActiveSummary(summary);
    await refreshState();
  };

  return (
    <Layout currentPage={currentPage} onNavigate={setCurrentPage} health={health}>
      {currentPage === 'overview' && (
        <OverviewPage
          health={health}
          onNavigate={setCurrentPage}
          onRefreshState={refreshState}
        />
      )}
      {currentPage === 'upload' && (
        <UploadPage
          activeSummary={activeSummary}
          onUploadSuccess={handleUploadSuccess}
          onNavigate={setCurrentPage}
        />
      )}
      {currentPage === 'analysis' && <AnalysisPage onNavigate={setCurrentPage} />}
      {currentPage === 'ml' && (
        <MlDashboardPage
          activeSummary={activeSummary}
          onNavigate={setCurrentPage}
          onRefreshState={refreshState}
        />
      )}
      {currentPage === 'verify' && (
        <VerifyPage
          health={health}
          activeSummary={activeSummary}
          onNavigate={setCurrentPage}
          onRefreshState={refreshState}
        />
      )}
      {currentPage === 'results' && <ResultsDashboardPage onNavigate={setCurrentPage} />}
      {currentPage === 'history' && <HistoryPage onNavigate={setCurrentPage} />}
    </Layout>
  );
}
