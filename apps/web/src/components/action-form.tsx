"use client";
import { useActionState } from "react";
import type { ActionState } from "@/lib/action-result";

/** A form bound to a server action, showing the action's error message and a pending state. */
export function ActionForm({
  action, children, submitLabel, pendingLabel, className, submitClassName = "btn-primary", confirm,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  children?: React.ReactNode;
  submitLabel: string;
  pendingLabel: string;
  className?: string;
  submitClassName?: string;
  confirm?: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form
      action={formAction}
      className={className}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {children}
      {state?.error && <p role="alert" className="mt-3 text-sm text-red-700">{state.error}</p>}
      <button className={`${submitClassName} mt-4`} disabled={pending}>{pending ? pendingLabel : submitLabel}</button>
    </form>
  );
}
