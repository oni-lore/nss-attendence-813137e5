import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Pencil, Plus, Search, ShieldCheck, Smartphone, Trash2, UserRound } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useAuthUser, useRoles } from "@/hooks/useAuth";
import {
  createMember,
  deleteMember,
  listMembers,
  setFacultyRole,
  updateMember,
} from "@/lib/members.functions";
import { resetDeviceBinding } from "@/lib/attendance.functions";
import { BLOOD_GROUPS, DEPARTMENTS, SEMESTERS } from "@/lib/member-options";
import { FormSelect, type FormSelectOption } from "@/components/FormSelect";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/_authenticated/faculty/students")({
  head: () => ({
    meta: [
      { title: "Member Management — NSS Attendance" },
      { name: "description", content: "Admin member and faculty account management." },
      { property: "og:title", content: "Member Management — NSS Attendance" },
      { property: "og:description", content: "Admin member and faculty account management." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MembersPage,
});

type Member = Awaited<ReturnType<typeof listMembers>>[number];
type NewMemberInput = {
  email: string;
  password: string;
  fullName: string;
  nssId: string;
  rollNumber: string;
  department: string;
  yearOfStudy: number | null;
  phone: string;
  bloodGroup: "" | "A+" | "A-" | "B+" | "B-" | "AB+" | "AB-" | "O+" | "O-";
  faculty: boolean;
};
type EditMemberInput = Omit<NewMemberInput, "password" | "faculty"> & {
  userId: string;
  password?: string;
};

function MembersPage() {
  const { user } = useAuthUser();
  const { data: myRoles, isLoading: rolesLoading } = useRoles(user?.id);
  const isAdmin = Boolean(myRoles?.includes("admin"));
  const queryClient = useQueryClient();
  const fetchMembers = useServerFn(listMembers);
  const runCreateMember = useServerFn(createMember);
  const runSetFaculty = useServerFn(setFacultyRole);
  const runDeleteMember = useServerFn(deleteMember);
  const runUpdateMember = useServerFn(updateMember);
  const runResetDevice = useServerFn(resetDeviceBinding);
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<Member | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Member | null>(null);

  const members = useQuery({
    queryKey: ["admin-members"],
    enabled: isAdmin,
    queryFn: () => fetchMembers(),
  });

  const createMutation = useMutation({
    mutationFn: (data: NewMemberInput) => runCreateMember({ data }),
    onSuccess: () => {
      toast.success("Member account created.");
      setCreateOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["admin-members"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const facultyMutation = useMutation({
    mutationFn: ({ userId, enabled }: { userId: string; enabled: boolean }) =>
      runSetFaculty({ data: { userId, enabled } }),
    onSuccess: () => {
      toast.success("Faculty access updated.");
      void queryClient.invalidateQueries({ queryKey: ["admin-members"] });
      void queryClient.invalidateQueries({ queryKey: ["all-roles"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (userId: string) => runDeleteMember({ data: { userId } }),
    onSuccess: () => {
      toast.success("Member account deleted.");
      setDeleteTarget(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-members"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const resetDeviceMutation = useMutation({
    mutationFn: (userId: string) => runResetDevice({ data: { userId } }),
    onSuccess: () => toast.success("Device registration cleared — this member can bind a new phone."),
    onError: (error: Error) => toast.error(error.message),
  });

  const editMutation = useMutation({
    mutationFn: (data: EditMemberInput) => runUpdateMember({ data }),
    onSuccess: () => {
      toast.success("Member details updated.");
      setEditTarget(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-members"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  function submitEditMember(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editTarget) return;
    const form = new FormData(event.currentTarget);
    const semester = String(form.get("year_of_study") ?? "").trim();
    const password = String(form.get("password") ?? "").trim();
    editMutation.mutate({
      userId: editTarget.id,
      email: String(form.get("email") ?? ""),
      fullName: String(form.get("full_name") ?? ""),
      nssId: String(form.get("nss_id") ?? ""),
      rollNumber: String(form.get("roll_number") ?? ""),
      department: String(form.get("department") ?? ""),
      yearOfStudy: semester ? Number(semester) : null,
      phone: String(form.get("phone") ?? ""),
      bloodGroup: String(form.get("blood_group") ?? "") as NewMemberInput["bloodGroup"],
      ...(password ? { password } : {}),
    });
  }


  if (rolesLoading) return <p className="text-sm text-muted-foreground">Checking access…</p>;

  if (!isAdmin) {
    return (
      <Card className="mx-auto max-w-lg">
        <CardHeader>
          <CardTitle>Admin access required</CardTitle>
          <CardDescription>Only the admin can add, remove, or assign members.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const normalizedSearch = search.trim().toLowerCase();
  const filtered = (members.data ?? []).filter((member) =>
    `${member.full_name} ${member.email} ${member.nss_id ?? ""} ${member.roll_number ?? ""}`
      .toLowerCase()
      .includes(normalizedSearch),
  );

  function submitNewMember(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const year = String(form.get("year_of_study") ?? "").trim();
    createMutation.mutate({
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
      fullName: String(form.get("full_name") ?? ""),
      nssId: String(form.get("nss_id") ?? ""),
      rollNumber: String(form.get("roll_number") ?? ""),
      department: String(form.get("department") ?? ""),
      yearOfStudy: year ? Number(year) : null,
      phone: String(form.get("phone") ?? ""),
      bloodGroup: String(form.get("blood_group") ?? "") as
        | ""
        | "A+"
        | "A-"
        | "B+"
        | "B-"
        | "AB+"
        | "AB-"
        | "O+"
        | "O-",
      faculty: form.get("faculty") === "on",
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold">Members</h1>
          <p className="text-sm text-muted-foreground">
            Create volunteer accounts and control who can conduct sessions.
          </p>
        </div>
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogTrigger asChild>
            <Button><Plus className="h-4 w-4" /> Add member</Button>
          </DialogTrigger>
          <DialogContent className="glass max-h-[90vh] overflow-y-auto sm:max-w-xl">
            <DialogHeader>
              <DialogTitle>Add NSS member</DialogTitle>
              <DialogDescription>
                The account is confirmed immediately and can sign in with the password you set.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={submitNewMember} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Full name" name="full_name" required />
                <Field label="NSS ID" name="nss_id" required />
                <Field label="Roll number" name="roll_number" />
                <SelectField label="Department" name="department" options={[...DEPARTMENTS]} />
                <SelectField
                  label="Semester"
                  name="year_of_study"
                  options={SEMESTERS.map((s) => ({ value: String(s), label: `Semester ${s}` }))}
                />
                <Field label="Phone" name="phone" type="tel" />
                <SelectField label="Blood group" name="blood_group" options={[...BLOOD_GROUPS]} />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Email" name="email" type="email" required />
                <Field label="Temporary password" name="password" type="password" minLength={8} required />
              </div>

              <label className="flex items-start gap-3 rounded-md border border-border p-3">
                <input name="faculty" type="checkbox" className="mt-1 h-4 w-4 accent-accent" />
                <span>
                  <span className="block text-sm font-medium">Give faculty access</span>
                  <span className="block text-xs text-muted-foreground">
                    Faculty can start sessions, broadcast tones, and manage attendance.
                  </span>
                </span>
              </label>
              <DialogFooter>
                <Button type="submit" disabled={createMutation.isPending}>
                  {createMutation.isPending ? "Creating…" : "Create member"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <CardContent className="pt-6">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Search name, email, NSS ID, or roll number"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Directory ({members.data?.length ?? 0})</CardTitle>
        </CardHeader>
        <CardContent className="divide-y divide-border">
          {filtered.map((member, index) => {
            const admin = member.roles.includes("admin");
            const faculty = admin || member.roles.includes("moderator");
            return (
              <div
                key={member.id}
                className="rise-in flex flex-col gap-3 py-4 sm:flex-row sm:items-center"
                style={{ animationDelay: `${Math.min(index, 12) * 30}ms` }}
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted">
                    <UserRound className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium">{member.full_name || "Unnamed"}</p>
                      {admin && <Badge><ShieldCheck className="mr-1 h-3 w-3" /> Admin</Badge>}
                      {!admin && faculty && <Badge variant="secondary">Faculty</Badge>}
                    </div>
                    <p className="truncate text-sm text-muted-foreground">{member.email}</p>
                    <p className="text-xs text-muted-foreground">
                      {member.nss_id || "No NSS ID"} · {member.department || "No department"}
                      {member.year_of_study ? ` · Semester ${member.year_of_study}` : ""}
                    </p>
                  </div>
                </div>
                <div className="flex gap-2 self-end sm:self-auto">
                  <Button
                    size="icon"
                    variant="outline"
                    aria-label={`Edit ${member.full_name}`}
                    onClick={() => setEditTarget(member)}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={
                      resetDeviceMutation.isPending && resetDeviceMutation.variables === member.id
                    }
                    title="Forget this member's registered phone so they can bind a new one"
                    onClick={() => resetDeviceMutation.mutate(member.id)}
                  >
                    <Smartphone className="mr-1.5 h-4 w-4" />
                    Reset device
                  </Button>
                  {!admin && (
                    <>
                      <Button
                        size="sm"
                        variant={faculty ? "outline" : "secondary"}
                        disabled={facultyMutation.isPending}
                        onClick={() =>
                          facultyMutation.mutate({ userId: member.id, enabled: !faculty })
                        }
                      >
                        {faculty ? "Remove faculty" : "Make faculty"}
                      </Button>
                      <Button
                        size="icon"
                        variant="destructive"
                        aria-label={`Delete ${member.full_name}`}
                        onClick={() => setDeleteTarget(member)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </>
                  )}
                </div>

              </div>
            );
          })}
          {!members.isLoading && filtered.length === 0 && (
            <p className="py-8 text-center text-sm text-muted-foreground">No matching members.</p>
          )}
          {members.isLoading && (
            <p className="py-8 text-center text-sm text-muted-foreground">Loading members…</p>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent className="glass">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this member?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget?.full_name} will lose access permanently. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteMutation.isPending}
              onClick={(event) => {
                event.preventDefault();
                if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
              }}
            >
              {deleteMutation.isPending ? "Deleting…" : "Delete member"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={Boolean(editTarget)} onOpenChange={(open) => !open && setEditTarget(null)}>
        <DialogContent className="glass max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Edit member</DialogTitle>
            <DialogDescription>
              Update this volunteer's record. Leave the password blank to keep it unchanged.
            </DialogDescription>
          </DialogHeader>
          {editTarget && (
            <form key={editTarget.id} onSubmit={submitEditMember} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  idPrefix="edit"
                  label="Full name"
                  name="full_name"
                  required
                  defaultValue={editTarget.full_name ?? ""}
                />
                <Field
                  idPrefix="edit"
                  label="NSS ID"
                  name="nss_id"
                  defaultValue={editTarget.nss_id ?? ""}
                />
                <Field
                  idPrefix="edit"
                  label="Roll number"
                  name="roll_number"
                  defaultValue={editTarget.roll_number ?? ""}
                />
                <SelectField
                  idPrefix="edit"
                  label="Department"
                  name="department"
                  options={[...DEPARTMENTS]}
                  defaultValue={editTarget.department ?? ""}
                />
                <SelectField
                  idPrefix="edit"
                  label="Semester"
                  name="year_of_study"
                  options={SEMESTERS.map((s) => ({ value: String(s), label: `Semester ${s}` }))}
                  defaultValue={editTarget.year_of_study ? String(editTarget.year_of_study) : ""}
                />
                <Field
                  idPrefix="edit"
                  label="Phone"
                  name="phone"
                  type="tel"
                  defaultValue={editTarget.phone ?? ""}
                />
                <SelectField
                  idPrefix="edit"
                  label="Blood group"
                  name="blood_group"
                  options={[...BLOOD_GROUPS]}
                  defaultValue={editTarget.blood_group ?? ""}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  idPrefix="edit"
                  label="Email"
                  name="email"
                  type="email"
                  required
                  defaultValue={editTarget.email}
                />
                <Field
                  idPrefix="edit"
                  label="New password (optional)"
                  name="password"
                  type="password"
                  minLength={8}
                />
              </div>
              <DialogFooter>
                <Button type="submit" disabled={editMutation.isPending}>
                  {editMutation.isPending ? "Saving…" : "Save changes"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>

  );
}

function Field({
  label,
  name,
  idPrefix = "member",
  ...inputProps
}: { label: string; name: string; idPrefix?: string } & React.ComponentProps<typeof Input>) {
  const id = `${idPrefix}-${name}`;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={name} {...inputProps} />
    </div>
  );
}

function SelectField({
  label,
  name,
  options,
  defaultValue = "",
  idPrefix = "member",
}: {
  label: string;
  name: string;
  options: readonly FormSelectOption[];
  defaultValue?: string;
  idPrefix?: string;
}) {
  return (
    <FormSelect
      id={`${idPrefix}-${name}`}
      label={label}
      name={name}
      options={options}
      defaultValue={defaultValue}
    />
  );
}

