export const RELAY_URL = 'http://localhost:3000';
export const WS_URL = 'ws://localhost:3000/ws';

// Token budget limits (Spec Section 12)
export const MAX_ACTION_TREE_TOKENS = 4_000;
export const EMERGENCY_TOKEN_LIMIT = 8_000;

// Self-healing limits (Spec Section 10)
export const MAX_HEAL_ATTEMPTS_PER_STEP = 3;
export const MAX_HEAL_ATTEMPTS_PER_PLAN = 5;

// Data retention
export const SCREENSHOT_TTL_MS = 3_600_000; // 1 hour

// HITL
export const HITL_APPROVAL_TTL_MS = 60_000; // 60 seconds

// DOM timing
export const DOM_SETTLEMENT_DELAY_MS = 500;

// API paths
export const API = {
  INTENT_PLAN: '/api/v1/intent/plan',
  INTENT_HEAL: '/api/v1/intent/heal',
  INTENT_CONFIRM: '/api/v1/intent/confirm',
  PAYMENT_CREATE_SPT: '/api/v1/payment/create-spt',
  PAYMENT_CONFIRM: '/api/v1/payment/confirm',
  AUTH_LOGIN: '/api/v1/auth/login',
  AUTH_REFRESH: '/api/v1/auth/refresh',
  AUTH_LOGOUT: '/api/v1/auth/logout',
  USER_PROFILE: '/api/v1/user/profile',
} as const;

// Extension version
export const EXTENSION_VERSION = '1.0.0';

// Compression thresholds for DOM mapper
export const TEXT_TRUNCATE_DEFAULT = 200;
export const TEXT_TRUNCATE_EMERGENCY = 50;

// Mutation observer debounce
export const MUTATION_DEBOUNCE_MS = 250;

// Ad container class patterns for pruning
export const AD_CLASS_PATTERNS = [
  'ad-', 'ads-', 'advert', 'adsense', 'ad_', 'google_ad', 'doubleclick',
  'sponsored', 'dfp-', 'gpt-ad', 'taboola', 'outbrain',
] as const;

// Tracking iframe src patterns
export const TRACKING_IFRAME_PATTERNS = [
  'doubleclick.net', 'googlesyndication.com', 'facebook.com/tr',
  'analytics', 'pixel', 'tracker', 'beacon',
] as const;

// Stripe Agentic Commerce Configuration
export const STRIPE_PUBLISHABLE_KEY = 'pk_test_51Rv5bIGv4e37Bia3ZTOrMqIgIlgrHAP3FiU0QJEQj1KkEnWSGZv90WPDF3x46EUXBKRIx1oHVDBZsArQ7pV44mJn0036XveBCA';

// ─── Intent Classification ───

export const SCAN_DEBOUNCE_MS = 300;

export const INTENT_KEYWORDS = {
  auth: [
    'password', 'passwd', 'login', 'log-in', 'log_in', 'signin', 'sign-in', 'sign_in',
    'username', 'email', 'forgot password', 'remember me', 'keep me signed',
    'two-factor', '2fa', 'otp', 'verification code',
  ],
  payment: [
    'card number', 'card-number', 'cardnumber', 'cc-number', 'credit card',
    'debit card', 'cvv', 'cvc', 'security code', 'expiry', 'expiration',
    'mm/yy', 'mm / yy', 'billing address', 'cardholder',
    'payment method', 'pay now', 'place order',
  ],
  search: [
    'search', 'query', 'find', 'lookup', 'look up', 'filter',
    'search for', 'search...', 'type to search',
  ],
  registration: [
    'register', 'sign up', 'signup', 'sign-up', 'create account',
    'new account', 'join', 'confirm password', 'retype password',
    'date of birth', 'dob', 'first name', 'last name', 'full name',
  ],
  contact: [
    'contact us', 'contact form', 'message', 'subject',
    'your message', 'send message', 'inquiry', 'feedback',
    'phone number', 'your name', 'your email',
  ],
  checkout: [
    'checkout', 'check out', 'order summary', 'place order',
    'complete purchase', 'shipping address', 'delivery address',
    'promo code', 'coupon', 'discount code', 'gift card',
    'subtotal', 'total', 'quantity', 'cart',
  ],
  navigation: [
    'menu', 'navbar', 'breadcrumb', 'sidebar', 'pagination',
    'next page', 'previous', 'back', 'home',
  ],
  data_entry: [
    'form', 'submit', 'save', 'update', 'edit',
    'upload', 'attach', 'file', 'description', 'notes', 'comments',
  ],
} as const;