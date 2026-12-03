'use client';

import React from 'react';
import type { ChartOptions } from 'chart.js';
import { Line } from 'react-chartjs-2';
import '@/lib/chart-setup';

interface CeoMonthlyRevenueChartProps {
  data: {
    labels: string[];
    datasets: any[];
  };
  options: ChartOptions<'line'>;
}

export default function CeoMonthlyRevenueChart({
  data,
  options,
}: CeoMonthlyRevenueChartProps) {
  return <Line data={data} options={options} />;
}
