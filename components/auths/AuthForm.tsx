"use client";


import { Button } from "../ui/button";
import { FormField } from "@/components/ui/FormField";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { loginSchema, LoginFormValues } from "@/schemas/zod.schemas";
import { memo, useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { getCurrentUser, login } from "@/lib/services/auth.service";
import { getActiveBrandIdFromToken, saveToken } from "@/lib/auth";
import { useQueryClient } from "@tanstack/react-query";
import { authKeys } from "@/hooks/useAuth";
import { postLoginPath } from "@/lib/global-mode";
import { BrandMark } from "@/components/branding/BrandMark";

interface LoginErrorPayload {
  message?: string;
  error?: string;
  responseObject?: { message?: string };
  errors?: Array<{ message?: string } | string>;
}

const AuthForm = () => <LoginForm />;

const LoginForm = memo(function LoginForm() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = useCallback(async (data: LoginFormValues) => {
    setError(null);
    try {
      const { token, brands = [] } = (await login(data)) ?? {};

      if (!token) {
        throw new Error("Login gagal: token tidak diterima");
      }

      saveToken(token);
      queryClient.clear();
      if (getActiveBrandIdFromToken(token)) {
        router.replace("/dashboard");
        return;
      }
      // Token tanpa brand: Superadmin → mode Global (/dashboard); user biasa → pilih brand (0 brand: pesan di sana).
      // Data /auth/current langsung masuk cache sehingga dashboard tidak memuat ulang.
      try {
        const current = await queryClient.fetchQuery({ queryKey: authKeys.currentUser, queryFn: getCurrentUser });
        const user = current.responseObject;
        router.replace(postLoginPath({ isPlatformAdmin: user?.isPlatformAdmin ?? false, hasActiveBrand: Boolean(user?.activeBrand) }));
      } catch {
        router.replace(brands.length === 1 ? "/dashboard" : "/select-brand");
      }
    } catch (err: unknown) {
      console.error("login error", err);
      const axiosError = err as { response?: { data?: LoginErrorPayload }; message?: string };
      const data = axiosError?.response?.data;
      const firstError = Array.isArray(data?.errors)
        ? typeof data.errors[0] === "string"
          ? data.errors[0]
          : data.errors[0]?.message
        : undefined;
      const msg =
        data?.message ||
        data?.error ||
        data?.responseObject?.message ||
        firstError ||
        axiosError?.message ||
        "Login gagal";
      setError(msg);
    }
  }, [router, queryClient]);

  return (
    <div className="w-full max-w-md rounded-2xl border p-8 flex flex-col items-center space-y-6 bg-card shadow-lg">
      <BrandMark size="lg" stacked />
      <div className="text-center">
        <h1 className="text-2xl font-bold">Selamat Datang</h1>
        <p className="text-sm text-muted-foreground mt-1">Masuk ke akun Anda</p>
      </div>
      {error && (
        <div className="w-full p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm text-center">
          {error}
        </div>
      )}
      <form
        className="w-full flex flex-col space-y-4"
        onSubmit={handleSubmit(onSubmit)}
      >
        <FormField<LoginFormValues>
          label="Email"
          name="email"
          type="email"
          register={register}
          placeholder="Masukkan email"
          error={errors.email?.message}
        />
        <FormField<LoginFormValues>
          label="Password"
          name="password"
          type="password"
          register={register}
          placeholder="Masukkan password"
          error={errors.password?.message}
        />

        <Button
          variant="gradient"
          className="w-full"
          type="submit"
          isLoading={isSubmitting}
        >
          Login
        </Button>
      </form>
    </div>
  );
});

export default AuthForm;
