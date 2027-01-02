import { type ReactNode, useId } from "react";
import { Label } from "@/components/ui/label";

/**
 * One setting of a form: what it is on the start side, the control on the end side (the pattern of
 * React Bits Pro `settings-form-1`). Without `htmlFor` it names a group of controls.
 */
export function FormRow({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  htmlFor?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div
      role={htmlFor ? undefined : "group"}
      aria-labelledby={htmlFor ? undefined : id}
      className="grid gap-x-8 gap-y-3 p-4 sm:grid-cols-[13rem_minmax(0,1fr)] sm:p-5"
    >
      <div className="flex flex-col gap-1 sm:pt-2">
        {htmlFor ? (
          <Label htmlFor={htmlFor}>{label}</Label>
        ) : (
          <span id={id} className="text-sm font-medium">
            {label}
          </span>
        )}
        {hint && <p className="text-muted-foreground text-[0.8125rem] text-pretty">{hint}</p>}
      </div>
      <div className="flex min-w-0 flex-col gap-3">{children}</div>
    </div>
  );
}
