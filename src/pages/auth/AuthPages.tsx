import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { Eye, EyeOff, Zap, Shield, CheckCircle2 } from 'lucide-react';
import {
  signInSchema,
  registerSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from '@/src/schemas';
import { authService } from '@/src/services/auth.service';
import { useAuth } from '@/src/contexts/AuthContext';
import { useToast } from '@/src/contexts/ToastContext';
import { Input } from '@/src/components/common/FormControls';
import { Button } from '@/src/components/common/Button';
import type { z } from 'zod';

function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex-1 flex items-center justify-center px-4 py-8 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] lg:py-12 bg-[#F8FAFC]">
      <div className="w-full max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-8 shadow-xs">
        <Link
          to="/"
          className="inline-flex items-center gap-2 font-display text-lg font-bold text-[#0B1220]"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2563EB] text-white">
            <Zap className="h-4 w-4" />
          </span>
          VoltPath
        </Link>
        <h1 className="mt-5 font-display text-2xl font-bold text-[#0B1220]">{title}</h1>
        <p className="mt-1.5 text-sm text-[#64748B]">{subtitle}</p>
        <div className="mt-6">{children}</div>
      </div>
    </div>
  );
}

export function SignInPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useToast();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof signInSchema>>({
    resolver: zodResolver(signInSchema),
  });

  const redirectTo = (location.state as { from?: string } | null)?.from;

  const onSubmit = async (values: z.infer<typeof signInSchema>) => {
    setServerError('');
    try {
      const user = await login(values.email, values.password);
      showToast({ title: `Welcome back, ${user.name}`, variant: 'success' });
      if (redirectTo) {
        navigate(redirectTo, { replace: true });
      } else {
        navigate(user.role === 'admin' ? '/admin' : '/dashboard', { replace: true });
      }
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Sign in failed.');
    }
  };

  return (
    <AuthShell
      title="Sign in to VoltPath"
      subtitle="Access your saved EVs, charging slot bookings, and favourites."
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {serverError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#DC2626]"
          >
            {serverError}
          </div>
        )}

        <Input
          label="Email address"
          type="email"
          autoComplete="email"
          placeholder="driver@example.in"
          error={errors.email?.message}
          {...register('email')}
        />

        <Input
          label="Password"
          type={showPassword ? 'text' : 'password'}
          autoComplete="current-password"
          placeholder="Enter your password"
          error={errors.password?.message}
          rightElement={
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="p-1 text-[#64748B] hover:text-[#111827] cursor-pointer"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          }
          {...register('password')}
        />

        <div className="flex items-center justify-end text-xs">
          <Link to="/auth/forgot-password" className="font-medium text-[#2563EB] hover:underline">
            Forgot password?
          </Link>
        </div>

        <Button type="submit" loading={isSubmitting} className="w-full h-11">
          Sign In
        </Button>
      </form>

      <div className="mt-6 pt-5 border-t border-[#F1F5F9] space-y-2 text-center text-xs text-[#64748B]">
        <p>
          New to VoltPath?{' '}
          <Link to="/auth/register" className="font-semibold text-[#2563EB] hover:underline">
            Create an account
          </Link>
        </p>
        <p>
          Platform operator?{' '}
          <Link to="/admin/setup" className="font-medium text-[#111827] hover:underline">
            Administrator access setup
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}

export function RegisterPage() {
  const { register: registerUser } = useAuth();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState('');
  const [verificationMsg, setVerificationMsg] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
  });

  const onSubmit = async (values: z.infer<typeof registerSchema>) => {
    setServerError('');
    setVerificationMsg('');
    try {
      const result = await registerUser({
        name: values.name,
        email: values.email,
        phone: values.phone,
        password: values.password,
      });
      if (result.requiresEmailVerification) {
        setVerificationMsg(
          result.message ||
            'Account created! Please check your email inbox to confirm your address before signing in.'
        );
        return;
      }
      showToast({
        title: 'Account created',
        description: 'Welcome to VoltPath.',
        variant: 'success',
      });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Registration failed.');
    }
  };

  return (
    <AuthShell
      title="Create your VoltPath account"
      subtitle="Save your electric vehicles and manage charging slot reservations."
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {verificationMsg && (
          <div
            role="status"
            className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-3.5 py-3 text-xs text-[#1E40AF]"
          >
            {verificationMsg}
          </div>
        )}
        {serverError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#DC2626]"
          >
            {serverError}
          </div>
        )}

        <Input
          label="Full name"
          type="text"
          autoComplete="name"
          placeholder="Aarav Sharma"
          error={errors.name?.message}
          {...register('name')}
        />

        <Input
          label="Email address"
          type="email"
          autoComplete="email"
          placeholder="aarav@example.in"
          error={errors.email?.message}
          {...register('email')}
        />

        <Input
          label="Mobile number (optional)"
          type="tel"
          autoComplete="tel"
          placeholder="+91 98765 43210"
          error={errors.phone?.message}
          {...register('phone')}
        />

        <Input
          label="Password"
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          placeholder="Minimum 8 characters"
          error={errors.password?.message}
          rightElement={
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="p-1 text-[#64748B] hover:text-[#111827] cursor-pointer"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          }
          {...register('password')}
        />

        <Input
          label="Confirm password"
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          placeholder="Re-enter password"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword')}
        />

        <Button type="submit" loading={isSubmitting} className="w-full h-11">
          Create Account
        </Button>
      </form>

      <p className="mt-6 pt-5 border-t border-[#F1F5F9] text-center text-xs text-[#64748B]">
        Already have an account?{' '}
        <Link to="/auth/sign-in" className="font-semibold text-[#2563EB] hover:underline">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const [serverMsg, setServerMsg] = useState('');
  const [serverError, setServerError] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof forgotPasswordSchema>>({
    resolver: zodResolver(forgotPasswordSchema),
  });

  const onSubmit = async (values: z.infer<typeof forgotPasswordSchema>) => {
    setServerError('');
    setServerMsg('');
    try {
      const res = await authService.forgotPassword(values.email);
      setServerMsg(res.message);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Request failed.');
    }
  };

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter your account email to request a password reset."
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {serverError && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-[#DC2626]">
            {serverError}
          </div>
        )}
        {serverMsg && (
          <div className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] p-3 text-xs text-[#1E40AF]">
            {serverMsg}
          </div>
        )}
        <Input
          label="Email address"
          type="email"
          placeholder="driver@example.in"
          error={errors.email?.message}
          {...register('email')}
        />
        <Button type="submit" loading={isSubmitting} className="w-full h-11">
          Request Password Reset
        </Button>
      </form>
      <div className="mt-6 pt-5 border-t border-[#F1F5F9] flex items-center justify-between text-xs text-[#64748B]">
        <Link to="/auth/sign-in" className="font-medium text-[#2563EB] hover:underline">
          Back to Sign In
        </Link>
        <Link to="/auth/reset-password" className="font-medium text-[#111827] hover:underline">
          Have a reset token?
        </Link>
      </div>
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [serverError, setServerError] = useState('');
  const [recoveryDetected, setRecoveryDetected] = useState(false);

  const {
    register,
    setValue,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof resetPasswordSchema>>({
    resolver: zodResolver(resetPasswordSchema),
  });

  useEffect(() => {
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const searchParams = new URLSearchParams(window.location.search);
    const accessToken = hashParams.get('access_token');
    const tokenHash = searchParams.get('token_hash');
    const queryToken = searchParams.get('token');

    if (accessToken) {
      setValue('token', accessToken);
      setRecoveryDetected(true);
    } else if (tokenHash) {
      setValue('token', `token_hash:${tokenHash}`);
      setRecoveryDetected(true);
    } else if (queryToken) {
      setValue('token', queryToken);
      setRecoveryDetected(true);
    }
  }, [setValue]);

  const onSubmit = async (values: z.infer<typeof resetPasswordSchema>) => {
    setServerError('');
    try {
      await authService.resetPassword({
        token: values.token,
        newPassword: values.newPassword,
      });
      showToast({
        title: 'Password updated',
        description: 'Sign in with your new password.',
        variant: 'success',
      });
      navigate('/auth/sign-in');
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to reset password.');
    }
  };

  return (
    <AuthShell
      title="Set a new password"
      subtitle="Provide the reset token or open this page from your Supabase recovery email."
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {recoveryDetected && (
          <div className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] p-3 text-xs text-[#1E40AF]">
            Recovery token detected from your reset link. Enter your new password below.
          </div>
        )}
        {serverError && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-[#DC2626]">
            {serverError}
          </div>
        )}
        <Input
          label="Reset token"
          type="text"
          placeholder="Paste reset token"
          error={errors.token?.message}
          {...register('token')}
        />
        <Input
          label="New password"
          type="password"
          placeholder="Minimum 8 characters"
          error={errors.newPassword?.message}
          {...register('newPassword')}
        />
        <Input
          label="Confirm new password"
          type="password"
          placeholder="Re-enter new password"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword')}
        />
        <Button type="submit" loading={isSubmitting} className="w-full h-11">
          Update Password
        </Button>
      </form>
    </AuthShell>
  );
}

export function AdminClaimPage() {
  const { setAuthSession } = useAuth();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const statusQuery = useQuery({
    queryKey: ['admin-status'],
    queryFn: () => authService.adminStatus(),
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await authService.claimAdmin({ name, email, password, passcode });
      setAuthSession(res.token, res.user);
      showToast({
        title: 'Administrator access configured',
        variant: 'success',
      });
      navigate('/admin', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to configure admin account.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="Administrator Access Setup"
      subtitle="Claim initial VoltPath administrator privileges or authenticate with a server passcode."
    >
      {statusQuery.isLoading ? (
        <p className="text-sm text-[#64748B]">Checking administrator bootstrap status…</p>
      ) : statusQuery.data &&
        !statusQuery.data.canClaimInitialAdmin &&
        !statusQuery.data.envPasscodeConfigured ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex items-start gap-3 text-xs text-[#16A34A]">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            <p>
              An administrator account is already registered on this VoltPath instance. Sign in with your administrator credentials.
            </p>
          </div>
          <Link
            to="/auth/sign-in"
            className="block w-full text-center rounded-[10px] bg-[#2563EB] py-2.5 text-sm font-semibold text-white hover:bg-[#1D4ED8]"
          >
            Go to Sign In
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-[#DC2626]">
              {error}
            </div>
          )}
          <div className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] p-3 flex items-start gap-2.5 text-xs text-[#1E40AF]">
            <Shield className="h-4 w-4 shrink-0 mt-0.5" />
            <p>
              {statusQuery.data?.envPasscodeConfigured
                ? 'Server bootstrap passcode is active. Provide the configured passcode below.'
                : 'No administrator exists yet. Creating this account locks initial setup.'}
            </p>
          </div>

          <Input
            label="Administrator Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            placeholder="Operations Lead"
          />
          <Input
            label="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            placeholder="admin@voltpath.in"
          />
          <Input
            label="Password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            placeholder="Minimum 8 characters"
          />
          {statusQuery.data?.envPasscodeConfigured && (
            <Input
              label="Server Admin Passcode"
              type="password"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              required
              placeholder="Enter VOLTPATH_ADMIN_PASSCODE"
            />
          )}
          <Button type="submit" loading={submitting} className="w-full h-11">
            Claim Admin Access
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
