const recoveryErrorMessages = {
  'same-password': 'Your new password must be different from your current password.',
  mismatch: 'Passwords do not match. Please enter the same password in both fields.',
  validation: 'Your password must contain between 12 and 128 characters.',
  invalid: 'This password reset link is invalid or has expired. Please request a new link.',
  save: "We couldn't update your password right now. Please try again.",
  'weak-password': 'Choose a stronger password and try again.',
} as const;

type RecoveryAuthError = {
  code?: string;
  name?: string;
  reasons?: readonly string[];
};

export function classifyRecoveryAuthError(error: RecoveryAuthError): keyof typeof recoveryErrorMessages {
  if (error.name === 'AuthSessionMissingError') return 'invalid';

  switch (error.code) {
    case 'same_password':
      return 'same-password';
    case 'weak_password':
      return error.reasons?.includes('length') ? 'validation' : 'weak-password';
    case 'otp_expired':
    case 'session_not_found':
    case 'session_expired':
    case 'refresh_token_not_found':
    case 'refresh_token_already_used':
    case 'bad_jwt':
    case 'user_not_found':
      return 'invalid';
    default:
      return 'save';
  }
}

export function passwordRecoveryMessage(error: string | undefined, recoveryValid: boolean, lookupFailed = false) {
  if (lookupFailed) return recoveryErrorMessages.save;
  if (!recoveryValid) return recoveryErrorMessages.invalid;
  if (error && Object.hasOwn(recoveryErrorMessages, error)) {
    return recoveryErrorMessages[error as keyof typeof recoveryErrorMessages];
  }
  return null;
}
