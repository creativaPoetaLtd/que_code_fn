/* eslint-disable */
'use client';
import { notification, Checkbox } from 'antd';
import React, { useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm, Controller } from 'react-hook-form';
import ImageSection from '../ImageSection';
import GoogleSignInButton from '@/components/auth/GoogleSignInButton';
import Button from '../../../components/ui/Button-ant';
import InputPassword from '@/components/ui/InputPassword';
import Input from 'antd/es/input';
import { useLoginMutation } from '@/states/authentication';
import { ClipLoader } from 'react-spinners';
import { useAuthToken } from '@/hooks/use-auth-token';
import {
  getRefreshToken,
  restorePersistentSession,
  storeAuthTokens,
} from '@/utils/tokenUtils';
import { markSiteVisited } from '@/utils/appEntry';
import { getPostLoginPath } from '@/utils/googleAuth';

interface LoginFormInputs {
  email: string;
  password: string;
  rememberMe?: boolean;
}

interface APIError {
  status: number;
  data: {
    message?: string;
  };
}

interface TokenPayload {
  id: string;
  email: string;
  name: string;
  accountType: string;
  iat: number;
  exp: number;
}

// Hook to decode and extract token information
const useTokenInfo = () => {
  const { getToken } = useAuthToken();

  const decodeToken = (token: string): TokenPayload | null => {
    try {
      const base64Url = token.split('.')[1];
      const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
      const payload = JSON.parse(atob(base64));
      return payload;
    } catch (error) {
      return null;
    }
  };

  const getTokenInfo = (): TokenPayload | null => {
    const token = getToken();
    if (!token) return null;

    const payload = decodeToken(token);
    if (!payload) return null;

    // Check if token is expired
    if (payload.exp && payload.exp * 1000 <= Date.now()) {
      return null;
    }

    return payload;
  };

  return { getTokenInfo, decodeToken };
};

// Separate the component that uses useSearchParams
const LoginForm: React.FC = () => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnUrl = searchParams.get('returnUrl') || '/home';

  const [login, { isLoading }] = useLoginMutation();
  const { getTokenInfo, decodeToken } = useTokenInfo();
  const [isRestoringSession, setIsRestoringSession] = React.useState(false);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormInputs>({
    mode: 'onChange',
    defaultValues: {
      email: '',
      password: '',
      rememberMe: false,
    },
  });

  useEffect(() => {
    markSiteVisited();
  }, []);

  useEffect(() => {
    let cancelled = false;

    const resumeSession = async () => {
      const tokenInfo = getTokenInfo();
      if (tokenInfo) {
        redirectAfterLogin(tokenInfo.id);
        return;
      }

      if (!getRefreshToken()) {
        setIsRestoringSession(false);
        return;
      }

      setIsRestoringSession(true);

      const refreshedToken = await restorePersistentSession({
        attempts: 5,
        retryDelayMs: 1500,
      });
      if (cancelled || !refreshedToken) {
        setIsRestoringSession(false);
        return;
      }

      const refreshedTokenInfo = decodeToken(refreshedToken);
      if (refreshedTokenInfo) {
        redirectAfterLogin(refreshedTokenInfo.id);
        return;
      }

      setIsRestoringSession(false);
    };

    void resumeSession();

    const handleResume = () => {
      if (document.hidden || !getRefreshToken()) {
        return;
      }

      void resumeSession();
    };

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        void resumeSession();
      }
    };

    window.addEventListener('online', handleResume);
    window.addEventListener('focus', handleResume);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleResume);
      window.removeEventListener('focus', handleResume);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [router, returnUrl]);

  const redirectAfterLogin = (userId: string) => {
    router.replace(getPostLoginPath(returnUrl, userId));
  };

  const onSubmit = async (data: LoginFormInputs) => {
    try {
      const response = await login(data).unwrap();
      const { token, refreshToken, refreshExpiresAt } = response;

      storeAuthTokens({ token, refreshToken, refreshExpiresAt });

      // Decode token to get user information
      const tokenInfo = decodeToken(token);
      if (!tokenInfo) {
        throw new Error('Invalid token received');
      }

      redirectAfterLogin(tokenInfo.id);
    } catch (error) {
      const err = error as APIError;
      const status = err?.status;
      const errorMessage = err?.data?.message || 'An error occurred during login';

      if (status === 404) {
        notification.error({
          message: 'Login Failed',
          description: 'Account not found. Please check your email.',
          placement: 'topRight',
        });
      } else if (status === 400 || status === 401 || status === 403) {
        notification.error({
          message: 'Invalid Credentials',
          description: 'Incorrect email or password. Please try again.',
          placement: 'topRight',
        });
      } else {
        notification.error({
          message: 'Login Error',
          description: errorMessage,
          placement: 'topRight',
        });
      }
    }
  };

  const handleFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    e.stopPropagation();
    void handleSubmit(onSubmit)(e);
  };

  if (isRestoringSession) {
    return (
      <div className="flex flex-col justify-center items-center lg:w-1/2 w-full md:px-32 px-6 text-center">
        <p className="text-sm uppercase tracking-[0.3em] text-[#00B512]">QiewCode</p>
        <h1 className="mt-4 text-3xl font-bold">Restoring your session...</h1>
        <p className="mt-3 text-gray-600">
          We’re reconnecting your account so the app can open directly on your workspace.
        </p>
        <div className="mt-8">
          <ClipLoader color="#00B512" size={36} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col justify-center lg:w-1/2 w-full md:px-32 px-4">
      <h1 className="text-3xl font-bold">
        Welcome Back <span role="img" aria-label="wave">👋</span>
      </h1>
      <p className="mt-2 text-gray-600">
        Today is a new day. {`It's`} your day. You shape it.
      </p>
      <form className="mt-6" noValidate onSubmit={handleFormSubmit}>
        <div className="mb-4">
          <label className="block text-sm font-medium mb-2">Email</label>
          <Controller
            name="email"
            control={control}
            rules={{
              required: 'Email is required',
              pattern: {
                value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
                message: 'Invalid email address',
              },
            }}
            render={({ field }) => (
              <Input
                {...field}
                size="large"
                placeholder="Example@email.com"
                status={errors.email ? 'error' : ''}
                className="p-4 rounded-md"
              />
            )}
          />
          {errors.email && (
            <p className="mt-1 text-sm text-red-500">{errors.email.message}</p>
          )}
        </div>

        <div className="mb-4">
          <label className="block text-sm font-medium mb-2">Password</label>
          <Controller
            name="password"
            control={control}
            rules={{
              required: 'Password is required',
              minLength: {
                value: 8,
                message: 'Password must be at least 8 characters',
              },
            }}
            render={({ field }) => (
              <InputPassword
                {...field}
                placeholder="At least 8 characters"
                className={errors.password ? 'border-red-500' : ''}
              />
            )}
          />
          {errors.password && (
            <p className="mt-1 text-sm text-red-500">{errors.password.message}</p>
          )}
        </div>

        <div className="flex items-center justify-between mb-4 mt-2">
          <Controller
            name="rememberMe"
            control={control}
            render={({ field }) => (
              <Checkbox
                checked={field.value}
                onChange={(e) => field.onChange(e.target.checked)}
              >
                Keep me logged in
              </Checkbox>
            )}
          />
          <a href="forgot-password" className="text-sm text-[#00B512] hover:underline">
            Forgot Password?
          </a>
        </div>

        <Button
          htmlType="submit"
          type="primary"
          className="w-full !mt-4"
          disabled={isLoading}
        >
          {isLoading ? (
            <div className="flex items-center justify-center">
              <ClipLoader color='#ffffff' size={20} />
              <span className="ml-2">Signing in...</span>
            </div>
          ) : (
            'Sign in'
          )}
        </Button>
      </form>

      <div className="flex items-center justify-between my-6">
        <hr className="w-1/3 border-gray-300" />
        <span className="text-sm text-gray-400">Or</span>
        <hr className="w-1/3 border-gray-300" />
      </div>

      <GoogleSignInButton returnUrl={returnUrl} disabled={isLoading} />

      <p className="mt-6 text-sm text-center">
        {`Don't`} you have an account? <a href="/auth/signup" className="text-[#00B512] hover:underline">Sign up</a>
      </p>
    </div>
  );
};

// Loading fallback component
const LoginPageFallback: React.FC = () => (
  <div className="flex h-screen">
    <div className="flex flex-col justify-center lg:w-1/2 w-full md:px-32 px-4">
      <div className="animate-pulse">
        <div className="h-8 bg-gray-200 rounded w-3/4 mb-4"></div>
        <div className="h-4 bg-gray-200 rounded w-1/2 mb-6"></div>
        <div className="space-y-4">
          <div className="h-12 bg-gray-200 rounded"></div>
          <div className="h-12 bg-gray-200 rounded"></div>
          <div className="h-12 bg-gray-200 rounded"></div>
        </div>
      </div>
    </div>
    <ImageSection url="/Images/art1.png" />
  </div>
);

// Main component with Suspense boundary
const LoginPage: React.FC = () => {
  return (
    <div className="flex h-screen">
      <Suspense fallback={<LoginPageFallback />}>
        <LoginForm />
      </Suspense>
      <ImageSection url="/Images/art1.png" />
    </div>
  );
};

export default LoginPage;
