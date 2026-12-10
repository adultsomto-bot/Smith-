import { ReactNode } from "react";
import { Button } from "./Button";
import { Tooltip, TooltipContent, TooltipTrigger } from "./Tooltip";

interface IconButtonTipProps {
  label: string;
  onClick?: () => void;
  children: ReactNode;
  size?: "icon-sm" | "icon-md";
  disabled?: boolean;
  pressed?: boolean;
  className?: string;
}

/** A ghost icon button that names itself in a tooltip and for screen readers. */
export const IconButtonTip = ({
  label,
  onClick,
  children,
  size = "icon-sm",
  disabled,
  pressed,
  className,
}: IconButtonTipProps) => (
  <Tooltip>
    <TooltipTrigger asChild>
      <Button
        variant="ghost"
        size={size}
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        aria-pressed={pressed}
        className={className}
      >
        {children}
      </Button>
    </TooltipTrigger>
    <TooltipContent>{label}</TooltipContent>
  </Tooltip>
);
