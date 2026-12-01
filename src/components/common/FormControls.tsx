import React from 'react';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
  rightElement?: React.ReactNode;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, helperText, rightElement, id, className = '', ...props }, ref) => {
    const inputId = id || props.name || React.useId();
    return (
      <div className="space-y-1.5 w-full">
        {label && (
          <label htmlFor={inputId} className="block text-sm font-medium text-[#111827]">
            {label}
          </label>
        )}
        <div className="relative">
          <input
            ref={ref}
            id={inputId}
            aria-invalid={Boolean(error)}
            className={`w-full h-11 rounded-[10px] border bg-white px-3.5 text-base lg:text-sm text-[#111827] placeholder:text-[#94A3B8] transition-colors focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none disabled:bg-[#F1F5F9] disabled:text-[#64748B] ${
              error ? 'border-[#DC2626]' : 'border-[#E2E8F0]'
            } ${rightElement ? 'pr-10' : ''} ${className}`}
            {...props}
          />
          {rightElement && (
            <div className="absolute inset-y-0 right-2.5 flex items-center">{rightElement}</div>
          )}
        </div>
        {error && (
          <p role="alert" className="text-xs text-[#DC2626]">
            {error}
          </p>
        )}
        {!error && helperText && <p className="text-xs text-[#64748B]">{helperText}</p>}
      </div>
    );
  }
);
Input.displayName = 'Input';

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  options: Array<{ value: string; label: string }>;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, error, options, id, className = '', ...props }, ref) => {
    const selectId = id || props.name || React.useId();
    return (
      <div className="space-y-1.5 w-full">
        {label && (
          <label htmlFor={selectId} className="block text-sm font-medium text-[#111827]">
            {label}
          </label>
        )}
        <select
          ref={ref}
          id={selectId}
          aria-invalid={Boolean(error)}
          className={`w-full h-11 rounded-[10px] border bg-white px-3 text-base lg:text-sm text-[#111827] transition-colors focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none disabled:bg-[#F1F5F9] ${
            error ? 'border-[#DC2626]' : 'border-[#E2E8F0]'
          } ${className}`}
          {...props}
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        {error && (
          <p role="alert" className="text-xs text-[#DC2626]">
            {error}
          </p>
        )}
      </div>
    );
  }
);
Select.displayName = 'Select';
