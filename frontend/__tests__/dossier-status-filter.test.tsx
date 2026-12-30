import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { DossierFilterToolbar } from '@/components/dossiers/list/DossierFilterToolbar';

jest.mock('antd', () => ({
  Card: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Button: ({ children }: { children: React.ReactNode }) => <button>{children}</button>,
  Input: () => <input />,
  DatePicker: { RangePicker: () => null },
  Select: ({
    options,
    onChange,
  }: {
    options: Array<{ label: string; value: string }>;
    onChange: (value: string) => void;
  }) => (
    <select onChange={(event) => onChange(event.target.value)}>
      {options.map((option) => (
        <option key={option.value} value={option.value}>{option.label}</option>
      ))}
    </select>
  ),
}));

describe('Dossier status filter', () => {
  it.each([false, true])('filters by Cần bổ sung (operator: %s)', (isOperator) => {
    const onStatusChange = jest.fn();
    render(
      <DossierFilterToolbar
        isOperator={isOperator}
        search=""
        onSearchChange={jest.fn()}
        onDepartureDateChange={jest.fn()}
        onStatusChange={onStatusChange}
        onReset={jest.fn()}
        onClearSalesFilter={jest.fn()}
      />,
    );

    expect(screen.getAllByRole('combobox')).toHaveLength(1);
    expect(screen.getByRole('option', { name: 'Cần bổ sung' })).toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox'), {
      target: { value: 'NEED_CHANGES' },
    });
    expect(onStatusChange).toHaveBeenCalledWith('NEED_CHANGES');
  });
});
