"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  approvePayRun, createDraftPayRun, createEmployee, deactivateEmployee, deleteDraftPayRun, deleteEmployee, processFunding,
  reactivateEmployee, updateCompanyDetails, updateDentalBenefitsCode, updateEmployee, updatePayrollSettings, type EmployeeInput,
} from "@payroll/service";
import type { PayFrequency } from "@payroll/db";
import { toActionError, type ActionState } from "@/lib/action-result";
import { companyContext, ROLES } from "@/lib/company";
import { getPaymentsProvider } from "@/lib/payments";

// Every action re-checks session, 2FA, membership and role itself: server actions are
// public endpoints, whatever the page that rendered the form allowed.

const str = (f: FormData, k: string) => String(f.get(k) ?? "");
const langOf = (f: FormData) => (f.get("lang") === "fr" ? "fr" : "en");
const base = (f: FormData) => `/${langOf(f)}/app/c/${str(f, "companyId")}`;

export async function saveSettings(_: ActionState, f: FormData): Promise<ActionState> {
  const { ctx } = await companyContext(langOf(f), str(f, "companyId"), ROLES.manage);
  try {
    await updatePayrollSettings(ctx, {
      payFrequency: str(f, "payFrequency") as PayFrequency,
      craPayrollAccount: str(f, "craPayrollAccount"),
      bankInstitution: str(f, "bankInstitution"), bankTransit: str(f, "bankTransit"), bankAccount: str(f, "bankAccount"),
      padSignerName: str(f, "padSignerName"), padAccepted: f.get("padAccepted") === "on",
    });
  } catch (e) {
    return toActionError(e);
  }
  redirect(`${base(f)}?done=settings`);
}

export async function saveCompanyDetails(_: ActionState, f: FormData): Promise<ActionState> {
  const { ctx } = await companyContext(langOf(f), str(f, "companyId"), ROLES.manage);
  try {
    await updateCompanyDetails(ctx, {
      legalName: str(f, "legalName"), tradeName: str(f, "tradeName"),
      addressLine1: str(f, "addressLine1"), addressLine2: str(f, "addressLine2"), city: str(f, "city"), postalCode: str(f, "postalCode"),
      phone: str(f, "phone"), contactEmail: str(f, "contactEmail"),
    });
  } catch (e) {
    return toActionError(e);
  }
  revalidatePath(base(f), "layout");
  redirect(`${base(f)}?done=details`);
}

export async function saveDentalBenefits(_: ActionState, f: FormData): Promise<ActionState> {
  const { ctx } = await companyContext(langOf(f), str(f, "companyId"), ROLES.manage);
  try {
    await updateDentalBenefitsCode(ctx, str(f, "dentalBenefitsCode"));
  } catch (e) {
    return toActionError(e);
  }
  revalidatePath(base(f), "layout");
  redirect(`${base(f)}/settings?done=dental`);
}

const EMPLOYEE_KEYS = ["workerType", "firstName", "lastName", "email", "startDate", "endDate", "payType", "payRate", "defaultHours",
  "payFrequency", "paymentMethod", "sin", "businessNumber", "bankInstitution", "bankTransit", "bankAccount",
  "td1FederalClaim", "td1OntarioClaim", "additionalTax", "occupation", "addressLine1", "addressLine2", "city",
  "addressProvince", "postalCode", "vacationMode", "vacationRate"] as const;
const employeeInput = (f: FormData) => {
  const input = Object.fromEntries(EMPLOYEE_KEYS.map((k) => [k, str(f, k)])) as Record<string, string>;
  // Blank selects mean "use the default".
  for (const k of ["workerType", "payFrequency", "paymentMethod", "vacationMode"]) if (!input[k]) delete input[k];
  return input as unknown as EmployeeInput;
};

export async function addEmployee(_: ActionState, f: FormData): Promise<ActionState> {
  const { ctx } = await companyContext(langOf(f), str(f, "companyId"), ROLES.manage);
  try {
    await createEmployee(ctx, employeeInput(f));
  } catch (e) {
    return toActionError(e);
  }
  redirect(`${base(f)}/employees?done=employee`);
}

export async function editEmployee(_: ActionState, f: FormData): Promise<ActionState> {
  const { ctx } = await companyContext(langOf(f), str(f, "companyId"), ROLES.manage);
  try {
    await updateEmployee(ctx, str(f, "employeeId"), employeeInput(f));
  } catch (e) {
    return toActionError(e);
  }
  redirect(`${base(f)}/employees/${str(f, "employeeId")}?done=employeeUpdated`);
}

export async function deactivate(_: ActionState, f: FormData): Promise<ActionState> {
  const { ctx } = await companyContext(langOf(f), str(f, "companyId"), ROLES.manage);
  try {
    await deactivateEmployee(ctx, str(f, "employeeId"), str(f, "endDate"));
  } catch (e) {
    return toActionError(e);
  }
  redirect(`${base(f)}/employees/${str(f, "employeeId")}?done=deactivated`);
}

export async function reactivate(_: ActionState, f: FormData): Promise<ActionState> {
  const { ctx } = await companyContext(langOf(f), str(f, "companyId"), ROLES.manage);
  try {
    await reactivateEmployee(ctx, str(f, "employeeId"));
  } catch (e) {
    return toActionError(e);
  }
  redirect(`${base(f)}/employees/${str(f, "employeeId")}?done=reactivated`);
}

export async function removeEmployee(_: ActionState, f: FormData): Promise<ActionState> {
  const { ctx } = await companyContext(langOf(f), str(f, "companyId"), ROLES.manage);
  try {
    await deleteEmployee(ctx, str(f, "employeeId"));
  } catch (e) {
    return toActionError(e);
  }
  redirect(`${base(f)}/employees?done=employeeDeleted`);
}

// Fictional people with valid-format SINs, for demos only.
const SAMPLE_EMPLOYEES: EmployeeInput[] = [
  { firstName: "Ana", lastName: "Silva", startDate: "2025-03-03", payType: "SALARY", payRate: "78000", sin: "130692544", bankInstitution: "004", bankTransit: "10202", bankAccount: "4410023" },
  { firstName: "Ben", lastName: "Tremblay", startDate: "2025-09-15", payType: "HOURLY", payRate: "24.50", defaultHours: "80", sin: "193456787", bankInstitution: "001", bankTransit: "23456", bankAccount: "8827361" },
  { firstName: "Chloé", lastName: "Martin", startDate: "2026-01-12", payType: "SALARY", payRate: "52000", sin: "123456782", bankInstitution: "003", bankTransit: "00912", bankAccount: "5501287", td1FederalClaim: "19500" },
  { firstName: "Dev", lastName: "Patel", startDate: "2024-06-01", payType: "SALARY", payRate: "128000", sin: "268403714", bankInstitution: "006", bankTransit: "31415", bankAccount: "9271828" },
];

export async function addSampleEmployees(_: ActionState, f: FormData): Promise<ActionState> {
  const { ctx } = await companyContext(langOf(f), str(f, "companyId"), ROLES.manage);
  try {
    for (const e of SAMPLE_EMPLOYEES) await createEmployee(ctx, e);
  } catch (e) {
    return toActionError(e);
  }
  revalidatePath(base(f));
  redirect(`${base(f)}/employees?done=samples`);
}

export async function calculatePayRun(_: ActionState, f: FormData): Promise<ActionState> {
  const { ctx } = await companyContext(langOf(f), str(f, "companyId"), ROLES.manage);
  const ids = f.getAll("employeeId").map(String);
  const lines = ids
    .filter((id) => f.get(`include.${id}`) === "on")
    .map((id) => ({
      employeeId: id, hours: str(f, `hours.${id}`) || undefined, bonus: str(f, `bonus.${id}`) || undefined,
      vacationPayout: str(f, `vacationPayout.${id}`) || undefined,
    }));
  let runId: string;
  try {
    const run = await createDraftPayRun(ctx, {
      ...(str(f, "frequency") ? { frequency: str(f, "frequency") as PayFrequency } : {}),
      payDate: str(f, "payDate"), periodStart: str(f, "periodStart"), periodEnd: str(f, "periodEnd"), lines,
    });
    runId = run.id;
  } catch (e) {
    return toActionError(e);
  }
  redirect(`${base(f)}/payruns/${runId}?done=calculated`);
}

export async function approveRun(_: ActionState, f: FormData): Promise<ActionState> {
  const { ctx } = await companyContext(langOf(f), str(f, "companyId"), ROLES.approve);
  try {
    await approvePayRun(ctx, getPaymentsProvider(), str(f, "runId"));
  } catch (e) {
    return toActionError(e);
  }
  redirect(`${base(f)}/payruns/${str(f, "runId")}?done=approved`);
}

export async function simulateBank(_: ActionState, f: FormData): Promise<ActionState> {
  const { ctx } = await companyContext(langOf(f), str(f, "companyId"), ROLES.approve);
  let result: Awaited<ReturnType<typeof processFunding>>;
  try {
    result = await processFunding(ctx, getPaymentsProvider(), str(f, "runId"));
  } catch (e) {
    return toActionError(e);
  }
  const done = result.status === "PAID" ? "paid" : result.status === "FUNDING_FAILED" ? "bounced" : "approved";
  redirect(`${base(f)}/payruns/${str(f, "runId")}?done=${done}`);
}

export async function deleteDraft(_: ActionState, f: FormData): Promise<ActionState> {
  const { ctx } = await companyContext(langOf(f), str(f, "companyId"), ROLES.manage);
  try {
    await deleteDraftPayRun(ctx, str(f, "runId"));
  } catch (e) {
    return toActionError(e);
  }
  redirect(`${base(f)}/payruns?done=deleted`);
}
