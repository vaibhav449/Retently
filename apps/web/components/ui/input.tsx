import * as React from "react";
import { Input as InputPrimitive } from "@base-ui/react/input";
import { ChevronDown } from "lucide-react";
import { cn } from "cn";

/** The look every text field, list and text area shares. 16px on a phone, or iOS zooms in. */
const field =
  "border-input bg-card shadow-control placeholder:text-muted-foreground hover:border-foreground/35 focus-visible:border-foreground w-full min-w-0 rounded-md border px-3 text-base transition-colors focus-visible:outline-offset-1 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive md:text-sm";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(field, "h-10", className)}
      {...props}
    />
  );
}

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(field, "py-2 leading-relaxed", className)}
      {...props}
    />
  );
}

/** The browser's own list, which phones show as a wheel or a sheet, in the field's look. */
function Select({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <span className="relative block min-w-0">
      <select
        data-slot="select"
        className={cn(field, "h-10 cursor-pointer appearance-none pe-9", className)}
        {...props}
      />
      <ChevronDown
        aria-hidden
        className="text-muted-foreground pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2"
      />
    </span>
  );
}

export { Input, Select, Textarea };
