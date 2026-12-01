import { z } from 'zod';

export const signInSchema = z.object({
  email: z.string().email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

export const registerSchema = z
  .object({
    name: z.string().min(2, 'Full name must be at least 2 characters.'),
    email: z.string().email('Enter a valid email address.'),
    phone: z
      .string()
      .optional()
      .refine((v) => !v || /^[+\d\s-]{8,16}$/.test(v), 'Enter a valid Indian phone number.'),
    password: z.string().min(8, 'Password must be at least 8 characters.'),
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

export const forgotPasswordSchema = z.object({
  email: z.string().email('Enter a valid email address.'),
});

export const resetPasswordSchema = z
  .object({
    token: z.string().min(8, 'Enter the password reset token.'),
    newPassword: z.string().min(8, 'New password must be at least 8 characters.'),
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

export const vehicleSchema = z.object({
  brand: z.string().min(2, 'Brand is required (e.g., Tata, MG, Ather).'),
  model: z.string().min(1, 'Model is required (e.g., Nexon.ev, ZS EV, 450X).'),
  category: z.enum(['4W Car', '2W Scooter/Bike', '3W Commercial', 'Commercial Fleet']),
  registration_number: z
    .string()
    .optional()
    .refine(
      (v) => !v || /^[A-Za-z]{2}[0-9]{1,2}[A-Za-z]{0,3}[0-9]{3,4}$/.test(v.replace(/[\s-]/g, '')),
      'Enter a valid Indian registration number (e.g., KA01AB1234) or leave blank.'
    ),
  battery_capacity_kwh: z.union([z.coerce.number().min(1).max(300), z.literal('')]).optional(),
  max_charging_kw: z.union([z.coerce.number().min(1).max(500), z.literal('')]).optional(),
  compatible_connectors: z.array(z.string()).min(1, 'Select at least one compatible connector.'),
  is_default: z.boolean().optional(),
});

export const profileSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters.'),
  phone: z
    .string()
    .optional()
    .refine((v) => !v || /^[+\d\s-]{8,16}$/.test(v), 'Enter a valid phone number.'),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required.'),
    newPassword: z.string().min(8, 'New password must be at least 8 characters.'),
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

export const adminStationSchema = z.object({
  name: z.string().min(3, 'Station name is required.'),
  operator_name: z.string().min(2, 'Operator name is required.'),
  address: z.string().min(4, 'Complete address is required.'),
  city: z.string().min(2, 'City is required.'),
  state: z.string().min(2, 'State is required.'),
  pincode: z.string().optional(),
  lat: z.coerce.number().min(6).max(38),
  lng: z.coerce.number().min(68).max(98),
  access_type: z.enum(['public', 'semi_public', 'private']),
  operating_hours: z.string().optional(),
  pricing_text: z.string().optional(),
  pricing_verified: z.boolean().optional(),
  pricing_per_kwh_inr: z.union([z.coerce.number().min(0).max(100), z.literal('')]).optional(),
  supports_voltpath_booking: z.boolean(),
  connector_type: z.string().min(2),
  current_type: z.enum(['AC', 'DC']),
  max_power_kw: z.coerce.number().min(1).max(500),
});
