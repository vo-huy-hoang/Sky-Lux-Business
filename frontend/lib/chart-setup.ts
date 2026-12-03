import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
} from 'chart.js';

let isChartRegistered = false;

/**
 * Registers all Chart.js elements, scales, and plugins used across Sky-Lux charts once.
 */
export function ensureChartSetup(): void {
  if (isChartRegistered) return;
  ChartJS.register(
    ArcElement,
    BarElement,
    CategoryScale,
    Legend,
    LineElement,
    LinearScale,
    PointElement,
    Tooltip,
  );
  isChartRegistered = true;
}

ensureChartSetup();
