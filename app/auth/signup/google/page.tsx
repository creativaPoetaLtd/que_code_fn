'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Controller, useForm } from 'react-hook-form';
import { notification } from 'antd';
import PhoneInput from 'react-phone-input-2';
import 'react-phone-input-2/lib/style.css';
import { ClipLoader } from 'react-spinners';
import ImageSection from '../../ImageSection';
import Button from '@/components/ui/Button-ant';
import Input from '@/components/ui/Input-ant';
import InputPassword from '@/components/ui/InputPassword';
import { useCompleteGoogleSignupMutation } from '@/states/authentication';
import { checkPhone, cleanPhone } from '@/utils/phone';
import { clearGoogleSignup, finishGoogleSignup, GoogleSignup, readGoogleSignup } from '@/utils/googleAuth';

type FormValues = {
    firstName: string;
    lastName: string;
    phone: string;
    password: string;
    confirmPassword: string;
};

const Field: React.FC<{ id: string; label: string; error?: string; children: React.ReactNode }> = ({
    id,
    label,
    error,
    children,
}) => (
    <div className="w-full">
        <label htmlFor={id} className="mb-1 block text-sm font-medium text-gray-700">
            {label}
        </label>
        {children}
        {error && <span className="text-sm text-red-500">{error}</span>}
    </div>
);

/** Last step for a new Google user: what Google can't tell us (phone) and a password. */
const FinishGoogleSignupPage: React.FC = () => {
    const router = useRouter();
    // undefined until the browser storage has been read
    const [signup, setSignup] = useState<GoogleSignup | null | undefined>(undefined);
    const [completeSignup, { isLoading }] = useCompleteGoogleSignupMutation();
    const { control, handleSubmit, reset, setError, getValues } = useForm<FormValues>({
        defaultValues: { firstName: '', lastName: '', phone: '', password: '', confirmPassword: '' },
    });

    useEffect(() => {
        const stored = readGoogleSignup();
        setSignup(stored);
        if (stored) {
            reset((values) => ({ ...values, firstName: stored.firstName, lastName: stored.lastName }));
        }
    }, [reset]);

    const onSubmit = async ({ confirmPassword: _confirm, ...details }: FormValues) => {
        if (!signup) return;
        try {
            finishGoogleSignup(await completeSignup({ ...details, phone: cleanPhone(details.phone), signupToken: signup.signupToken }).unwrap());
            // Same next step as an email signup.
            router.replace('/onboarding/plan');
        } catch (error: any) {
            const { code, message } = error?.data || {};
            if (code === 'phone_taken') {
                setError('phone', { message }, { shouldFocus: true });
                return;
            }
            notification.error({
                message: 'We could not create your account',
                description: message || 'Please check your connection and try again.',
                placement: 'topRight',
            });
            if (code === 'signup_expired' || code === 'already_registered') {
                clearGoogleSignup();
                router.replace('/auth/login');
            }
        }
    };

    if (signup === undefined) return null;

    if (signup === null) {
        return (
            <main className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
                <h1 className="text-2xl font-bold">Start with Google first</h1>
                <p className="mt-2 text-gray-600">This step opens after you choose your Google account.</p>
                <Link href="/auth/login" className="mt-6 text-[#00B512] hover:underline">
                    Go to login
                </Link>
            </main>
        );
    }

    return (
        <div className="flex min-h-screen">
            <div className="flex w-full flex-col justify-center px-6 py-10 md:px-32 lg:w-1/2">
                <h1 className="text-3xl font-bold">Finish your account</h1>
                <p className="mt-2 text-gray-600">
                    Signed in with Google as <span className="break-all font-medium text-gray-900">{signup.email}</span>
                </p>

                <form className="mt-8 space-y-5" noValidate onSubmit={handleSubmit(onSubmit)}>
                    <div className="flex flex-col gap-5 sm:flex-row sm:gap-4">
                        <Controller
                            name="firstName"
                            control={control}
                            rules={{ validate: (v) => !!v.trim() || 'First name is required' }}
                            render={({ field, fieldState }) => (
                                <Field id="google-first-name" label="First name" error={fieldState.error?.message}>
                                    <Input id="google-first-name" autoComplete="given-name" {...field} status={fieldState.error ? 'error' : ''} />
                                </Field>
                            )}
                        />
                        <Controller
                            name="lastName"
                            control={control}
                            rules={{ validate: (v) => !!v.trim() || 'Last name is required' }}
                            render={({ field, fieldState }) => (
                                <Field id="google-last-name" label="Last name" error={fieldState.error?.message}>
                                    <Input id="google-last-name" autoComplete="family-name" {...field} status={fieldState.error ? 'error' : ''} />
                                </Field>
                            )}
                        />
                    </div>

                    <Controller
                        name="phone"
                        control={control}
                        rules={{ validate: checkPhone }}
                        render={({ field, fieldState }) => (
                            <Field id="google-phone" label="Phone number" error={fieldState.error?.message}>
                                <PhoneInput
                                    country="rw"
                                    value={field.value}
                                    onChange={(value) => field.onChange(cleanPhone(value))}
                                    inputProps={{ id: 'google-phone', autoComplete: 'tel', ref: field.ref }}
                                    inputStyle={{
                                        width: '100%',
                                        height: '55px',
                                        borderColor: fieldState.error ? 'red' : '#d9d9d9',
                                    }}
                                />
                            </Field>
                        )}
                    />

                    <Controller
                        name="password"
                        control={control}
                        rules={{
                            pattern: {
                                value: /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d@#$%^&*()!]{8,}$/,
                                message: 'Password must contain at least 8 characters, one letter, and one number.',
                            },
                            required: 'Password is required',
                        }}
                        render={({ field, fieldState }) => (
                            <Field id="google-password" label="Password" error={fieldState.error?.message}>
                                <InputPassword id="google-password" className="" autoComplete="new-password" {...field} />
                                <p className="mt-1 text-xs text-gray-500">
                                    You&apos;ll need it to unlock the app, or to log in without Google.
                                </p>
                            </Field>
                        )}
                    />
                    <Controller
                        name="confirmPassword"
                        control={control}
                        rules={{ validate: (v) => v === getValues('password') || 'Passwords do not match' }}
                        render={({ field, fieldState }) => (
                            <Field id="google-confirm-password" label="Confirm password" error={fieldState.error?.message}>
                                <InputPassword id="google-confirm-password" className="" autoComplete="new-password" {...field} />
                            </Field>
                        )}
                    />

                    <Button htmlType="submit" type="primary" className="w-full" disabled={isLoading}>
                        {isLoading ? (
                            <span className="flex items-center justify-center gap-2">
                                <ClipLoader color="#ffffff" size={20} /> Creating your account...
                            </span>
                        ) : (
                            'Create account'
                        )}
                    </Button>
                </form>

                <p className="mt-6 text-center text-sm">
                    Not you?{' '}
                    <Link href="/auth/login" onClick={clearGoogleSignup} className="text-[#00B512] hover:underline">
                        Use another account
                    </Link>
                </p>
            </div>
            <ImageSection url="/Images/MirrorHouse.jpg" />
        </div>
    );
};

export default FinishGoogleSignupPage;
