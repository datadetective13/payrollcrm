"use client";
import { useActionState, useRef, useState } from "react";
import type { ActionState } from "@/lib/action-result";

export type Confirm = { title: string; body: React.ReactNode; confirmLabel: string; cancelLabel: string };

/**
 * A form bound to a server action: shows the action's error message, a pending state,
 * and optionally a confirmation dialog before submitting.
 */
export function ActionForm({
  action, children, submitLabel, pendingLabel, className, submitClassName = "btn-primary", confirm, icon,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  children?: React.ReactNode;
  submitLabel: string;
  pendingLabel: string;
  className?: string;
  submitClassName?: string;
  confirm?: Confirm;
  icon?: React.ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const formRef = useRef<HTMLFormElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const confirmed = useRef(false);
  const [, rerender] = useState(0);

  return (
    <form
      ref={formRef}
      action={formAction}
      className={className}
      onSubmit={(e) => {
        if (confirm && !confirmed.current) {
          e.preventDefault();
          dialogRef.current?.showModal();
          rerender((n) => n + 1);
        }
        confirmed.current = false;
      }}
    >
      {children}
      {state?.error && <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>}
      <button className={`${submitClassName} mt-4 gap-2`} disabled={pending}>
        {pending ? <Spinner /> : icon}
        {pending ? pendingLabel : submitLabel}
      </button>
      {confirm && (
        <dialog ref={dialogRef} className="m-auto w-full max-w-md rounded-2xl p-0 shadow-2xl backdrop:bg-slate-900/40">
          <div className="space-y-4 p-6">
            <h2 className="text-lg font-semibold">{confirm.title}</h2>
            <div className="text-sm text-slate-700">{confirm.body}</div>
            <div className="flex justify-end gap-3 pt-2">
              <button type="button" className="btn-secondary" onClick={() => dialogRef.current?.close()}>{confirm.cancelLabel}</button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  dialogRef.current?.close();
                  confirmed.current = true;
                  formRef.current?.requestSubmit();
                }}
              >
                {confirm.confirmLabel}
              </button>
            </div>
          </div>
        </dialog>
      )}
    </form>
  );
}

function Spinner() {
  return <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />;
}
