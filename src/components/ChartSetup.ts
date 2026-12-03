import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Title,
  Tooltip,
} from 'chart.js';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  PointElement,
  LineElement,
  ArcElement,
  Title,
  Tooltip,
  Legend
);

ChartJS.defaults.font.family = "'DM Sans', system-ui, -apple-system, sans-serif";
ChartJS.defaults.font.size = 12;
ChartJS.defaults.color = '#475569';
ChartJS.defaults.plugins.legend.labels.boxWidth = 10;
ChartJS.defaults.plugins.legend.labels.boxHeight = 10;
ChartJS.defaults.plugins.legend.labels.usePointStyle = false;
ChartJS.defaults.plugins.tooltip.backgroundColor = '#0f172a';
ChartJS.defaults.plugins.tooltip.titleColor = '#f8fafc';
ChartJS.defaults.plugins.tooltip.bodyColor = '#e2e8f0';
ChartJS.defaults.plugins.tooltip.padding = 10;
ChartJS.defaults.plugins.tooltip.cornerRadius = 6;

export const CHART_COLORS = {
  genuine: '#16a34a',
  genuineSoft: 'rgba(22, 163, 74, 0.82)',
  counterfeit: '#dc2626',
  counterfeitSoft: 'rgba(220, 38, 38, 0.82)',
  review: '#d97706',
  reviewSoft: 'rgba(217, 119, 6, 0.82)',
  navy: '#1e3a8a',
  navySoft: 'rgba(30, 58, 138, 0.85)',
  slate: '#64748b',
  slateSoft: 'rgba(100, 116, 139, 0.72)',
  grid: '#e2e8f0',
};
