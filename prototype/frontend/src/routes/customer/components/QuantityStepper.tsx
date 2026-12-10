// − quantity + with 44px buttons. Fixed width so the row never shifts as the number changes. Going below 1
// removes the dish (the minus button says so in its accessible name).
import { forwardRef } from "react";
import { IconMinus, IconPlus } from "../../../components/icons";
import { cn } from "../../../lib/cn";
import { MAX_QUANTITY } from "../../../lib/cart";

export interface QuantityStepperProps {
  name: string;
  quantity: number;
  onChange: (next: number) => void;
  /** Called with the + button after an increase, e.g. for the travel-into-cart motion */
  onIncrease?: (button: HTMLButtonElement) => void;
  disabled?: boolean;
  className?: string;
}

const btn =
  "inline-flex size-11 items-center justify-center rounded-pill text-ink transition-[scale,background-color] duration-100 ease-enter " +
  "hover:bg-grey-200 active:scale-[0.94] motion-reduce:active:scale-100 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-transparent";

export const QuantityStepper = forwardRef<HTMLDivElement, QuantityStepperProps>(function QuantityStepper(
  { name, quantity, onChange, onIncrease, disabled, className },
  ref,
) {
  return (
    <div
      ref={ref}
      role="group"
      aria-label={`Quantity of ${name}`}
      className={cn("inline-flex w-36 items-center justify-between rounded-pill border border-grey-400 bg-surface", className)}
    >
      <button
        type="button"
        className={btn}
        disabled={disabled}
        aria-label={quantity <= 1 ? `Remove ${name}` : `One fewer ${name}`}
        onClick={() => onChange(quantity - 1)}
      >
        <IconMinus />
      </button>
      <span aria-live="polite" aria-atomic="true" className="min-w-8 text-center font-mono text-base">
        <span className="sr-only">Quantity </span>
        {quantity}
      </span>
      <button
        type="button"
        className={btn}
        disabled={disabled || quantity >= MAX_QUANTITY}
        aria-label={`One more ${name}`}
        onClick={(e) => {
          onChange(quantity + 1);
          onIncrease?.(e.currentTarget);
        }}
      >
        <IconPlus />
      </button>
    </div>
  );
});
