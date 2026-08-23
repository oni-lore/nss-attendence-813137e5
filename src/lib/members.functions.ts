import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const listMembers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Only the admin can manage members.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: profiles, error: profileError }, { data: roles, error: roleError }, usersResult] =
      await Promise.all([
        supabaseAdmin
          .from("profiles")
          .select("id, full_name, nss_id, roll_number, department, year_of_study, phone, blood_group")
          .order("full_name"),
        supabaseAdmin.from("user_roles").select("user_id, role"),
        supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
      ]);

    if (profileError) throw new Error(profileError.message);
    if (roleError) throw new Error(roleError.message);
    if (usersResult.error) throw new Error(usersResult.error.message);

    const usersById = new Map(usersResult.data.users.map((user) => [user.id, user]));
    return (profiles ?? []).map((profile) => ({
      ...profile,
      email: usersById.get(profile.id)?.email ?? "",
      roles: (roles ?? [])
        .filter((role) => role.user_id === profile.id)
        .map((role) => role.role),
    }));
  });

export const createMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        email: z.string().trim().email(),
        password: z.string().min(8).max(72),
        fullName: z.string().trim().min(2).max(100),
        nssId: z.string().trim().min(1).max(40),
        rollNumber: z.string().trim().max(40),
        department: z.string().trim().max(80),
        yearOfStudy: z.number().int().min(1).max(6).nullable(),
        phone: z.string().trim().max(30),
        bloodGroup: z.enum(["", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]),
        faculty: z.boolean(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Only the admin can add members.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: {
        full_name: data.fullName,
        nss_id: data.nssId,
        roll_number: data.rollNumber,
        department: data.department,
        year_of_study: data.yearOfStudy == null ? "" : String(data.yearOfStudy),
        phone: data.phone,
        blood_group: data.bloodGroup,
      },
    });
    if (error) throw new Error(error.message);
    if (!created.user) throw new Error("The member account could not be created.");

    if (data.faculty) {
      const { error: roleError } = await supabaseAdmin
        .from("user_roles")
        .insert({ user_id: created.user.id, role: "moderator" });
      if (roleError) {
        await supabaseAdmin.auth.admin.deleteUser(created.user.id);
        throw new Error(roleError.message);
      }
    }

    return { id: created.user.id };
  });

export const updateMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        userId: z.string().uuid(),
        email: z.string().trim().email(),
        fullName: z.string().trim().min(2).max(100),
        nssId: z.string().trim().max(40),
        rollNumber: z.string().trim().max(40),
        department: z.string().trim().max(80),
        yearOfStudy: z.number().int().min(1).max(6).nullable(),
        phone: z.string().trim().max(30),
        bloodGroup: z.enum(["", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]),
        password: z.string().min(8).max(72).optional().or(z.literal("")),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Only the admin can edit members.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: profileError } = await supabaseAdmin
      .from("profiles")
      .update({
        full_name: data.fullName,
        nss_id: data.nssId || null,
        roll_number: data.rollNumber || null,
        department: data.department || null,
        year_of_study: data.yearOfStudy,
        phone: data.phone || null,
        blood_group: data.bloodGroup || null,
      })
      .eq("id", data.userId);
    if (profileError) throw new Error(profileError.message);

    const authPatch: { email?: string; password?: string } = { email: data.email };
    if (data.password) authPatch.password = data.password;
    const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(
      data.userId,
      authPatch,
    );
    if (authError) throw new Error(authError.message);

    return { ok: true };
  });


export const setFacultyRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ userId: z.string().uuid(), enabled: z.boolean() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Only the admin can assign faculty.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const query = data.enabled
      ? supabaseAdmin
          .from("user_roles")
          .upsert({ user_id: data.userId, role: "moderator" }, { onConflict: "user_id,role" })
      : supabaseAdmin
          .from("user_roles")
          .delete()
          .eq("user_id", data.userId)
          .eq("role", "moderator");
    const { error } = await query;
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ userId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Only the admin can delete members.");
    if (data.userId === context.userId) throw new Error("You cannot delete your own admin account.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: targetIsAdmin } = await supabaseAdmin.rpc("has_role", {
      _user_id: data.userId,
      _role: "admin",
    });
    if (targetIsAdmin) throw new Error("Another admin account cannot be deleted here.");

    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });